import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import nodemailer from "nodemailer";
import bcrypt from "bcryptjs";
import { query } from "./db.js";
import { ensureSeedData, runMigrations, waitForDb } from "./migrate.js";
import {
  generateToken,
  hashToken,
  isValidEmail,
  getAuthContext,
  requireAuth,
} from "./auth.js";
import { ensureStorage, resolveExistingUploadPath } from "./storage.js";
import adminRouter from "./routes/admin.js";
import attendeeRouter from "./routes/attendee.js";

dotenv.config();

const FRONTEND_URL = process.env.APP_PUBLIC_URL || "http://localhost:5174";

const app = express();
app.use(
  cors({
    origin: FRONTEND_URL,
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

const SESSION_COOKIE = "ep_session";
const MAGIC_LINK_TTL_MINUTES = 15;
const REMEMBER_DAYS = 30;
const DEFAULT_SESSION_DAYS = 1;

async function getActiveEventId() {
  const active = await query(
    "SELECT id FROM event_settings WHERE is_active = TRUE ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1"
  );
  if (active.rows[0]) return active.rows[0].id;

  const fallback = await query(
    "SELECT id FROM event_settings ORDER BY id DESC LIMIT 1"
  );
  return fallback.rows[0]?.id || null;
}

async function getAdminDefaultEventId(adminId) {
  const active = await query(
    `SELECT e.id
     FROM event_settings e
     JOIN admin_event_roles r ON r.event_id = e.id
     WHERE r.admin_id = $1 AND e.is_active = TRUE
     ORDER BY e.updated_at DESC NULLS LAST, e.id DESC
     LIMIT 1`,
    [adminId]
  );
  if (active.rows[0]) return active.rows[0].id;

  const any = await query(
    "SELECT event_id FROM admin_event_roles WHERE admin_id = $1 ORDER BY event_id LIMIT 1",
    [adminId]
  );
  if (any.rows[0]) return any.rows[0].event_id;

  const fallback = await getActiveEventId();
  if (fallback) {
    await query(
      `INSERT INTO admin_event_roles (admin_id, event_id)
       VALUES ($1, $2)
       ON CONFLICT (admin_id, event_id) DO NOTHING`,
      [adminId, fallback]
    );
  }
  return fallback;
}

async function getEventIdForRequest(req) {
  const ctx = await getAuthContext(req);
  if (ctx?.eventId) return ctx.eventId;
  return getActiveEventId();
}

async function getSmtpSettings(eventId) {
  if (!eventId) return {};
  const { rows } = await query(
    "SELECT * FROM smtp_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [eventId]
  );
  const db = rows[0] || {};

  const host = db.host || process.env.SMTP_HOST || null;
  const port = Number(db.port || process.env.SMTP_PORT || 0) || null;
  const username = db.username || process.env.SMTP_USER || null;
  const password = db.password || process.env.SMTP_PASS || null;
  const secure =
    typeof db.secure === "boolean"
      ? db.secure
      : process.env.SMTP_SECURE === "true";
  const fromEmail =
    db.from_email || process.env.SMTP_FROM_EMAIL || "info@event.skillyak.com";

  return { host, port, username, password, secure, fromEmail };
}

async function sendMagicLink(email, link, eventId) {
  const smtp = await getSmtpSettings(eventId);
  if (!smtp.host || !smtp.port) {
    console.log("SMTP not configured. Magic link:", link);
    return { sent: false };
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: Boolean(smtp.secure),
    auth: smtp.username ? { user: smtp.username, pass: smtp.password } : undefined,
  });

  await transporter.sendMail({
    from: smtp.fromEmail,
    to: email,
    subject: "Your Event Portal login link",
    text: `Use this link to log in: ${link}\nThis link expires in ${MAGIC_LINK_TTL_MINUTES} minutes.`,
  });

  return { sent: true };
}

async function createSession({
  req,
  res,
  adminId,
  personId,
  rememberDevice,
  eventId,
}) {
  const sessionToken = generateToken();
  const sessionHash = hashToken(sessionToken);
  const maxAgeDays = rememberDevice ? REMEMBER_DAYS : DEFAULT_SESSION_DAYS;
  const expiresAt = new Date(Date.now() + maxAgeDays * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO sessions (person_id, admin_id, event_id, refresh_token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      personId || null,
      adminId || null,
      eventId || null,
      sessionHash,
      expiresAt,
      req.get("user-agent") || null,
      req.ip,
    ]
  );

  res.cookie(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
  });
}

app.get("/api/health", async (_req, res) => {
  res.json({ ok: true, service: "event-portal-backend" });
});

app.get("/api/event", async (req, res) => {
  const eventId = await getEventIdForRequest(req);
  if (!eventId) return res.json(null);
  const r = await query(
    "SELECT event_name, event_start_at, event_end_at, timezone, venue_address, venue_map_link, lunch_notes FROM event_settings WHERE id = $1",
    [eventId]
  );
  res.json(r.rows[0] ?? null);
});

app.get("/api/branding", async (_req, res) => {
  const eventId = await getEventIdForRequest(_req);
  if (!eventId) return res.json(null);
  const r = await query(
    "SELECT * FROM branding_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [eventId]
  );
  const branding = r.rows[0] || null;
  if (!branding) return res.json(null);

  res.json({
    logo_url: branding.logo_path ? "/api/branding/logo" : null,
    favicon_url: branding.favicon_path ? "/api/branding/favicon" : null,
  });
});

app.get("/api/branding/logo", async (_req, res) => {
  const eventId = await getEventIdForRequest(_req);
  if (!eventId) return res.status(404).end();
  const r = await query(
    "SELECT * FROM branding_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [eventId]
  );
  const branding = r.rows[0];
  if (!branding?.logo_path) return res.status(404).end();
  const absPath = await resolveExistingUploadPath(branding.logo_path);
  res.sendFile(absPath);
});

app.get("/api/branding/favicon", async (_req, res) => {
  const eventId = await getEventIdForRequest(_req);
  if (!eventId) return res.status(404).end();
  const r = await query(
    "SELECT * FROM branding_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [eventId]
  );
  const branding = r.rows[0];
  if (!branding?.favicon_path) return res.status(404).end();
  const absPath = await resolveExistingUploadPath(branding.favicon_path);
  res.sendFile(absPath);
});

app.get("/api/theme", async (_req, res) => {
  const eventId = await getEventIdForRequest(_req);
  if (!eventId) return res.json(null);
  const r = await query(
    "SELECT * FROM theme_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [eventId]
  );
  res.json(r.rows[0] || null);
});

app.post("/api/auth/request-link", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const audience = req.body?.audience === "admin" ? "admin" : "person";
  const rememberDevice = Boolean(req.body?.rememberDevice);
  const requestedEventId = req.body?.event_id
    ? Number(req.body.event_id)
    : null;

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }

  let target = null;
  let eventId = null;
  if (audience === "admin") {
    const r = await query("SELECT id, email FROM admins WHERE email = $1", [email]);
    target = r.rows[0] || null;
    if (target) {
      eventId = await getAdminDefaultEventId(target.id);
    }
  } else {
    const r = await query(
      `SELECT p.id AS person_id, p.email, ep.id AS event_person_id, ep.event_id,
              ep.portal_access_enabled, e.event_name, e.event_start_at
       FROM people p
       JOIN event_people ep ON ep.person_id = p.id
       JOIN event_settings e ON e.id = ep.event_id
       WHERE LOWER(p.email) = $1`,
      [email]
    );
    const matches = r.rows.filter((row) => row.portal_access_enabled);
    if (!matches.length) {
      return res.status(403).json({
        error: "Portal access is disabled for this email. Please contact the event team.",
      });
    }

    let selected = null;
    if (requestedEventId) {
      selected = matches.find((row) => row.event_id === requestedEventId);
      if (!selected) {
        return res.status(403).json({
          error: "Portal access is disabled for this email. Please contact the event team.",
        });
      }
    } else if (matches.length > 1) {
      return res.json({
        multiple_events: true,
        events: matches.map((row) => ({
          event_id: row.event_id,
          event_name: row.event_name,
          event_start_at: row.event_start_at,
        })),
      });
    } else {
      selected = matches[0];
    }

    target = {
      id: selected.person_id,
      email: selected.email,
    };
    eventId = selected.event_id;
  }

  if (!target || !eventId) {
    return res.status(403).json({
      error: "Portal access is disabled for this email. Please contact the event team.",
    });
  }

  const token = generateToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MINUTES * 60 * 1000);

  await query(
    `INSERT INTO magic_link_tokens (token_hash, email, person_id, admin_id, event_id, remember_device, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      tokenHash,
      email,
      audience === "person" ? target.id : null,
      audience === "admin" ? target.id : null,
      eventId,
      rememberDevice,
      expiresAt,
    ]
  );

  const link = `${FRONTEND_URL}/auth/verify?token=${token}&audience=${audience}`;
  const mailStatus = await sendMagicLink(email, link, eventId);

  res.json({ ok: true, sent: mailStatus.sent });
});

app.post("/api/auth/admin-login", async (req, res) => {
  const identifier = String(req.body?.identifier || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const rememberDevice = Boolean(req.body?.rememberDevice);

  if (!identifier || !password) {
    return res.status(400).json({ error: "Username/email and password required." });
  }

  const isEmail = identifier.includes("@");
  const adminRes = await query(
    isEmail
      ? "SELECT * FROM admins WHERE LOWER(email) = $1"
      : "SELECT * FROM admins WHERE LOWER(username) = $1",
    [identifier]
  );
  const admin = adminRes.rows[0];
  if (!admin || !admin.password_hash) {
    return res.status(401).json({ error: "Invalid credentials." });
  }

  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials." });
  }

  const eventId = await getAdminDefaultEventId(admin.id);
  await createSession({ req, res, adminId: admin.id, rememberDevice, eventId });
  res.json({ ok: true });
});

app.get("/api/auth/verify", async (req, res) => {
  const token = String(req.query.token || "");
  const audience = req.query.audience === "admin" ? "admin" : "person";
  if (!token) {
    return res.status(400).json({ error: "Missing token." });
  }

  const tokenHash = hashToken(token);
  const r = await query(
    `SELECT * FROM magic_link_tokens
     WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [tokenHash]
  );
  const record = r.rows[0];
  if (!record) {
    return res.status(400).json({ error: "Invalid or expired link." });
  }

  if (audience === "admin" && !record.admin_id) {
    return res.status(400).json({ error: "Invalid admin link." });
  }
  if (audience === "person" && !record.person_id) {
    return res.status(400).json({ error: "Invalid attendee link." });
  }

  await query("UPDATE magic_link_tokens SET consumed_at = NOW() WHERE id = $1", [
    record.id,
  ]);

  if (!record.event_id) {
    return res.status(400).json({ error: "Invalid login link." });
  }

  if (audience === "person") {
    const personCheck = await query(
      `SELECT ep.id
       FROM event_people ep
       WHERE ep.person_id = $1 AND ep.event_id = $2 AND ep.portal_access_enabled = TRUE`,
      [record.person_id, record.event_id]
    );
    if (!personCheck.rows[0]) {
      return res.status(403).json({ error: "Portal access disabled." });
    }
  }

  await createSession({
    req,
    res,
    adminId: record.admin_id,
    personId: record.person_id,
    rememberDevice: record.remember_device,
    eventId: record.event_id,
  });

  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  let event = null;
  if (req.auth?.eventId) {
    const eventRes = await query(
      "SELECT id, event_name, event_start_at, event_end_at, timezone FROM event_settings WHERE id = $1",
      [req.auth.eventId]
    );
    event = eventRes.rows[0] || null;
  }
  res.json({ ok: true, auth: { ...req.auth, event } });
});

app.post("/api/auth/logout", requireAuth, async (req, res) => {
  await query("UPDATE sessions SET revoked_at = NOW() WHERE id = $1", [
    req.auth.sessionId,
  ]);
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

app.get("/api/scan/:token", async (req, res) => {
  const token = String(req.params.token || "").trim();
  if (!token) return res.status(400).json({ error: "Invalid QR." });

  const badgeRes = await query(
    `SELECT b.qr_token, ep.id AS event_person_id, p.id AS person_id,
            p.name, p.firm, ep.person_type
     FROM badges b
     JOIN event_people ep ON ep.id = b.event_person_id
     JOIN people p ON p.id = b.person_id
     WHERE b.qr_token = $1`,
    [token]
  );
  const badge = badgeRes.rows[0];
  if (!badge) return res.status(404).json({ error: "Invalid QR." });

  const checkins = await query(
    "SELECT day_date, checked_in_at FROM checkins WHERE event_person_id = $1 ORDER BY day_date",
    [badge.event_person_id]
  );

  res.json({
    name: badge.name,
    firm: badge.firm,
    person_type: badge.person_type,
    checkins: checkins.rows,
  });
});

app.use("/api/admin", adminRouter);
app.use("/api/attendee", attendeeRouter);

const port = process.env.PORT || 3000;

async function start() {
  await waitForDb();
  await runMigrations();
  await ensureSeedData();
  await ensureStorage();

  app.listen(port, () => {
    console.log(`Backend listening on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
