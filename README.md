# Concert ticket booking

Find a concert and book VIP ($100), Front Row ($50) and General Admission ($10) tickets, without ever
selling the same ticket twice.

| Concerts | Tickets |
|---|---|
| ![Home page with concert footage playing behind the featured band](docs/screenshots/home.jpg) | ![Event page with a venue map and ticket quantities](docs/screenshots/event.jpg) |

React + TypeScript, Node.js + TypeScript, Postgres and Redis. The design targets 1M daily users,
50,000 at once, 99.99% availability and a booking p95 under 500 ms. [What is built and what is
only described](#built-and-described) is listed below.

- [Run it](#run-it)
- [Architecture](#architecture)
- [How double-booking is prevented](#how-double-booking-is-prevented)
- [Payments and crashes](#payments-and-crashes)
- [Decisions and trade-offs](#decisions-and-trade-offs)
- [Scale, availability and performance](#scale-availability-and-performance)
- [Tests and measurements](#tests-and-measurements)
- [Known limits](#known-limits)

## Run it

You only need Docker.

```sh
docker compose up --build --wait
```

Open **http://localhost:8080**. This starts nginx, three API servers, a worker, Postgres, Redis and
a simulated payment provider. Stop it with `docker compose down`, or `down -v` to delete the data.

### Things to try

The scripts need Node 24 and pnpm (`pnpm install` first).

| Try this | How |
|---|---|
| Two people, one ticket | `pnpm db:reset --vip 1`, open Nepathya in two tabs, pick a different person in each ("Booking as"), and reserve the VIP ticket in both |
| The waiting room | `pnpm demo:crowd`, then reserve a Nepathya ticket in the browser |
| Declined card, or a bank that does not answer | Choose a test card at checkout. The simulated provider, MockPay, takes about 2 seconds per payment (`PAYMENT_LATENCY_MS`) |
| 1,000 buyers at the same instant | `pnpm demo:race` |
| A buyer from another country | Open the menu at the top right and pick any country. Concert times are then also shown in that country's time |
| Outages | `pnpm demo:failures` stops Redis, the API servers and Postgres in turn |

`db:reset`, `demo:race`, `demo:failures` and the browser tests delete all bookings in the local
database.

### Develop

```sh
pnpm install
pnpm dev        # http://localhost:5173, with reload
pnpm test       # API tests against real Postgres and Redis (needs: pnpm infra)
pnpm e2e        # browser tests against the full stack (needs: pnpm start)
pnpm lint && pnpm typecheck
```

### Where things are

```
apps/api           routes → services → repositories, plus worker.ts and SQL migrations
apps/web           React app, grouped by feature
apps/payment-sim   stands in for a payment company
packages/shared    API types used by both sides
infra, e2e, scripts
```

Start with [`claimTickets`](apps/api/src/repositories/bookingRepository.ts), then
[`BookingService.reserve`](apps/api/src/services/bookingService.ts) and
[`PaymentService`](apps/api/src/services/paymentService.ts).

## Architecture

```mermaid
flowchart TB
  buyer["Buyers worldwide<br/>React app"]
  cdn["CDN"]:::planned
  lb["Load balancer<br/>nginx"]
  pay["Payment provider<br/>simulated"]

  subgraph region["Home region for this event"]
    api["API × 3<br/>stateless"]
    redis[("Redis<br/>waiting room, rate limits")]
    pg[("Postgres primary<br/>decides every sale")]
    worker["Recovery worker"]
    standby[("Standby<br/>in another zone")]:::planned
  end

  buyer -->|"browse, check queue"| cdn
  cdn -.->|"cache miss"| lb
  buyer -->|"queue, book, pay"| lb
  lb --> api
  api -->|"queue numbers"| redis
  api -->|"reserve, confirm"| pg
  api -->|"authorize, capture, void"| pay
  worker -->|"unfinished payments, expired holds"| pg
  worker -->|"ask, capture, void"| pay
  pg -.->|"replicates"| standby

  classDef planned stroke-dasharray: 5 5
```

Dashed parts are described, not built. Locally, nginx also plays the CDN: it serves the web app and
caches public responses for a second.

1. **Browse.** Event details and ticket counts are the same for everyone, so they can be cached.
2. **Queue.** A buyer gets a signed queue number. One public "now serving" number tells everyone
   whether it is their turn, so a CDN can answer millions of waiting people.
3. **Admission.** Buyers are let in at a fixed rate with a signed pass. No pass, no booking.
4. **Reserve.** One short transaction holds the tickets for 5 minutes.
5. **Pay and confirm.** Payment happens outside the transaction. Tickets become sold only if the
   buyer still owns them.

[docs/system-design.html](docs/system-design.html) has larger diagrams, and
[docs/system-flow.html](docs/system-flow.html) animates a normal purchase, the race for the last
ticket and scaling. Download them and open them in a browser.

## How double-booking is prevented

Each ticket is one database row. Reserving locks rows like this:

```sql
SELECT number FROM tickets
WHERE event_id = $1 AND tier_code = $2 AND status = 'available'
ORDER BY number LIMIT $3
FOR UPDATE SKIP LOCKED
```

- **`FOR UPDATE`** gives one transaction exclusive use of the rows, whichever server it runs on.
- **`SKIP LOCKED`** sends competing buyers to the next free ticket instead of making them wait for
  the same one. Since nobody waits for a ticket while reserving, reservations cannot deadlock.
- **All or nothing.** If any tier is short, the whole transaction is rolled back.

When three people want the last VIP ticket, one locks it. The other two skip it, find nothing and
get a `409` straight away.

Further protection:

| Risk | Protection |
|---|---|
| Double click, or a retry after a lost response | Unique `(event, user, Idempotency-Key)`. The retry returns the first booking. The same key with different tickets is rejected with `422`. |
| Hold runs out while paying | Confirming checks that the booking still owns every ticket. If not, the payment is voided. |
| "Pay" clicked twice | A partial unique index allows one live payment per booking. |
| A bug in the code | A ticket row has a single `booking_id`, and a `CHECK` rejects impossible states such as sold without an owner. |
| The cleanup job stops | Expired holds can be claimed directly. The job only tidies up. |

The waiting room plays **no part** in this. It controls how many people may try. Postgres decides
who gets a ticket.

## Payments and crashes

```
processing ──► declined                      hold is kept, the buyer can try again
    ├──► capture_pending ──► captured        tickets sold, then the money is taken
    └──► void_pending ─────► voided          tickets lost, the money is never taken
```

The next step is saved before each call to the provider, and every call can be repeated safely. After
a crash at any point, the worker continues from the saved state.

A timeout is not treated as a failure, because the payment may have gone through. The buyer sees
"Checking your payment" while the worker asks the provider what happened.

## Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| One row per ticket instead of a counter per tier | The brief asks to show all tickets. Buyers lock different rows, while a counter would be one row everybody fights over. | More rows: 80,000 for a stadium. Partial indexes keep claiming fast. |
| Locks in Postgres instead of Redis | Ticket, booking and payment change in one transaction. A Redis lock can expire while its owner is still working. | The primary limits write throughput, so admission is paced. |
| `SKIP LOCKED` instead of waiting | Fast answers and no deadlocks. | A buyer can be told "sold out" just before another booking rolls back. That means a retry, never an oversell. |
| Hold, then pay | Nobody loses a ticket while typing card details, and no lock is held during a payment. | Held tickets look unavailable for up to 5 minutes. |
| The system assigns tickets, best spots first | Matches "quantity per tier" in the brief. | The map adds a ticket from a section, not an exact seat. The schema already supports picking one. |
| The reservation step stays on screen for at least 1.4 s | The hold itself takes milliseconds, and an instant jump to checkout looks as if nothing was checked. | The page is slower than the API. Latency figures below are for the API. |
| Countries come from Node's built-in data, plus capitals from the [World Bank API](https://datahelpdesk.worldbank.org/knowledgebase/articles/898590-country-api-queries) | Our server asks it at most once a day, so a slow or broken third party cannot affect the site, and it learns nothing about buyers. | Without it, capitals are missing. |
| Polling every 5 seconds instead of WebSockets | Cacheable, simple, and works behind any proxy. | Counts can be a few seconds old. They are only a hint. |
| One service and a worker, not microservices | Reserving stays a single local transaction. | The parts scale and deploy together. |
| Handwritten SQL instead of an ORM | The locking is the heart of this system and should be visible. | More code for simple queries. |
| Waiting room fails open, with a low limit | A Redis outage should not stop sales. | Queue order is lost during the outage. |
| `event_id` first in every booking key and URL | An event can move to its own database without changing the API. | Slightly longer keys. "My tickets" spans events, so after sharding it needs its own copy of the data, kept per user. |

## Scale, availability and performance

### 50,000 concurrent users, 1M per day

| Traffic | Estimate | Handled by |
|---|---|---|
| Browsing: 50,000 people × 2 requests every 5 s | 20,000 requests/s | CDN. With a 1 s cache, each CDN location asks us about once per second per URL. |
| Waiting: "now serving" | One small, shared response | CDN |
| Booking | Whatever rate we choose | The waiting room |

Booking volume is limited by tickets, not by users. At 500 admissions per second and 2 tickets each,
80,000 tickets are gone in about 80 seconds, however many millions are waiting.

What scales how, and in which order:

1. **API and worker: horizontally.** They keep no state. Add servers when CPU or latency rises, ahead
   of a known on-sale time.
2. **Postgres: vertically first**, with PgBouncer so that more API servers do not mean more
   connections.
3. **Read replicas** for browsing, if CDN misses become significant. Booking always uses the primary.
4. **Shard by event** when total writes outgrow one machine. One huge concert still lives on one
   shard, which is what the waiting room is for.

### Availability: 99.99% is about 52 minutes of downtime a year

| If this fails | Then | Built |
|---|---|:-:|
| An API server | The load balancer retries on another one. Idempotency makes that safe for bookings too. | Yes |
| Redis | Buyers are admitted at a low fixed rate. | Yes |
| The payment provider | The hold is kept, and the worker resolves unclear payments. | Yes |
| Postgres primary | A synchronous standby in another zone takes over, typically within a minute or two. Until then browsing is served from cache and booking answers `503`. | Cache and `503` |
| A whole region | Promote an asynchronous copy in a second region. This can lose the last seconds of sales, so it is a human decision, followed by a comparison with the payment provider's records. | No |

For booking, consistency wins over availability: when the database cannot decide, we refuse the sale
rather than risk selling a ticket twice. Reaching four nines also takes rolling deploys, backwards
compatible migrations, alerts on error budget, and regular failover drills.

### Global users

Each event has one **home region**, normally near the venue, which makes every sale. Accepting sales
in several regions would require agreement between them on every booking, or risk overselling.

Distant buyers get browsing and queue status from a nearby CDN location. Only booking and paying
travel to the home region. Prices are in USD, and event times are shown in both the venue's and the
buyer's time zone.

### Booking p95 under 500 ms

| Step | Far-away buyer, estimated |
|---|---|
| One round trip over a connection the CDN keeps open | 200-250 ms |
| Load balancer, pass check, rate limit | 5 ms |
| Reservation transaction | 5-20 ms |
| **Total** | **about 210-275 ms** |

Payment is a separate request and depends on the provider. To keep the rest predictable, database
waits, queries and locks all have short timeouts, and an overloaded API answers `503` quickly
instead of letting a queue build up. The web app then retries with increasing, randomized delays.

### Built and described

**Built:** booking, payments, recovery, waiting room, rate limits, load shedding, three API servers
behind a load balancer, graceful shutdown, health checks, structured logs with request IDs,
Prometheus metrics (`/metrics` on each API server and worker, not exposed publicly), CI.

**Described only:** CDN, database standby and replicas, PgBouncer, autoscaling, sharding, multiple
regions, tracing, alerting.

## Tests and measurements

- **API tests** run against real Postgres and Redis, with two separate server instances. They cover
  races, idempotency, expiry, payment failures at each step, and the waiting room. I also broke the
  code on purpose in five ways, such as removing the row lock, to confirm that the tests notice.
- **Browser tests** cover the home page slideshow, search, the map, "My tickets", the whole purchase,
  two people racing for the last ticket, a declined card, a bank timeout, an expired hold, the waiting
  room and a lost response.
- **Failure drills** (`pnpm demo:failures`) break the running stack.

Load, measured with everything, including the load generator, on one laptop (Apple M3, 8 cores, 16 GB). No
ticket was given to two buyers in any run.

| Scenario | Result | Booking p95 |
|---|---|---|
| 1,500 buyers, 50 admitted per second (the default) | All answered | 17 ms |
| 4,500 buyers waiting, 300 per second | All answered | 425 ms |
| 9,000 buyers waiting, 600 per second | 37 asked to retry (`503`) | 438 ms |
| 1,000 admitted buyers in the same instant, 550 tickets | All 550 held once, about 210 asked to retry | 345-447 ms |

The p95 covers answered bookings, not the `503` ones. These numbers show that the design holds under
pressure. They do not prove 50,000 concurrent users: that needs a load test on production-like
infrastructure. They were taken inside the Docker network, because Docker's port forwarding on macOS
adds seconds of delay to large bursts:

```sh
docker run --rm --network concert-tickets_default -v "$PWD":/w:ro -w /w \
  -e BASE_URL=http://web -e DATABASE_URL=postgres://tickets:tickets@postgres:5432/tickets \
  node:24-alpine node scripts/race.ts 1000
```

Load testing changed the design. A burst of 4,500 connections overflowed the API's connection queue,
and nginx then treated all three healthy servers as dead. The API now has a larger queue, and nginx
retries elsewhere instead of blacklisting.

## Known limits

- **The chosen country** only changes how times are shown. It is kept in the browser tab, not stored
  with the booking.
- **Users are mocked**, as the brief allows. `X-User-Id` is trusted, so anyone can claim to be anyone.
  With real accounts, `requireUser` would read a verified session.
- **Bots** can take several places in line under different names. Production needs bot protection at
  the CDN, sign-in before queueing, and a ticket limit per account.
- **The ticket map** loads every ticket. A stadium would need it split by section.
- **Search** runs in the browser, which is fine for a handful of concerts. Thousands would need a
  search endpoint and pages.
- **QR codes** hold the booking and ticket number and are not signed. Entry scanners would need a
  signed or rotating code.
- **The payment simulator** forgets its payments when it restarts.
- **Scaling in under Compose** can cause a rare `502`, because Docker keeps a stopping container in
  DNS. The web app retries it. Production load balancers stop sending traffic first.
- **Refunds and e-mails** are not included. E-mails would be sent from an outbox table written in the
  same transaction as the confirmation.

The bands are real, but the concerts and venues are invented, and the bands are not involved in this
project. The photos and the videos do not show them: [photo credits](apps/web/public/photos/CREDITS.md), [video credits](apps/web/public/videos/CREDITS.md). Capital cities: World Bank, CC BY 4.0.
