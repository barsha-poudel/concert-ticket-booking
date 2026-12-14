import { execFileSync } from 'node:child_process';
import { type Browser, expect, type Page, test } from '@playwright/test';
import pg from 'pg';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://tickets:tickets@127.0.0.1:55432/tickets';

/** Deletes all bookings in the local demo database and puts the events back on sale. */
function resetEvent(...args: string[]) {
  execFileSync('node', ['apps/api/src/db/reset.ts', ...args], {
    env: { ...process.env, DATABASE_URL },
  });
}

const EVENT_ID = 'nepathya-lisbon-2027';
const EVENT_PAGE = `/events/${EVENT_ID}`;

async function query(sql: string) {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  const { rows } = await client.query(sql);
  await client.end();
  return rows;
}

async function switchBuyer(page: Page, name: string) {
  await page.getByRole('button', { name: /^Booking as/ }).click();
  const people = page.getByRole('group', { name: 'Booking as' });
  await people.locator('label', { hasText: name }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: `Booking as ${name}` })).toBeVisible();
}

async function openAs(browser: Browser, user: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(EVENT_PAGE);
  await switchBuyer(page, user);
  return page;
}

async function add(page: Page, tier: string, quantity: number) {
  for (let i = 0; i < quantity; i++) {
    await page.getByRole('button', { name: `Add one ${tier} ticket` }).click();
  }
}

const reserve = (page: Page) => page.getByRole('button', { name: 'Reserve tickets' }).click();
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });

test.beforeEach(() => resetEvent());

test('the featured concerts take turns, unless the buyer stops them', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 });
  const isMoving = () =>
    page
      .locator('video')
      .evaluateAll((videos: HTMLVideoElement[]) => videos.some((v) => !v.paused));

  await page.goto('/');
  await expect(title).toHaveText('Nepathya');
  await expect.poll(isMoving).toBe(true);
  await expect(title).toHaveText('Albatross');

  await page.getByRole('button', { name: 'Show Cobweb' }).click();
  await expect(title).toHaveText('Cobweb');
  await page.getByRole('link', { name: 'Find tickets' }).hover();
  await expect.poll(isMoving).toBe(false);
  await page.waitForTimeout(7000);
  await expect(title).toHaveText('Cobweb');
  await page.mouse.move(0, 0);
  await expect.poll(isMoving).toBe(true);

  // The video itself is the pause button.
  await page.getByRole('button', { name: 'Pause the slideshow' }).click();
  await expect.poll(isMoving).toBe(false);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play the slideshow' })).toBeVisible();
  expect(await isMoving()).toBe(false);
});

test('buy tickets in several tiers', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Find tickets' }).click();
  await expect(page.getByText('20 of 20 left')).toBeVisible();
  await expect(page.getByText('19:30 in Lisbon')).toBeVisible();

  await add(page, 'VIP', 2);
  await add(page, 'General Admission', 3);
  await expect(page.getByText('$230').first()).toBeVisible();
  await reserve(page);
  await expect(page.getByText('Finding your spots')).toBeVisible();
  await expect(heading(page, 'Checkout')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/);
  await expect(page.getByText('VIP-002')).toBeVisible();

  await page.reload(); // The hold survives a refresh.
  await page.getByRole('button', { name: 'Pay $230' }).click();
  await expect(page.getByText('Contacting your bank')).toBeVisible();
  await expect(page.getByText('Payment approved')).toBeVisible();

  await expect(heading(page, 'You are going to see Nepathya')).toBeVisible();
  await expect(page.getByText('GA-003')).toBeVisible();

  await page.goto(EVENT_PAGE);
  await expect(page.getByText('18 of 20 left')).toBeVisible();
});

test('find a concert by city, without typing the accents', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(8);

  await page.getByRole('searchbox').fill('sao paulo');
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['1974 AD']);
  await page.getByRole('link', { name: '1974 AD' }).click();
  await expect(page.getByText('21:00 in São Paulo')).toBeVisible();
});

test('a buyer from any country sees concert times in their own time', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  await expect(page.getByText('19:30 in Lisbon')).toBeVisible();

  await page.getByRole('button', { name: 'Booking as Ana, Portugal' }).click();
  await page.getByLabel('Country', { exact: true }).fill('nepal');
  await page.getByRole('radio', { name: 'Nepal' }).press('Space');
  await page.keyboard.press('Escape');
  await expect(page.getByText('Sun, 23 May 2027, 00:15 in Nepal')).toBeVisible();

  await page.reload(); // The choice is remembered.
  await expect(page.getByRole('button', { name: 'Booking as Ana, Nepal' })).toBeVisible();
});

test('add tickets from the map, hold them, and pay later from "My tickets"', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  const section = page.getByRole('button', { name: 'Add a VIP ticket from the map' });
  await section.locator('circle').first().click();
  await section.press('Enter');
  await expect(page.getByText('$200').first()).toBeVisible();
  await reserve(page);
  await expect(heading(page, 'Checkout')).toBeVisible();

  await page.getByRole('link', { name: 'My tickets' }).click();
  await page.getByRole('link', { name: 'Pay now' }).click();
  await page.getByRole('button', { name: 'Pay $200' }).click();
  await expect(page.getByRole('img', { name: 'Entry code' })).toHaveCount(2);

  await page.getByRole('link', { name: 'See all my tickets' }).click();
  await expect(page.getByText('2 tickets: VIP-001, VIP-002')).toBeVisible();

  // Nobody else sees them.
  await switchBuyer(page, 'Kenji');
  await expect(page.getByText('No tickets yet')).toBeVisible();
});

test('two people want the last VIP ticket', async ({ browser }) => {
  resetEvent('--vip', '1');
  const [ana, kenji] = [await openAs(browser, 'Ana'), await openAs(browser, 'Kenji')];
  for (const page of [ana, kenji]) {
    await expect(page.getByText('Only 1 of 1 left')).toBeVisible();
    await add(page, 'VIP', 1);
  }

  await Promise.all([reserve(ana), reserve(kenji)]);

  const held = (page: Page) => heading(page, 'Checkout');
  const missed = (page: Page) => page.getByText('Someone was faster');
  for (const page of [ana, kenji]) await expect(held(page).or(missed(page))).toBeVisible();

  const anaWon = await held(ana).isVisible();
  const [winner, loser] = anaWon ? [ana, kenji] : [kenji, ana];
  await expect(missed(loser)).toBeVisible();

  // The winner lets go, and the ticket goes to the other person.
  await winner.getByRole('button', { name: 'Release tickets' }).click();
  await expect(heading(winner, 'Tickets released')).toBeVisible();
  await expect(loser.getByText('Only 1 of 1 left')).toBeVisible();
  await reserve(loser);
  await loser.getByRole('button', { name: 'Pay $100' }).click();
  await expect(heading(loser, /You are going to see/)).toBeVisible();
});

test('a declined card can be retried', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  await add(page, 'Front Row', 1);
  await reserve(page);
  await page.getByLabel('Card is declined').check();
  await page.getByRole('button', { name: 'Pay $50' }).click();
  await expect(page.getByText('Your card was declined')).toBeVisible();

  await page.getByLabel('Payment is accepted').check();
  await page.getByRole('button', { name: 'Pay $50' }).click();
  await expect(heading(page, /You are going to see/)).toBeVisible();
});

test('a bank timeout is resolved without paying twice', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  await add(page, 'General Admission', 1);
  await reserve(page);
  await page.getByLabel('Bank does not answer').check();
  await page.getByRole('button', { name: 'Pay $10' }).click();

  await expect(page.getByText('Checking your payment')).toBeVisible();
  await expect(heading(page, /You are going to see/)).toBeVisible({ timeout: 25_000 });
  expect(await query('SELECT status FROM payments')).toEqual([{ status: 'captured' }]);
});

test('an expired hold is explained and the tickets go back on sale', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  await add(page, 'VIP', 1);
  await reserve(page);
  await expect(heading(page, 'Checkout')).toBeVisible();

  await query(`UPDATE bookings SET hold_expires_at = now() + interval '2 seconds'`);
  await query(
    `UPDATE tickets SET hold_expires_at = now() + interval '2 seconds' WHERE status = 'held'`,
  );
  await page.reload();

  await expect(heading(page, 'Your hold has expired')).toBeVisible();
  await page.getByRole('link', { name: 'Choose tickets again' }).click();
  await expect(page.getByText('20 of 20 left')).toBeVisible();
});

test('a crowd sends the buyer to the waiting room, then straight to checkout', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  const run = Date.now();
  // 50 people are let in per second, so the crowd has to join faster than that. Small batches,
  // because opening hundreds of connections at once is slow through Docker's port forwarding.
  for (let batch = 0; batch < 16; batch++) {
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        page.request.post(`/api/events/${EVENT_ID}/queue`, {
          headers: { 'x-user-id': `crowd-${run}-${batch}-${i}` },
        }),
      ),
    );
  }

  await add(page, 'General Admission', 1);
  await reserve(page);

  await expect(heading(page, 'You are in line')).toBeVisible();
  await expect(heading(page, 'Checkout')).toBeVisible({ timeout: 30_000 });
});

test('a lost response does not create a second booking', async ({ page }) => {
  await page.goto(EVENT_PAGE);
  let dropped = false;
  await page.route('**/bookings', async (route) => {
    if (dropped) return route.continue();
    dropped = true;
    await route.fetch(); // The server does the work...
    await route.abort(); // ...but the answer never reaches the browser.
  });
  await add(page, 'VIP', 2);
  await reserve(page);

  await expect(heading(page, 'Checkout')).toBeVisible();
  expect(await query('SELECT count(*)::int AS bookings FROM bookings')).toEqual([{ bookings: 1 }]);
});
