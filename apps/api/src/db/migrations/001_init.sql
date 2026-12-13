-- Every table starts its primary key with event_id. A booking only ever touches one event, so
-- events can later be spread over several databases without any cross-database transaction.

CREATE TABLE events (
  id         text PRIMARY KEY,
  artist     text NOT NULL,
  tour       text NOT NULL,
  venue      text NOT NULL,
  city       text NOT NULL,
  time_zone  text NOT NULL,
  starts_at  timestamptz NOT NULL
);

CREATE TABLE tiers (
  event_id     text NOT NULL REFERENCES events (id),
  code         text NOT NULL,
  name         text NOT NULL,
  description  text NOT NULL,
  price_cents  integer NOT NULL CHECK (price_cents > 0),
  sort_order   smallint NOT NULL,
  PRIMARY KEY (event_id, code)
);

CREATE TABLE bookings (
  event_id         text NOT NULL REFERENCES events (id),
  id               uuid NOT NULL,
  user_id          text NOT NULL,
  status           text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'confirmed', 'cancelled', 'expired')),
  total_cents      integer NOT NULL CHECK (total_cents > 0),
  hold_expires_at  timestamptz NOT NULL,
  idempotency_key  text NOT NULL,
  request_hash     text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, id),
  -- A retried or double-clicked request finds the first booking instead of creating another.
  UNIQUE (event_id, user_id, idempotency_key)
);

CREATE INDEX bookings_expiry_idx ON bookings (hold_expires_at) WHERE status = 'pending';

CREATE TABLE booking_items (
  event_id          text NOT NULL,
  booking_id        uuid NOT NULL,
  tier_code         text NOT NULL,
  quantity          smallint NOT NULL CHECK (quantity > 0),
  unit_price_cents  integer NOT NULL, -- price at the time of booking
  PRIMARY KEY (event_id, booking_id, tier_code),
  FOREIGN KEY (event_id, booking_id) REFERENCES bookings (event_id, id),
  FOREIGN KEY (event_id, tier_code) REFERENCES tiers (event_id, code)
);

-- One row per physical ticket. A row has a single booking_id column, so a ticket cannot have
-- two owners even if the application code is wrong.
CREATE TABLE tickets (
  event_id         text NOT NULL,
  tier_code        text NOT NULL,
  number           integer NOT NULL,
  status           text NOT NULL DEFAULT 'available',
  booking_id       uuid,
  hold_expires_at  timestamptz,
  PRIMARY KEY (event_id, tier_code, number),
  FOREIGN KEY (event_id, tier_code) REFERENCES tiers (event_id, code),
  FOREIGN KEY (event_id, booking_id) REFERENCES bookings (event_id, id),
  CONSTRAINT tickets_owner_matches_status CHECK (
       (status = 'available' AND booking_id IS NULL     AND hold_expires_at IS NULL)
    OR (status = 'held'      AND booking_id IS NOT NULL AND hold_expires_at IS NOT NULL)
    OR (status = 'sold'      AND booking_id IS NOT NULL AND hold_expires_at IS NULL)
  )
);

-- Used to claim tickets: free ones first, then expired holds. Each index contains only rows in that
-- state, so claiming stays fast for a stadium and gets cheaper as the event sells out.
CREATE INDEX tickets_free_idx ON tickets (event_id, tier_code, number) WHERE status = 'available';
CREATE INDEX tickets_held_idx ON tickets (event_id, tier_code, hold_expires_at) WHERE status = 'held';
CREATE INDEX tickets_booking_idx ON tickets (event_id, booking_id) WHERE booking_id IS NOT NULL;

-- One row per payment attempt. The id doubles as the idempotency key at the payment provider.
CREATE TABLE payments (
  id            uuid PRIMARY KEY,
  event_id      text NOT NULL,
  booking_id    uuid NOT NULL,
  amount_cents  integer NOT NULL,
  status        text NOT NULL DEFAULT 'processing'
                CHECK (status IN ('processing', 'declined', 'capture_pending', 'captured',
                                  'void_pending', 'voided')),
  -- The recovery worker leaves the row alone until then, so it does not race a live request.
  lease_until   timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (event_id, booking_id) REFERENCES bookings (event_id, id)
);

-- A booking has at most one live payment, so a double click on "Pay" cannot charge twice.
CREATE UNIQUE INDEX payments_one_live_per_booking ON payments (event_id, booking_id)
  WHERE status IN ('processing', 'capture_pending', 'captured', 'void_pending');
CREATE INDEX payments_booking_idx ON payments (event_id, booking_id, created_at DESC);
CREATE INDEX payments_unfinished_idx ON payments (lease_until)
  WHERE status IN ('processing', 'capture_pending', 'void_pending');
