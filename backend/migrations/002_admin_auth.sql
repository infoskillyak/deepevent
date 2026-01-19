ALTER TABLE admins
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_username_lower
  ON admins (LOWER(username)) WHERE username IS NOT NULL;
