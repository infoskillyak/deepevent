import crypto from "crypto";
import { query } from "./db.js";

export function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function isValidEmail(email) {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function getAuthContext(req) {
  const rawToken = req.cookies?.ep_session;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const result = await query(
    `
      SELECT
        s.id AS session_id,
        s.expires_at,
        s.admin_id,
        s.person_id,
        s.event_id,
        a.email AS admin_email,
        p.email AS person_email,
        p.name AS person_name,
        ep.id AS event_person_id,
        ep.person_type,
        ep.portal_access_enabled
      FROM sessions s
      LEFT JOIN admins a ON s.admin_id = a.id
      LEFT JOIN people p ON s.person_id = p.id
      LEFT JOIN event_people ep ON ep.person_id = s.person_id AND ep.event_id = s.event_id
      WHERE s.refresh_token_hash = $1
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW()
      LIMIT 1
    `,
    [tokenHash]
  );

  const row = result.rows[0];
  if (!row) return null;

  if (row.admin_id) {
    return {
      type: "admin",
      eventId: row.event_id,
      admin: {
        id: row.admin_id,
        email: row.admin_email,
      },
      sessionId: row.session_id,
    };
  }

  if (row.person_id && row.event_person_id) {
    return {
      type: "person",
      eventId: row.event_id,
      person: {
        id: row.person_id,
        eventPersonId: row.event_person_id,
        email: row.person_email,
        name: row.person_name,
        personType: row.person_type,
        portalAccessEnabled: row.portal_access_enabled,
      },
      sessionId: row.session_id,
    };
  }

  return null;
}

export async function requireAuth(req, res, next) {
  const ctx = await getAuthContext(req);
  if (!ctx) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  req.auth = ctx;
  next();
}

export async function requireAdmin(req, res, next) {
  const ctx = await getAuthContext(req);
  if (!ctx || ctx.type !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  req.auth = ctx;
  next();
}

export async function requirePerson(req, res, next) {
  const ctx = await getAuthContext(req);
  if (!ctx || ctx.type !== "person") {
    return res.status(403).json({ error: "Attendee access required" });
  }
  if (!ctx.person.portalAccessEnabled) {
    return res.status(403).json({ error: "Portal access disabled" });
  }
  req.auth = ctx;
  next();
}
