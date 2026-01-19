-- Core schema for Phase 1
CREATE TABLE IF NOT EXISTS event_settings (
  id SERIAL PRIMARY KEY,
  event_name TEXT NOT NULL,
  event_start_at TIMESTAMPTZ NOT NULL,
  event_end_at TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  venue_address TEXT,
  venue_map_link TEXT,
  lunch_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE event_settings
  ADD COLUMN IF NOT EXISTS event_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS venue_address TEXT,
  ADD COLUMN IF NOT EXISTS venue_map_link TEXT,
  ADD COLUMN IF NOT EXISTS lunch_notes TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

INSERT INTO event_settings (event_name, event_start_at, event_end_at, timezone)
SELECT
  'Jaipur Architectural Festival',
  TIMESTAMPTZ '2026-02-05 09:00:00+05:30',
  TIMESTAMPTZ '2026-02-07 18:00:00+05:30',
  'Asia/Kolkata'
WHERE NOT EXISTS (SELECT 1 FROM event_settings);

CREATE TABLE IF NOT EXISTS event_schedule (
  id SERIAL PRIMARY KEY,
  event_settings_id INT REFERENCES event_settings(id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  title TEXT NOT NULL,
  start_time TIME,
  end_time TIME,
  location TEXT,
  notes TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS people (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  firm TEXT,
  person_type TEXT NOT NULL DEFAULT 'attendee',
  portal_access_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  occupancy_preference TEXT DEFAULT 'single',
  roommate_person_id INT REFERENCES people(id),
  hotel_name TEXT,
  room_number TEXT,
  stay_check_in DATE,
  stay_check_out DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_people_email_lower
  ON people (LOWER(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS magic_link_tokens (
  id SERIAL PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  person_id INT REFERENCES people(id) ON DELETE CASCADE,
  admin_id INT REFERENCES admins(id) ON DELETE CASCADE,
  remember_device BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE magic_link_tokens
  ADD COLUMN IF NOT EXISTS remember_device BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  person_id INT REFERENCES people(id) ON DELETE CASCADE,
  admin_id INT REFERENCES admins(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  user_agent TEXT,
  ip_address TEXT
);

CREATE TABLE IF NOT EXISTS travel_preferences (
  id SERIAL PRIMARY KEY,
  person_id INT NOT NULL UNIQUE REFERENCES people(id) ON DELETE CASCADE,
  preferred_datetime TIMESTAMPTZ,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS logistics (
  id SERIAL PRIMARY KEY,
  person_id INT NOT NULL UNIQUE REFERENCES people(id) ON DELETE CASCADE,
  flight_airline TEXT,
  flight_number TEXT,
  flight_departure_at TIMESTAMPTZ,
  flight_arrival_at TIMESTAMPTZ,
  flight_pnr TEXT,
  taxi_driver_name TEXT,
  taxi_vehicle_number TEXT,
  taxi_vehicle_color TEXT,
  taxi_pickup_at TIMESTAMPTZ,
  taxi_pickup_location TEXT,
  hotel_name TEXT,
  room_number TEXT,
  stay_check_in DATE,
  stay_check_out DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  person_id INT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT,
  file_size INT,
  uploaded_by_admin_id INT REFERENCES admins(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS badges (
  id SERIAL PRIMARY KEY,
  person_id INT NOT NULL UNIQUE REFERENCES people(id) ON DELETE CASCADE,
  qr_token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS checkins (
  id SERIAL PRIMARY KEY,
  person_id INT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  day_date DATE NOT NULL,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_in_by_admin_id INT REFERENCES admins(id),
  UNIQUE (person_id, day_date)
);

CREATE TABLE IF NOT EXISTS smtp_settings (
  id SERIAL PRIMARY KEY,
  host TEXT,
  port INT,
  username TEXT,
  password TEXT,
  secure BOOLEAN NOT NULL DEFAULT FALSE,
  from_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS theme_settings (
  id SERIAL PRIMARY KEY,
  preset TEXT NOT NULL DEFAULT 'neon-night',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS branding_settings (
  id SERIAL PRIMARY KEY,
  logo_path TEXT,
  favicon_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_admin_id INT REFERENCES admins(id),
  actor_person_id INT REFERENCES people(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id INT,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
