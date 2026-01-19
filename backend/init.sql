-- Minimal schema for Phase 1 starter
CREATE TABLE IF NOT EXISTS event_settings (
  id               SERIAL PRIMARY KEY,
  event_name       TEXT NOT NULL,
  event_start_at   TIMESTAMPTZ NOT NULL,
  timezone         TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default event (Jaipur Architectural Festival)
INSERT INTO event_settings (event_name, event_start_at, timezone)
SELECT
  'Jaipur Architectural Festival',
  TIMESTAMPTZ '2026-02-05 09:00:00+05:30',
  'Asia/Kolkata'
WHERE NOT EXISTS (SELECT 1 FROM event_settings);
