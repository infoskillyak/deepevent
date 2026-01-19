ALTER TABLE event_people
  ADD COLUMN IF NOT EXISTS transport_status TEXT NOT NULL DEFAULT 'not_assigned',
  ADD COLUMN IF NOT EXISTS transport_mode TEXT,
  ADD COLUMN IF NOT EXISTS stay_status TEXT NOT NULL DEFAULT 'not_assigned',
  ADD COLUMN IF NOT EXISTS cab_status TEXT NOT NULL DEFAULT 'not_assigned';

CREATE TABLE IF NOT EXISTS transport_legs (
  id SERIAL PRIMARY KEY,
  event_person_id INT NOT NULL REFERENCES event_people(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  carrier TEXT,
  service_number TEXT,
  booking_ref TEXT,
  pnr TEXT,
  from_location TEXT,
  to_location TEXT,
  depart_at TIMESTAMPTZ,
  arrive_at TIMESTAMPTZ,
  ticket_file_path TEXT,
  ticket_file_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stay_rooms (
  id SERIAL PRIMARY KEY,
  event_person_id INT NOT NULL REFERENCES event_people(id) ON DELETE CASCADE,
  hotel_name TEXT,
  room_number TEXT,
  room_type TEXT,
  occupancy TEXT,
  check_in DATE,
  check_out DATE,
  booking_ref TEXT,
  confirmation_file_path TEXT,
  confirmation_file_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cab_bookings (
  id SERIAL PRIMARY KEY,
  event_person_id INT NOT NULL REFERENCES event_people(id) ON DELETE CASCADE,
  driver_name TEXT,
  vehicle_number TEXT,
  vehicle_color TEXT,
  pickup_at TIMESTAMPTZ,
  pickup_location TEXT,
  drop_location TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_messages (
  id SERIAL PRIMARY KEY,
  event_id INT NOT NULL REFERENCES event_settings(id) ON DELETE CASCADE,
  admin_id INT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  body_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_recipients (
  id SERIAL PRIMARY KEY,
  message_id INT NOT NULL REFERENCES email_messages(id) ON DELETE CASCADE,
  event_person_id INT REFERENCES event_people(id) ON DELETE SET NULL,
  recipient_name TEXT,
  recipient_email TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  sent_at TIMESTAMPTZ
);

DO $$
BEGIN
  INSERT INTO transport_legs
    (event_person_id, mode, carrier, service_number, pnr, depart_at, arrive_at, created_at, updated_at)
  SELECT
    l.event_person_id,
    'flight',
    l.flight_airline,
    l.flight_number,
    l.flight_pnr,
    l.flight_departure_at,
    l.flight_arrival_at,
    l.created_at,
    l.updated_at
  FROM logistics l
  WHERE l.event_person_id IS NOT NULL
    AND (
      l.flight_airline IS NOT NULL OR l.flight_number IS NOT NULL OR l.flight_pnr IS NOT NULL
      OR l.flight_departure_at IS NOT NULL OR l.flight_arrival_at IS NOT NULL
    );

  INSERT INTO stay_rooms
    (event_person_id, hotel_name, room_number, check_in, check_out, created_at, updated_at)
  SELECT
    l.event_person_id,
    l.hotel_name,
    l.room_number,
    l.stay_check_in,
    l.stay_check_out,
    l.created_at,
    l.updated_at
  FROM logistics l
  WHERE l.event_person_id IS NOT NULL
    AND (
      l.hotel_name IS NOT NULL OR l.room_number IS NOT NULL
      OR l.stay_check_in IS NOT NULL OR l.stay_check_out IS NOT NULL
    );

  INSERT INTO cab_bookings
    (event_person_id, driver_name, vehicle_number, vehicle_color, pickup_at, pickup_location, created_at, updated_at)
  SELECT
    l.event_person_id,
    l.taxi_driver_name,
    l.taxi_vehicle_number,
    l.taxi_vehicle_color,
    l.taxi_pickup_at,
    l.taxi_pickup_location,
    l.created_at,
    l.updated_at
  FROM logistics l
  WHERE l.event_person_id IS NOT NULL
    AND (
      l.taxi_driver_name IS NOT NULL OR l.taxi_vehicle_number IS NOT NULL
      OR l.taxi_pickup_at IS NOT NULL OR l.taxi_pickup_location IS NOT NULL
    );

  UPDATE event_people ep
  SET transport_status = CASE
      WHEN l.flight_status = 'booked' THEN 'assigned'
      WHEN l.flight_airline IS NOT NULL OR l.flight_number IS NOT NULL OR l.flight_departure_at IS NOT NULL THEN 'assigned'
      ELSE ep.transport_status
    END,
    transport_mode = CASE
      WHEN l.flight_airline IS NOT NULL OR l.flight_number IS NOT NULL OR l.flight_departure_at IS NOT NULL THEN 'flight'
      ELSE ep.transport_mode
    END,
    stay_status = CASE
      WHEN l.stay_status = 'assigned' THEN 'assigned'
      WHEN l.hotel_name IS NOT NULL OR l.room_number IS NOT NULL OR l.stay_check_in IS NOT NULL THEN 'assigned'
      ELSE ep.stay_status
    END,
    cab_status = CASE
      WHEN l.cab_status = 'assigned' THEN 'assigned'
      WHEN l.taxi_driver_name IS NOT NULL OR l.taxi_vehicle_number IS NOT NULL OR l.taxi_pickup_at IS NOT NULL THEN 'assigned'
      ELSE ep.cab_status
    END
  FROM logistics l
  WHERE l.event_person_id = ep.id;
END $$;
