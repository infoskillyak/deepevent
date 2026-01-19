ALTER TABLE event_settings
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS admin_event_roles (
  id SERIAL PRIMARY KEY,
  admin_id INT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  event_id INT NOT NULL REFERENCES event_settings(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'admin',
  UNIQUE (admin_id, event_id)
);

CREATE TABLE IF NOT EXISTS event_people (
  id SERIAL PRIMARY KEY,
  event_id INT NOT NULL REFERENCES event_settings(id) ON DELETE CASCADE,
  person_id INT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  person_type TEXT NOT NULL DEFAULT 'attendee',
  portal_access_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  occupancy_preference TEXT DEFAULT 'single',
  roommate_event_person_id INT REFERENCES event_people(id),
  participation_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  participation_confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, person_id)
);

ALTER TABLE branding_settings
  ADD COLUMN IF NOT EXISTS event_id INT REFERENCES event_settings(id);

ALTER TABLE theme_settings
  ADD COLUMN IF NOT EXISTS event_id INT REFERENCES event_settings(id);

ALTER TABLE smtp_settings
  ADD COLUMN IF NOT EXISTS event_id INT REFERENCES event_settings(id);

ALTER TABLE custom_fields
  ADD COLUMN IF NOT EXISTS event_id INT REFERENCES event_settings(id);

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS event_id INT REFERENCES event_settings(id);

ALTER TABLE magic_link_tokens
  ADD COLUMN IF NOT EXISTS event_id INT REFERENCES event_settings(id);

ALTER TABLE travel_preferences
  ADD COLUMN IF NOT EXISTS event_person_id INT REFERENCES event_people(id);

ALTER TABLE logistics
  ADD COLUMN IF NOT EXISTS event_person_id INT REFERENCES event_people(id);

ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS event_person_id INT REFERENCES event_people(id);

ALTER TABLE badges
  ADD COLUMN IF NOT EXISTS event_person_id INT REFERENCES event_people(id);

ALTER TABLE checkins
  ADD COLUMN IF NOT EXISTS event_person_id INT REFERENCES event_people(id);

ALTER TABLE custom_field_values
  ADD COLUMN IF NOT EXISTS event_person_id INT REFERENCES event_people(id);

ALTER TABLE custom_fields
  DROP CONSTRAINT IF EXISTS custom_fields_field_key_key;

ALTER TABLE travel_preferences
  DROP CONSTRAINT IF EXISTS travel_preferences_person_id_key;

ALTER TABLE logistics
  DROP CONSTRAINT IF EXISTS logistics_person_id_key;

ALTER TABLE badges
  DROP CONSTRAINT IF EXISTS badges_person_id_key;

ALTER TABLE custom_field_values
  DROP CONSTRAINT IF EXISTS custom_field_values_person_id_custom_field_id_key;

ALTER TABLE checkins
  DROP CONSTRAINT IF EXISTS checkins_person_id_day_date_key;

DO $$
DECLARE
  evt_id INT;
BEGIN
  SELECT id INTO evt_id FROM event_settings ORDER BY id LIMIT 1;
  IF evt_id IS NULL THEN
    INSERT INTO event_settings (event_name, event_start_at, event_end_at, timezone, is_active)
    VALUES ('Jaipur Architectural Festival', TIMESTAMPTZ '2026-02-05 09:00:00+05:30', TIMESTAMPTZ '2026-02-07 18:00:00+05:30', 'Asia/Kolkata', TRUE)
    RETURNING id INTO evt_id;
  END IF;

  UPDATE branding_settings SET event_id = evt_id WHERE event_id IS NULL;
  UPDATE theme_settings SET event_id = evt_id WHERE event_id IS NULL;
  UPDATE smtp_settings SET event_id = evt_id WHERE event_id IS NULL;
  UPDATE custom_fields SET event_id = evt_id WHERE event_id IS NULL;
  UPDATE sessions SET event_id = evt_id WHERE event_id IS NULL;
  UPDATE magic_link_tokens SET event_id = evt_id WHERE event_id IS NULL;

  INSERT INTO admin_event_roles (admin_id, event_id)
  SELECT a.id, evt_id FROM admins a
  ON CONFLICT (admin_id, event_id) DO NOTHING;

  INSERT INTO event_people
    (event_id, person_id, person_type, portal_access_enabled, occupancy_preference,
     participation_confirmed, participation_confirmed_at, created_at, updated_at)
  SELECT
    evt_id,
    p.id,
    COALESCE(p.person_type, 'attendee'),
    COALESCE(p.portal_access_enabled, FALSE),
    COALESCE(p.occupancy_preference, 'single'),
    COALESCE(p.participation_confirmed, FALSE),
    p.participation_confirmed_at,
    p.created_at,
    p.updated_at
  FROM people p
  ON CONFLICT (event_id, person_id) DO NOTHING;

  UPDATE event_people ep
  SET roommate_event_person_id = ep2.id
  FROM people p
  JOIN event_people ep2 ON ep2.person_id = p.roommate_person_id
  WHERE ep.person_id = p.id
    AND ep.event_id = ep2.event_id
    AND p.roommate_person_id IS NOT NULL;

  UPDATE travel_preferences tp
  SET event_person_id = ep.id
  FROM event_people ep
  WHERE ep.person_id = tp.person_id AND tp.event_person_id IS NULL;

  UPDATE logistics l
  SET event_person_id = ep.id
  FROM event_people ep
  WHERE ep.person_id = l.person_id AND l.event_person_id IS NULL;

  UPDATE documents d
  SET event_person_id = ep.id
  FROM event_people ep
  WHERE ep.person_id = d.person_id AND d.event_person_id IS NULL;

  UPDATE badges b
  SET event_person_id = ep.id
  FROM event_people ep
  WHERE ep.person_id = b.person_id AND b.event_person_id IS NULL;

  UPDATE checkins c
  SET event_person_id = ep.id
  FROM event_people ep
  WHERE ep.person_id = c.person_id AND c.event_person_id IS NULL;

  UPDATE custom_field_values v
  SET event_person_id = ep.id
  FROM event_people ep
  WHERE ep.person_id = v.person_id AND v.event_person_id IS NULL;
END $$;

ALTER TABLE branding_settings
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE theme_settings
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE smtp_settings
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE custom_fields
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE sessions
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE magic_link_tokens
  ALTER COLUMN event_id SET NOT NULL;

ALTER TABLE travel_preferences
  ALTER COLUMN event_person_id SET NOT NULL;

ALTER TABLE logistics
  ALTER COLUMN event_person_id SET NOT NULL;

ALTER TABLE documents
  ALTER COLUMN event_person_id SET NOT NULL;

ALTER TABLE badges
  ALTER COLUMN event_person_id SET NOT NULL;

ALTER TABLE checkins
  ALTER COLUMN event_person_id SET NOT NULL;

ALTER TABLE custom_field_values
  ALTER COLUMN event_person_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_fields_event_key
  ON custom_fields (event_id, field_key);

CREATE UNIQUE INDEX IF NOT EXISTS idx_event_people_unique
  ON event_people (event_id, person_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_travel_event_person
  ON travel_preferences (event_person_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_logistics_event_person
  ON logistics (event_person_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_badges_event_person
  ON badges (event_person_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_checkins_event_person_day
  ON checkins (event_person_id, day_date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_field_values_event_person
  ON custom_field_values (event_person_id, custom_field_id);
