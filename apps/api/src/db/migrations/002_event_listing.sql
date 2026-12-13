-- What the event list needs to look like a shop window.
ALTER TABLE events
  ADD COLUMN genre      text NOT NULL DEFAULT 'Live music',
  ADD COLUMN image_url  text NOT NULL DEFAULT '';

-- "My tickets" lists one buyer's bookings across all events.
CREATE INDEX bookings_user_idx ON bookings (user_id, created_at DESC)
  WHERE status IN ('pending', 'confirmed');
