import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { pool } from "./db.js";
import bcrypt from "bcryptjs";

const RETRY_DELAY_MS = 1500;
const MAX_RETRIES = 10;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitForDb() {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        throw err;
      }
      console.log(`Database not ready. Retry ${attempt}/${MAX_RETRIES}...`);
      await sleep(RETRY_DELAY_MS);
    }
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "..", "migrations");

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS migrations (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export async function runMigrations() {
  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);

    const appliedRows = await client.query("SELECT name FROM migrations ORDER BY name");
    const applied = new Set(appliedRows.rows.map((r) => r.name));

    let files = [];
    try {
      files = await fs.readdir(migrationsDir);
    } catch (err) {
      if (err.code === "ENOENT") return;
      throw err;
    }

    const migrations = files.filter((f) => f.endsWith(".sql")).sort();
    for (const file of migrations) {
      if (applied.has(file)) continue;

      const sql = await fs.readFile(path.join(migrationsDir, file), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`Applied migration ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    client.release();
  }
}

export async function ensureSeedData() {
  const eventRes = await pool.query(
    "SELECT id FROM event_settings WHERE is_active = TRUE ORDER BY id LIMIT 1"
  );
  let eventId = eventRes.rows[0]?.id;
  if (!eventId) {
    const fallback = await pool.query(
      "SELECT id FROM event_settings ORDER BY id LIMIT 1"
    );
    eventId = fallback.rows[0]?.id;
  }

  const adminEmail =
    (process.env.ADMIN_SEED_EMAIL || "admin@event.skillyak.com").toLowerCase();
  const adminUsername =
    (process.env.ADMIN_SEED_USERNAME || "admin").toLowerCase();
  const adminPassword = process.env.ADMIN_SEED_PASSWORD || null;
  const passwordHash = adminPassword ? await bcrypt.hash(adminPassword, 10) : null;

  const existing = await pool.query("SELECT * FROM admins WHERE email = $1", [
    adminEmail,
  ]);
  if (!existing.rows[0]) {
    const inserted = await pool.query(
      "INSERT INTO admins (email, username, password_hash) VALUES ($1, $2, $3) RETURNING id",
      [adminEmail, adminUsername || null, passwordHash]
    );
    if (eventId) {
      await pool.query(
        `INSERT INTO admin_event_roles (admin_id, event_id)
         VALUES ($1, $2)
         ON CONFLICT (admin_id, event_id) DO NOTHING`,
        [inserted.rows[0].id, eventId]
      );
    }
  } else {
    const admin = existing.rows[0];
    if (!admin.username && adminUsername) {
      await pool.query("UPDATE admins SET username = $1 WHERE id = $2", [
        adminUsername,
        admin.id,
      ]);
    }
    if (!admin.password_hash && passwordHash) {
      await pool.query("UPDATE admins SET password_hash = $1 WHERE id = $2", [
        passwordHash,
        admin.id,
      ]);
    }
    if (eventId) {
      await pool.query(
        `INSERT INTO admin_event_roles (admin_id, event_id)
         VALUES ($1, $2)
         ON CONFLICT (admin_id, event_id) DO NOTHING`,
        [admin.id, eventId]
      );
    }
  }

  if (eventId) {
    await pool.query(
      `INSERT INTO theme_settings (event_id, preset)
       SELECT $1, 'neon-night'
       WHERE NOT EXISTS (SELECT 1 FROM theme_settings WHERE event_id = $1)`,
      [eventId]
    );
  }

  if (eventId) {
    await pool.query(
      `INSERT INTO branding_settings (event_id, logo_path, favicon_path)
       SELECT $1, NULL, NULL
       WHERE NOT EXISTS (SELECT 1 FROM branding_settings WHERE event_id = $1)`,
      [eventId]
    );
  }

  const fromEmail =
    (process.env.SMTP_FROM_EMAIL || "info@event.skillyak.com").toLowerCase();
  if (eventId) {
    await pool.query(
      `INSERT INTO smtp_settings (event_id, host, port, username, password, secure, from_email)
       SELECT $1, NULL, NULL, NULL, NULL, false, $2
       WHERE NOT EXISTS (SELECT 1 FROM smtp_settings WHERE event_id = $1)`,
      [eventId, fromEmail]
    );
  }
}
