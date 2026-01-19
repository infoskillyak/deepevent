import express from "express";
import path from "path";
import multer from "multer";
import * as XLSX from "xlsx";
import fs from "fs/promises";
import crypto from "crypto";
import { stringify } from "csv-stringify/sync";
import nodemailer from "nodemailer";
import bcrypt from "bcryptjs";
import { query } from "../db.js";
import { requireAdmin, isValidEmail } from "../auth.js";
import { UPLOAD_DIR, resolveExistingUploadPath } from "../storage.js";
import { generateBadgePdf, getOrCreateBadge } from "../badge.js";
import { extractFieldsFromText, ocrExtractText } from "../documentScan.js";

const router = express.Router();
router.use(requireAdmin);

router.use(async (req, res, next) => {
  const eventId = Number(req.auth?.eventId);
  if (!eventId) {
    return res.status(400).json({ error: "No event selected." });
  }
  const role = await query(
    "SELECT 1 FROM admin_event_roles WHERE admin_id = $1 AND event_id = $2",
    [req.auth.admin.id, eventId]
  );
  if (!role.rows[0]) {
    return res.status(403).json({ error: "No access to this event." });
  }
  next();
});

function buildStorage(subdir) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, path.join(UPLOAD_DIR, subdir));
    },
    filename: (_req, file, cb) => {
      const safeBase = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `${Date.now()}_${safeBase}`);
    },
  });
}

const docUpload = multer({ storage: buildStorage("docs") });
const brandingUpload = multer({ storage: buildStorage("branding") });
const importUpload = multer({ storage: buildStorage("imports") });
const transportUpload = multer({ storage: buildStorage("transport") });
const stayUpload = multer({ storage: buildStorage("stay") });

async function getEventSettings(eventId) {
  const r = await query("SELECT * FROM event_settings WHERE id = $1", [
    eventId,
  ]);
  return r.rows[0] || null;
}

async function getSmtpSettings(eventId) {
  const r = await query(
    "SELECT * FROM smtp_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [eventId]
  );
  return r.rows[0] || null;
}

function hashBody(body) {
  return crypto.createHash("sha256").update(body).digest("hex");
}

function getReportParams(req) {
  const search = String(req.query?.search || "").trim().toLowerCase();
  const page = Math.max(1, Number(req.query?.page || 1));
  const pageSize = Math.min(100, Math.max(5, Number(req.query?.pageSize || 20)));
  const offset = (page - 1) * pageSize;
  return { search, page, pageSize, offset };
}

router.get("/events", async (req, res) => {
  const r = await query(
    `SELECT e.*
     FROM event_settings e
     JOIN admin_event_roles r ON r.event_id = e.id
     WHERE r.admin_id = $1
     ORDER BY e.created_at DESC, e.id DESC`,
    [req.auth.admin.id]
  );
  res.json(r.rows);
});

router.post("/events", async (req, res) => {
  const { event_name, event_start_at, event_end_at, timezone } = req.body || {};
  if (!event_name || !event_start_at) {
    return res.status(400).json({ error: "Event name and start date are required." });
  }

  const created = await query(
    `INSERT INTO event_settings (event_name, event_start_at, event_end_at, timezone, is_active)
     VALUES ($1, $2, $3, $4, FALSE)
     RETURNING *`,
    [
      event_name,
      event_start_at,
      event_end_at || null,
      timezone || "Asia/Kolkata",
    ]
  );
  const event = created.rows[0];

  await query(
    `INSERT INTO admin_event_roles (admin_id, event_id)
     VALUES ($1, $2)
     ON CONFLICT (admin_id, event_id) DO NOTHING`,
    [req.auth.admin.id, event.id]
  );

  await query(
    `INSERT INTO theme_settings (event_id, preset)
     VALUES ($1, 'neon-night')`,
    [event.id]
  );

  await query(
    `INSERT INTO branding_settings (event_id, logo_path, favicon_path)
     VALUES ($1, NULL, NULL)`,
    [event.id]
  );

  const fromEmail =
    (process.env.SMTP_FROM_EMAIL || "info@event.skillyak.com").toLowerCase();
  await query(
    `INSERT INTO smtp_settings (event_id, host, port, username, password, secure, from_email)
     VALUES ($1, NULL, NULL, NULL, NULL, false, $2)`,
    [event.id, fromEmail]
  );

  await query("UPDATE sessions SET event_id = $1 WHERE id = $2", [
    event.id,
    req.auth.sessionId,
  ]);

  res.json(event);
});

router.post("/events/switch", async (req, res) => {
  const eventId = Number(req.body?.event_id);
  if (!eventId) return res.status(400).json({ error: "Event required." });

  const role = await query(
    "SELECT 1 FROM admin_event_roles WHERE admin_id = $1 AND event_id = $2",
    [req.auth.admin.id, eventId]
  );
  if (!role.rows[0]) {
    return res.status(403).json({ error: "No access to this event." });
  }

  await query("UPDATE sessions SET event_id = $1 WHERE id = $2", [
    eventId,
    req.auth.sessionId,
  ]);
  res.json({ ok: true });
});

router.post("/events/:id/activate", async (req, res) => {
  const eventId = Number(req.params.id);
  if (!eventId) return res.status(400).json({ error: "Invalid event." });

  const role = await query(
    "SELECT 1 FROM admin_event_roles WHERE admin_id = $1 AND event_id = $2",
    [req.auth.admin.id, eventId]
  );
  if (!role.rows[0]) {
    return res.status(403).json({ error: "No access to this event." });
  }

  await query("UPDATE event_settings SET is_active = FALSE WHERE is_active = TRUE");
  const r = await query(
    "UPDATE event_settings SET is_active = TRUE WHERE id = $1 RETURNING *",
    [eventId]
  );
  res.json(r.rows[0] || null);
});

router.get("/event-settings", async (_req, res) => {
  const row = await getEventSettings(_req.auth.eventId);
  res.json(row);
});

router.put("/event-settings", async (req, res) => {
  const current = await getEventSettings(req.auth.eventId);
  const {
    event_name,
    event_start_at,
    event_end_at,
    timezone,
    venue_address,
    venue_map_link,
    lunch_notes,
  } = req.body || {};

  if (!event_name || !event_start_at) {
    return res.status(400).json({ error: "Event name and start date are required." });
  }

  if (!current) {
    return res.status(404).json({ error: "Event not found." });
  }

  const r = await query(
    `UPDATE event_settings
     SET event_name = $1,
         event_start_at = $2,
         event_end_at = $3,
         timezone = $4,
         venue_address = $5,
         venue_map_link = $6,
         lunch_notes = $7,
         updated_at = NOW()
     WHERE id = $8
     RETURNING *`,
    [
      event_name,
      event_start_at,
      event_end_at || null,
      timezone || "Asia/Kolkata",
      venue_address || null,
      venue_map_link || null,
      lunch_notes || null,
      current.id,
    ]
  );
  return res.json(r.rows[0]);
});

router.get("/event-schedule", async (_req, res) => {
  const event = await getEventSettings(_req.auth.eventId);
  if (!event) return res.json([]);

  const r = await query(
    "SELECT * FROM event_schedule WHERE event_settings_id = $1 ORDER BY day_date, sort_order",
    [event.id]
  );
  res.json(r.rows);
});

router.put("/event-schedule", async (req, res) => {
  const event = await getEventSettings(req.auth.eventId);
  if (!event) return res.status(400).json({ error: "Event settings required." });

  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  await query("DELETE FROM event_schedule WHERE event_settings_id = $1", [event.id]);

  for (const item of items) {
    if (!item?.title || !item?.day_date) continue;
    await query(
      `INSERT INTO event_schedule
       (event_settings_id, day_date, title, start_time, end_time, location, notes, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        event.id,
        item.day_date,
        item.title,
        item.start_time || null,
        item.end_time || null,
        item.location || null,
        item.notes || null,
        Number(item.sort_order || 0),
      ]
    );
  }

  const r = await query(
    "SELECT * FROM event_schedule WHERE event_settings_id = $1 ORDER BY day_date, sort_order",
    [event.id]
  );
  res.json(r.rows);
});

router.get("/people", async (req, res) => {
  const eventId = req.auth.eventId;
  const search = String(req.query.search || "").trim().toLowerCase();
  const type = String(req.query.type || "").trim().toLowerCase();

  let where = "WHERE ep.event_id = $1";
  const params = [eventId];
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR p.phone LIKE $${params.length})`;
  }
  if (type) {
    params.push(type);
    where += ` AND ep.person_type = $${params.length}`;
  }

  const r = await query(
    `SELECT
       ep.id,
       ep.event_id,
       ep.person_type,
       ep.portal_access_enabled,
       ep.occupancy_preference,
       ep.roommate_event_person_id AS roommate_person_id,
       ep.participation_confirmed,
       ep.participation_confirmed_at,
       ep.created_at,
       ep.updated_at,
       p.id AS person_id,
       p.name,
       p.email,
       p.phone,
       p.firm,
       p.designation,
       p.membership_no,
       p.landline_number,
       p.address,
       p.institute
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY ep.created_at DESC`,
    params
  );
  res.json(r.rows);
});

router.post("/people", async (req, res) => {
  const eventId = req.auth.eventId;
  const {
    name,
    email,
    phone,
    firm,
    designation,
    membership_no,
    landline_number,
    address,
    institute,
    person_type,
    portal_access_enabled,
    occupancy_preference,
  } = req.body || {};

  if (!name) return res.status(400).json({ error: "Name is required." });
  if (portal_access_enabled && !isValidEmail(email)) {
    return res.status(400).json({ error: "Valid email required for portal access." });
  }

  let personId = null;
  if (email) {
    const existing = await query("SELECT id FROM people WHERE LOWER(email) = $1", [
      email.toLowerCase(),
    ]);
    if (existing.rows[0]) {
      personId = existing.rows[0].id;
      await query(
        `UPDATE people
         SET name = $1,
             email = $2,
             phone = $3,
             firm = $4,
             designation = $5,
             membership_no = $6,
             landline_number = $7,
             address = $8,
             institute = $9,
             updated_at = NOW()
         WHERE id = $10`,
        [
          name,
          email || null,
          phone || null,
          firm || null,
          designation || null,
          membership_no || null,
          landline_number || null,
          address || null,
          institute || null,
          personId,
        ]
      );
    }
  }

  if (!personId) {
    const inserted = await query(
      `INSERT INTO people
       (name, email, phone, firm, designation, membership_no, landline_number, address, institute)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        name,
        email || null,
        phone || null,
        firm || null,
        designation || null,
        membership_no || null,
        landline_number || null,
        address || null,
        institute || null,
      ]
    );
    personId = inserted.rows[0].id;
  }

  const eventPerson = await query(
    `INSERT INTO event_people
     (event_id, person_id, person_type, portal_access_enabled, occupancy_preference)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (event_id, person_id) DO UPDATE SET
       person_type = EXCLUDED.person_type,
       portal_access_enabled = EXCLUDED.portal_access_enabled,
       occupancy_preference = EXCLUDED.occupancy_preference,
       updated_at = NOW()
     RETURNING id`,
    [
      eventId,
      personId,
      person_type || "attendee",
      Boolean(portal_access_enabled),
      occupancy_preference || "single",
    ]
  );

  const r = await query(
    `SELECT
       ep.id,
       ep.event_id,
       ep.person_type,
       ep.portal_access_enabled,
       ep.occupancy_preference,
       ep.roommate_event_person_id AS roommate_person_id,
       ep.participation_confirmed,
       ep.participation_confirmed_at,
       ep.created_at,
       ep.updated_at,
       p.id AS person_id,
       p.name,
       p.email,
       p.phone,
       p.firm,
       p.designation,
       p.membership_no,
       p.landline_number,
       p.address,
       p.institute
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1`,
    [eventPerson.rows[0].id]
  );
  res.json(r.rows[0]);
});

router.put("/people/:id", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const {
    name,
    email,
    phone,
    firm,
    designation,
    membership_no,
    landline_number,
    address,
    institute,
    participation_confirmed,
    person_type,
    portal_access_enabled,
    occupancy_preference,
  } = req.body || {};

  if (!name) return res.status(400).json({ error: "Name is required." });
  if (portal_access_enabled && !isValidEmail(email)) {
    return res.status(400).json({ error: "Valid email required for portal access." });
  }

  const existing = await query(
    "SELECT id, person_id FROM event_people WHERE id = $1 AND event_id = $2",
    [eventPersonId, req.auth.eventId]
  );
  const eventPerson = existing.rows[0];
  if (!eventPerson) return res.status(404).json({ error: "Person not found." });

  await query(
    `UPDATE people
     SET name = $1,
         email = $2,
         phone = $3,
         firm = $4,
         designation = $5,
         membership_no = $6,
         landline_number = $7,
         address = $8,
         institute = $9,
         updated_at = NOW()
     WHERE id = $10`,
    [
      name,
      email || null,
      phone || null,
      firm || null,
      designation || null,
      membership_no || null,
      landline_number || null,
      address || null,
      institute || null,
      eventPerson.person_id,
    ]
  );

  await query(
    `UPDATE event_people
     SET person_type = $1,
         portal_access_enabled = $2,
         occupancy_preference = $3,
         participation_confirmed = $4,
         participation_confirmed_at = CASE WHEN $4 = true THEN COALESCE(participation_confirmed_at, NOW()) ELSE NULL END,
         updated_at = NOW()
     WHERE id = $5`,
    [
      person_type || "attendee",
      Boolean(portal_access_enabled),
      occupancy_preference || "single",
      Boolean(participation_confirmed),
      eventPersonId,
    ]
  );

  const r = await query(
    `SELECT
       ep.id,
       ep.event_id,
       ep.person_type,
       ep.portal_access_enabled,
       ep.occupancy_preference,
       ep.roommate_event_person_id AS roommate_person_id,
       ep.participation_confirmed,
       ep.participation_confirmed_at,
       ep.created_at,
       ep.updated_at,
       p.id AS person_id,
       p.name,
       p.email,
       p.phone,
       p.firm,
       p.designation,
       p.membership_no,
       p.landline_number,
       p.address,
       p.institute
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1`,
    [eventPersonId]
  );
  res.json(r.rows[0]);
});

router.post("/people/:id/portal-access", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const enabled = Boolean(req.body?.enabled);

  const r = await query(
    `SELECT p.email
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1 AND ep.event_id = $2`,
    [eventPersonId, req.auth.eventId]
  );
  const person = r.rows[0];
  if (!person) return res.status(404).json({ error: "Person not found." });

  if (enabled && !isValidEmail(person.email)) {
    return res.status(400).json({ error: "Valid email required for portal access." });
  }

  const upd = await query(
    `UPDATE event_people SET portal_access_enabled = $1, updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [enabled, eventPersonId]
  );

  await query(
    `INSERT INTO audit_logs (actor_admin_id, action, target_type, target_id, meta)
     VALUES ($1, 'portal_access_toggle', 'person', $2, $3)`,
    [
      req.auth.admin.id,
      eventPersonId,
      JSON.stringify({ enabled }),
    ]
  );
  res.json(upd.rows[0]);
});

router.post("/people/bulk-portal-access", async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  const enabled = Boolean(req.body?.enabled);
  if (!ids.length) return res.status(400).json({ error: "No people selected." });

  const peopleRes = await query(
    `SELECT ep.id, p.email
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = ANY($1) AND ep.event_id = $2`,
    [ids, req.auth.eventId]
  );
  const errors = [];
  let updated = 0;

  for (const person of peopleRes.rows) {
    if (enabled && !isValidEmail(person.email || "")) {
      errors.push({ id: person.id, error: "Invalid email" });
      continue;
    }
    await query(
      "UPDATE event_people SET portal_access_enabled = $1, updated_at = NOW() WHERE id = $2",
      [enabled, person.id]
    );
    updated += 1;
    await query(
      `INSERT INTO audit_logs (actor_admin_id, action, target_type, target_id, meta)
       VALUES ($1, 'portal_access_toggle', 'person', $2, $3)`,
      [req.auth.admin.id, person.id, JSON.stringify({ enabled })]
    );
  }

  res.json({ ok: true, updated, errors });
});

router.post("/people/:id/roommate", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const roommateId = req.body?.roommate_person_id
    ? Number(req.body.roommate_person_id)
    : null;

  if (!eventPersonId) return res.status(400).json({ error: "Invalid person." });

  if (!roommateId) {
    await query("UPDATE event_people SET roommate_event_person_id = NULL WHERE id = $1", [
      eventPersonId,
    ]);
    await query(
      "UPDATE event_people SET roommate_event_person_id = NULL WHERE roommate_event_person_id = $1",
      [eventPersonId]
    );
    return res.json({ ok: true });
  }

  if (roommateId === eventPersonId) {
    return res.status(400).json({ error: "Roommate cannot be the same person." });
  }

  const existing = await query(
    "SELECT id, roommate_event_person_id FROM event_people WHERE id IN ($1, $2) AND event_id = $3",
    [eventPersonId, roommateId, req.auth.eventId]
  );
  if (existing.rows.length < 2) {
    return res.status(404).json({ error: "Roommate not found." });
  }

  const roommateRow = existing.rows.find((r) => r.id === roommateId);
  if (
    roommateRow.roommate_event_person_id &&
    roommateRow.roommate_event_person_id !== eventPersonId
  ) {
    return res
      .status(400)
      .json({ error: "Roommate already assigned to someone else." });
  }

  await query(
    "UPDATE event_people SET roommate_event_person_id = $1, occupancy_preference = 'double' WHERE id = $2",
    [roommateId, eventPersonId]
  );
  await query(
    "UPDATE event_people SET roommate_event_person_id = $1, occupancy_preference = 'double' WHERE id = $2",
    [eventPersonId, roommateId]
  );

  res.json({ ok: true });
});

router.post("/people/import", importUpload.single("file"), async (req, res) => {
  try {
    const eventId = req.auth.eventId;
    if (!req.file) return res.status(400).json({ error: "File is required." });

    const buffer = await fs.readFile(req.file.path);
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });

    let created = 0;
    let updated = 0;
    const errors = [];

    for (const [index, row] of rows.entries()) {
      const name = String(row.name || row.Name || "").trim();
      const email = String(row.email || row.Email || "").trim().toLowerCase();
      const phone = String(
        row.phone ||
          row.Phone ||
          row.Mobile ||
          row["Mobile No."] ||
          row["Mobile No"] ||
          ""
      ).trim();
      const firm = String(row.firm || row.Firm || "").trim();
      const designation = String(
        row.designation || row.Designation || row.Position || row["Position / Designation"] || ""
      ).trim();
      const membershipNo = String(
        row.membership_no || row["Membership No."] || row["Membership No"] || ""
      ).trim();
      const landline = String(
        row.landline_number || row["Landline Number"] || row.Landline || ""
      ).trim();
      const address = String(row.address || row.Address || "").trim();
      const institute = String(row.institute || row.Institute || "").trim();
      const personType = String(
        row.person_type || row.PersonType || row["Person Type"] || "attendee"
      )
        .trim()
        .toLowerCase();
      const portalAccess = String(
        row.portal_access_enabled || row.PortalAccess || row["Portal Access"] || ""
      )
        .trim()
        .toLowerCase();
      const occupancy = String(
        row.occupancy_preference || row.Occupancy || row["Occupancy Preference"] || ""
      )
        .trim()
        .toLowerCase();

      if (!name) {
        errors.push({ row: index + 2, error: "Name missing" });
        continue;
      }

      if (portalAccess === "true" && email && !isValidEmail(email)) {
        errors.push({ row: index + 2, error: "Invalid email" });
        continue;
      }

      if (email) {
        const existing = await query(
          "SELECT id FROM people WHERE LOWER(email) = $1",
          [email]
        );
        if (existing.rows[0]) {
          await query(
            `UPDATE people
             SET name = $1,
                 phone = $2,
                 firm = $3,
                 designation = $4,
                 membership_no = $5,
                 landline_number = $6,
                 address = $7,
                 institute = $8,
                 updated_at = NOW()
             WHERE id = $9`,
            [
              name,
              phone || null,
              firm || null,
              designation || null,
              membershipNo || null,
              landline || null,
              address || null,
              institute || null,
              existing.rows[0].id,
            ]
          );

          const existingEvent = await query(
            "SELECT id FROM event_people WHERE event_id = $1 AND person_id = $2",
            [eventId, existing.rows[0].id]
          );
          if (existingEvent.rows[0]) {
            await query(
              `UPDATE event_people
               SET person_type = $1,
                   portal_access_enabled = $2,
                   occupancy_preference = $3,
                   updated_at = NOW()
               WHERE id = $4`,
              [
                personType || "attendee",
                portalAccess === "true",
                occupancy || "single",
                existingEvent.rows[0].id,
              ]
            );
            updated += 1;
            continue;
          }

          await query(
            `INSERT INTO event_people
             (event_id, person_id, person_type, portal_access_enabled, occupancy_preference)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              eventId,
              existing.rows[0].id,
              personType || "attendee",
              portalAccess === "true",
              occupancy || "single",
            ]
          );
          created += 1;
          continue;
        }
      }

      const inserted = await query(
        `INSERT INTO people
         (name, email, phone, firm, designation, membership_no, landline_number, address, institute)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          name,
          email || null,
          phone || null,
          firm || null,
          designation || null,
          membershipNo || null,
          landline || null,
          address || null,
          institute || null,
        ]
      );

      await query(
        `INSERT INTO event_people
         (event_id, person_id, person_type, portal_access_enabled, occupancy_preference)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          eventId,
          inserted.rows[0].id,
          personType || "attendee",
          portalAccess === "true",
          occupancy || "single",
        ]
      );
      created += 1;
    }

    res.json({ ok: true, created, updated, errors });
  } catch (err) {
    console.error("Import failed:", err);
    res.status(500).json({ error: "Failed to import file." });
  }
});

router.get("/people/template", async (_req, res) => {
  const headers = [
    "name",
    "email",
    "phone",
    "firm",
    "designation",
    "membership_no",
    "landline_number",
    "address",
    "institute",
    "person_type",
    "portal_access_enabled",
    "occupancy_preference",
  ];
  const csv = `${headers.join(",")}\n`;
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"people-template.csv\"");
  res.send(csv);
});

function slugifyFieldKey(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

router.get("/custom-fields", async (_req, res) => {
  const r = await query(
    "SELECT * FROM custom_fields WHERE event_id = $1 ORDER BY created_at ASC",
    [_req.auth.eventId]
  );
  res.json(r.rows);
});

router.post("/custom-fields", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Field name required." });

  let key = String(req.body?.field_key || "").trim();
  if (!key) {
    key = slugifyFieldKey(name);
  }
  if (!key) return res.status(400).json({ error: "Invalid field key." });

  let candidate = key;
  let suffix = 1;
  while (true) {
    const existing = await query(
      "SELECT id FROM custom_fields WHERE event_id = $1 AND field_key = $2",
      [req.auth.eventId, candidate]
    );
    if (!existing.rows.length) break;
    suffix += 1;
    candidate = `${key}_${suffix}`;
  }

  const r = await query(
    `INSERT INTO custom_fields (event_id, name, field_key, field_type, required)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [req.auth.eventId, name, candidate, "text", false]
  );
  res.json(r.rows[0]);
});

router.put("/custom-fields/:id", async (req, res) => {
  const fieldId = Number(req.params.id);
  const name = String(req.body?.name || "").trim();
  if (!fieldId) return res.status(400).json({ error: "Invalid field." });
  if (!name) return res.status(400).json({ error: "Field name required." });

  const r = await query(
    "UPDATE custom_fields SET name = $1 WHERE id = $2 AND event_id = $3 RETURNING *",
    [name, fieldId, req.auth.eventId]
  );
  if (!r.rows[0]) return res.status(404).json({ error: "Field not found." });
  res.json(r.rows[0]);
});

router.delete("/custom-fields/:id", async (req, res) => {
  const fieldId = Number(req.params.id);
  if (!fieldId) return res.status(400).json({ error: "Invalid field." });

  const r = await query(
    "DELETE FROM custom_fields WHERE id = $1 AND event_id = $2 RETURNING id",
    [fieldId, req.auth.eventId]
  );
  if (!r.rows[0]) return res.status(404).json({ error: "Field not found." });
  res.json({ ok: true });
});

router.get("/people/:id/custom-fields", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const r = await query(
    `SELECT cf.id, cf.name, cf.field_key, cf.field_type, cf.required,
            v.value_text
     FROM custom_fields cf
     LEFT JOIN custom_field_values v
       ON v.custom_field_id = cf.id AND v.event_person_id = $1
     WHERE cf.event_id = $2
     ORDER BY cf.created_at ASC`,
    [eventPersonId, req.auth.eventId]
  );
  res.json(r.rows);
});

router.put("/people/:id/custom-fields", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const values = Array.isArray(req.body?.values) ? req.body.values : [];

  const personRes = await query(
    "SELECT person_id FROM event_people WHERE id = $1 AND event_id = $2",
    [eventPersonId, req.auth.eventId]
  );
  const personId = personRes.rows[0]?.person_id;
  if (!personId) return res.status(404).json({ error: "Person not found." });

  for (const item of values) {
    const fieldId = Number(item?.field_id);
    if (!fieldId) continue;
    const valueText =
      item?.value_text === undefined || item?.value_text === null
        ? null
        : String(item.value_text);

    await query(
      `INSERT INTO custom_field_values (person_id, event_person_id, custom_field_id, value_text)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_person_id, custom_field_id)
       DO UPDATE SET value_text = EXCLUDED.value_text, updated_at = NOW()`,
      [personId, eventPersonId, fieldId, valueText]
    );
  }

  res.json({ ok: true });
});

router.put("/people/:id/logistics", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const { transport_status, transport_mode, stay_status, cab_status } = req.body || {};

  const allowedStatus = new Set(["assigned", "not_assigned"]);
  const allowedModes = new Set(["flight", "train", "bus", "cab"]);

  if (transport_status && !allowedStatus.has(transport_status)) {
    return res.status(400).json({ error: "Invalid transport status." });
  }
  if (stay_status && !allowedStatus.has(stay_status)) {
    return res.status(400).json({ error: "Invalid stay status." });
  }
  if (cab_status && !allowedStatus.has(cab_status)) {
    return res.status(400).json({ error: "Invalid cab status." });
  }
  if (transport_mode && !allowedModes.has(transport_mode)) {
    return res.status(400).json({ error: "Invalid transport mode." });
  }

  const ep = await query(
    "SELECT id FROM event_people WHERE id = $1 AND event_id = $2",
    [eventPersonId, req.auth.eventId]
  );
  if (!ep.rows[0]) return res.status(404).json({ error: "Person not found." });

  const r = await query(
    `UPDATE event_people
     SET transport_status = COALESCE($1, transport_status),
         transport_mode = COALESCE($2, transport_mode),
         stay_status = COALESCE($3, stay_status),
         cab_status = COALESCE($4, cab_status),
         updated_at = NOW()
     WHERE id = $5
     RETURNING transport_status, transport_mode, stay_status, cab_status`,
    [
      transport_status || null,
      transport_mode || null,
      stay_status || null,
      cab_status || null,
      eventPersonId,
    ]
  );
  res.json(r.rows[0]);
});

router.get("/people/:id/logistics", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const epRes = await query(
    `SELECT transport_status, transport_mode, stay_status, cab_status
     FROM event_people
     WHERE id = $1 AND event_id = $2`,
    [eventPersonId, req.auth.eventId]
  );
  if (!epRes.rows[0]) return res.status(404).json({ error: "Person not found." });

  const transport = await query(
    "SELECT * FROM transport_legs WHERE event_person_id = $1 ORDER BY depart_at NULLS LAST, id ASC",
    [eventPersonId]
  );
  const rooms = await query(
    "SELECT * FROM stay_rooms WHERE event_person_id = $1 ORDER BY check_in NULLS LAST, id ASC",
    [eventPersonId]
  );
  const cabs = await query(
    "SELECT * FROM cab_bookings WHERE event_person_id = $1 ORDER BY pickup_at NULLS LAST, id ASC",
    [eventPersonId]
  );

  res.json({
    statuses: epRes.rows[0],
    transport_legs: transport.rows,
    stay_rooms: rooms.rows,
    cab_bookings: cabs.rows,
  });
});

router.post(
  "/people/:id/transport-legs",
  transportUpload.single("file"),
  async (req, res) => {
    const eventPersonId = Number(req.params.id);
    const {
      mode,
      carrier,
      service_number,
      booking_ref,
      pnr,
      from_location,
      to_location,
      depart_at,
      arrive_at,
    } = req.body || {};

    if (!mode || !["flight", "train", "bus", "cab"].includes(mode)) {
      return res.status(400).json({ error: "Valid transport mode required." });
    }
    if (!req.file && (!from_location || !to_location || !depart_at)) {
      return res.status(400).json({
        error: "Provide ticket details (from, to, depart time) or upload a ticket.",
      });
    }

    const epRes = await query(
      "SELECT id FROM event_people WHERE id = $1 AND event_id = $2",
      [eventPersonId, req.auth.eventId]
    );
    if (!epRes.rows[0]) return res.status(404).json({ error: "Person not found." });

    const r = await query(
      `INSERT INTO transport_legs
       (event_person_id, mode, carrier, service_number, booking_ref, pnr, from_location, to_location,
        depart_at, arrive_at, ticket_file_path, ticket_file_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        eventPersonId,
        mode,
        carrier || null,
        service_number || null,
        booking_ref || null,
        pnr || null,
        from_location || null,
        to_location || null,
        depart_at || null,
        arrive_at || null,
        req.file ? path.join("transport", req.file.filename) : null,
        req.file?.originalname || null,
      ]
    );

    await query(
      `UPDATE event_people
       SET transport_status = 'assigned',
           transport_mode = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [mode, eventPersonId]
    );

    res.json(r.rows[0]);
  }
);

router.put(
  "/transport-legs/:id",
  transportUpload.single("file"),
  async (req, res) => {
    const legId = Number(req.params.id);
    const {
      mode,
      carrier,
      service_number,
      booking_ref,
      pnr,
      from_location,
      to_location,
      depart_at,
      arrive_at,
      clear_file,
    } = req.body || {};

    if (!legId) return res.status(400).json({ error: "Invalid leg." });
    if (mode && !["flight", "train", "bus", "cab"].includes(mode)) {
      return res.status(400).json({ error: "Invalid transport mode." });
    }

    const existing = await query(
      `SELECT tl.*, ep.event_id
       FROM transport_legs tl
       JOIN event_people ep ON ep.id = tl.event_person_id
       WHERE tl.id = $1 AND ep.event_id = $2`,
      [legId, req.auth.eventId]
    );
    const leg = existing.rows[0];
    if (!leg) return res.status(404).json({ error: "Transport leg not found." });

    const filePath =
      (req.file ? path.join("transport", req.file.filename) : null) ||
      (clear_file ? null : leg.ticket_file_path);
    const fileName = req.file?.originalname || (clear_file ? null : leg.ticket_file_name);

    const r = await query(
      `UPDATE transport_legs
       SET mode = COALESCE($1, mode),
           carrier = $2,
           service_number = $3,
           booking_ref = $4,
           pnr = $5,
           from_location = $6,
           to_location = $7,
           depart_at = $8,
           arrive_at = $9,
           ticket_file_path = $10,
           ticket_file_name = $11,
           updated_at = NOW()
       WHERE id = $12
       RETURNING *`,
      [
        mode || null,
        carrier || null,
        service_number || null,
        booking_ref || null,
        pnr || null,
        from_location || null,
        to_location || null,
        depart_at || null,
        arrive_at || null,
        filePath,
        fileName,
        legId,
      ]
    );
    res.json(r.rows[0]);
  }
);

router.delete("/transport-legs/:id", async (req, res) => {
  const legId = Number(req.params.id);
  if (!legId) return res.status(400).json({ error: "Invalid leg." });
  const r = await query(
    `DELETE FROM transport_legs
     USING event_people ep
     WHERE transport_legs.id = $1
       AND transport_legs.event_person_id = ep.id
       AND ep.event_id = $2
     RETURNING transport_legs.id`,
    [legId, req.auth.eventId]
  );
  if (!r.rows[0]) return res.status(404).json({ error: "Transport leg not found." });
  res.json({ ok: true });
});

router.get("/transport-legs/:id/ticket", async (req, res) => {
  const legId = Number(req.params.id);
  const r = await query(
    `SELECT tl.ticket_file_path, tl.ticket_file_name
     FROM transport_legs tl
     JOIN event_people ep ON ep.id = tl.event_person_id
     WHERE tl.id = $1 AND ep.event_id = $2`,
    [legId, req.auth.eventId]
  );
  const leg = r.rows[0];
  if (!leg?.ticket_file_path) return res.status(404).end();
  const absPath = await resolveExistingUploadPath(leg.ticket_file_path);
  res.download(absPath, leg.ticket_file_name || "ticket");
});

router.post(
  "/people/:id/stay-rooms",
  stayUpload.single("file"),
  async (req, res) => {
    const eventPersonId = Number(req.params.id);
    const {
      hotel_name,
      room_number,
      room_type,
      occupancy,
      check_in,
      check_out,
      booking_ref,
    } = req.body || {};

    if (!req.file && (!hotel_name || !check_in || !check_out)) {
      return res.status(400).json({
        error: "Provide stay details (hotel, check-in/out) or upload confirmation.",
      });
    }

    const epRes = await query(
      "SELECT id FROM event_people WHERE id = $1 AND event_id = $2",
      [eventPersonId, req.auth.eventId]
    );
    if (!epRes.rows[0]) return res.status(404).json({ error: "Person not found." });

    const r = await query(
      `INSERT INTO stay_rooms
       (event_person_id, hotel_name, room_number, room_type, occupancy, check_in, check_out,
        booking_ref, confirmation_file_path, confirmation_file_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [
        eventPersonId,
        hotel_name || null,
        room_number || null,
        room_type || null,
        occupancy || null,
        check_in || null,
        check_out || null,
        booking_ref || null,
        req.file ? path.join("stay", req.file.filename) : null,
        req.file?.originalname || null,
      ]
    );

    await query(
      `UPDATE event_people
       SET stay_status = 'assigned',
           updated_at = NOW()
       WHERE id = $1`,
      [eventPersonId]
    );

    res.json(r.rows[0]);
  }
);

router.put("/stay-rooms/:id", stayUpload.single("file"), async (req, res) => {
  const roomId = Number(req.params.id);
  const {
    hotel_name,
    room_number,
    room_type,
    occupancy,
    check_in,
    check_out,
    booking_ref,
    clear_file,
  } = req.body || {};

  if (!roomId) return res.status(400).json({ error: "Invalid room." });

  const existing = await query(
    `SELECT sr.*, ep.event_id
     FROM stay_rooms sr
     JOIN event_people ep ON ep.id = sr.event_person_id
     WHERE sr.id = $1 AND ep.event_id = $2`,
    [roomId, req.auth.eventId]
  );
  const room = existing.rows[0];
  if (!room) return res.status(404).json({ error: "Room not found." });

  const filePath =
    (req.file ? path.join("stay", req.file.filename) : null) ||
    (clear_file ? null : room.confirmation_file_path);
  const fileName = req.file?.originalname || (clear_file ? null : room.confirmation_file_name);

  const r = await query(
    `UPDATE stay_rooms
     SET hotel_name = $1,
         room_number = $2,
         room_type = $3,
         occupancy = $4,
         check_in = $5,
         check_out = $6,
         booking_ref = $7,
         confirmation_file_path = $8,
         confirmation_file_name = $9,
         updated_at = NOW()
     WHERE id = $10
     RETURNING *`,
    [
      hotel_name || null,
      room_number || null,
      room_type || null,
      occupancy || null,
      check_in || null,
      check_out || null,
      booking_ref || null,
      filePath,
      fileName,
      roomId,
    ]
  );
  res.json(r.rows[0]);
});

router.delete("/stay-rooms/:id", async (req, res) => {
  const roomId = Number(req.params.id);
  if (!roomId) return res.status(400).json({ error: "Invalid room." });
  const r = await query(
    `DELETE FROM stay_rooms
     USING event_people ep
     WHERE stay_rooms.id = $1
       AND stay_rooms.event_person_id = ep.id
       AND ep.event_id = $2
     RETURNING stay_rooms.id`,
    [roomId, req.auth.eventId]
  );
  if (!r.rows[0]) return res.status(404).json({ error: "Room not found." });
  res.json({ ok: true });
});

router.get("/stay-rooms/:id/confirmation", async (req, res) => {
  const roomId = Number(req.params.id);
  const r = await query(
    `SELECT sr.confirmation_file_path, sr.confirmation_file_name
     FROM stay_rooms sr
     JOIN event_people ep ON ep.id = sr.event_person_id
     WHERE sr.id = $1 AND ep.event_id = $2`,
    [roomId, req.auth.eventId]
  );
  const room = r.rows[0];
  if (!room?.confirmation_file_path) return res.status(404).end();
  const absPath = await resolveExistingUploadPath(room.confirmation_file_path);
  res.download(
    absPath,
    room.confirmation_file_name || "confirmation"
  );
});

router.post("/people/:id/cabs", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const {
    driver_name,
    vehicle_number,
    vehicle_color,
    pickup_at,
    pickup_location,
    drop_location,
    notes,
  } = req.body || {};

  if (!driver_name || !pickup_at || !pickup_location) {
    return res.status(400).json({
      error: "Driver name, pickup time, and pickup location are required.",
    });
  }

  const epRes = await query(
    "SELECT id FROM event_people WHERE id = $1 AND event_id = $2",
    [eventPersonId, req.auth.eventId]
  );
  if (!epRes.rows[0]) return res.status(404).json({ error: "Person not found." });

  const r = await query(
    `INSERT INTO cab_bookings
     (event_person_id, driver_name, vehicle_number, vehicle_color, pickup_at, pickup_location, drop_location, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      eventPersonId,
      driver_name || null,
      vehicle_number || null,
      vehicle_color || null,
      pickup_at || null,
      pickup_location || null,
      drop_location || null,
      notes || null,
    ]
  );

  await query(
    `UPDATE event_people
     SET cab_status = 'assigned',
         updated_at = NOW()
     WHERE id = $1`,
    [eventPersonId]
  );

  res.json(r.rows[0]);
});

router.put("/cabs/:id", async (req, res) => {
  const cabId = Number(req.params.id);
  const {
    driver_name,
    vehicle_number,
    vehicle_color,
    pickup_at,
    pickup_location,
    drop_location,
    notes,
  } = req.body || {};

  if (!cabId) return res.status(400).json({ error: "Invalid cab booking." });

  const existing = await query(
    `SELECT cb.*
     FROM cab_bookings cb
     JOIN event_people ep ON ep.id = cb.event_person_id
     WHERE cb.id = $1 AND ep.event_id = $2`,
    [cabId, req.auth.eventId]
  );
  if (!existing.rows[0]) return res.status(404).json({ error: "Cab booking not found." });

  const r = await query(
    `UPDATE cab_bookings
     SET driver_name = $1,
         vehicle_number = $2,
         vehicle_color = $3,
         pickup_at = $4,
         pickup_location = $5,
         drop_location = $6,
         notes = $7,
         updated_at = NOW()
     WHERE id = $8
     RETURNING *`,
    [
      driver_name || null,
      vehicle_number || null,
      vehicle_color || null,
      pickup_at || null,
      pickup_location || null,
      drop_location || null,
      notes || null,
      cabId,
    ]
  );
  res.json(r.rows[0]);
});

router.delete("/cabs/:id", async (req, res) => {
  const cabId = Number(req.params.id);
  if (!cabId) return res.status(400).json({ error: "Invalid cab booking." });
  const r = await query(
    `DELETE FROM cab_bookings
     USING event_people ep
     WHERE cab_bookings.id = $1
       AND cab_bookings.event_person_id = ep.id
       AND ep.event_id = $2
     RETURNING cab_bookings.id`,
    [cabId, req.auth.eventId]
  );
  if (!r.rows[0]) return res.status(404).json({ error: "Cab booking not found." });
  res.json({ ok: true });
});

router.post("/people/:id/documents", docUpload.single("file"), async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const docType = String(req.body?.doc_type || "").trim();
  if (!req.file) return res.status(400).json({ error: "File is required." });
  if (!docType) return res.status(400).json({ error: "Document type required." });

  const personRes = await query(
    "SELECT person_id FROM event_people WHERE id = $1 AND event_id = $2",
    [eventPersonId, req.auth.eventId]
  );
  const personId = personRes.rows[0]?.person_id;
  if (!personId) return res.status(404).json({ error: "Person not found." });

  const r = await query(
    `INSERT INTO documents
     (person_id, event_person_id, doc_type, file_path, file_name, mime_type, file_size, uploaded_by_admin_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      personId,
      eventPersonId,
      docType,
      path.join("docs", req.file.filename),
      req.file.originalname,
      req.file.mimetype,
      req.file.size,
      req.auth.admin.id,
    ]
  );
  res.json(r.rows[0]);
});

router.get("/documents/:id/download", async (req, res) => {
  const docId = Number(req.params.id);
  const r = await query(
    `SELECT d.*
     FROM documents d
     JOIN event_people ep ON ep.id = d.event_person_id
     WHERE d.id = $1 AND ep.event_id = $2`,
    [docId, req.auth.eventId]
  );
  const doc = r.rows[0];
  if (!doc) return res.status(404).json({ error: "Document not found." });

  await query(
    `INSERT INTO audit_logs (actor_admin_id, action, target_type, target_id, meta)
     VALUES ($1, 'document_download', 'document', $2, $3)`,
    [req.auth.admin.id, doc.id, JSON.stringify({ file_name: doc.file_name })]
  );

  const absPath = await resolveExistingUploadPath(doc.file_path);
  res.download(absPath, doc.file_name);
});

router.get("/documents/:id/view", async (req, res) => {
  const docId = Number(req.params.id);
  const r = await query(
    `SELECT d.*
     FROM documents d
     JOIN event_people ep ON ep.id = d.event_person_id
     WHERE d.id = $1 AND ep.event_id = $2`,
    [docId, req.auth.eventId]
  );
  const doc = r.rows[0];
  if (!doc) return res.status(404).end();

  const mimeType = doc.mime_type || "application/octet-stream";
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${doc.file_name}"`);
  const absPath = await resolveExistingUploadPath(doc.file_path);
  res.sendFile(absPath);
});

router.post("/documents/:id/scan", async (req, res) => {
  const docId = Number(req.params.id);
  const r = await query(
    `SELECT d.*
     FROM documents d
     JOIN event_people ep ON ep.id = d.event_person_id
     WHERE d.id = $1 AND ep.event_id = $2`,
    [docId, req.auth.eventId]
  );
  const doc = r.rows[0];
  if (!doc) return res.status(404).json({ error: "Document not found." });

  try {
    const absPath = await resolveExistingUploadPath(doc.file_path);
    const text = await ocrExtractText({ absPath, mimeType: doc.mime_type });
    const fields = extractFieldsFromText({ text, kind: doc.doc_type });
    res.json({
      document: { id: doc.id, doc_type: doc.doc_type, file_name: doc.file_name },
      text,
      fields,
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || "Scan failed." });
  }
});

router.post("/transport-legs/:id/scan-ticket", async (req, res) => {
  const legId = Number(req.params.id);
  const r = await query(
    `SELECT tl.id, tl.mode, tl.ticket_file_path, tl.ticket_file_name
     FROM transport_legs tl
     JOIN event_people ep ON ep.id = tl.event_person_id
     WHERE tl.id = $1 AND ep.event_id = $2`,
    [legId, req.auth.eventId]
  );
  const leg = r.rows[0];
  if (!leg?.ticket_file_path) return res.status(404).json({ error: "Ticket not found." });

  try {
    const absPath = await resolveExistingUploadPath(leg.ticket_file_path);
    const text = await ocrExtractText({ absPath, mimeType: null });
    const kind = leg.mode === "train" ? "train_ticket" : "flight_ticket";
    const fields = extractFieldsFromText({ text, kind });
    res.json({
      transport_leg: { id: leg.id, mode: leg.mode, file_name: leg.ticket_file_name },
      text,
      fields,
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || "Scan failed." });
  }
});

router.post("/stay-rooms/:id/scan-confirmation", async (req, res) => {
  const roomId = Number(req.params.id);
  const r = await query(
    `SELECT sr.id, sr.confirmation_file_path, sr.confirmation_file_name
     FROM stay_rooms sr
     JOIN event_people ep ON ep.id = sr.event_person_id
     WHERE sr.id = $1 AND ep.event_id = $2`,
    [roomId, req.auth.eventId]
  );
  const room = r.rows[0];
  if (!room?.confirmation_file_path) {
    return res.status(404).json({ error: "Confirmation not found." });
  }

  try {
    const absPath = await resolveExistingUploadPath(room.confirmation_file_path);
    const text = await ocrExtractText({ absPath, mimeType: null });
    const fields = extractFieldsFromText({ text, kind: "stay_confirmation" });
    res.json({
      stay_room: { id: room.id, file_name: room.confirmation_file_name },
      text,
      fields,
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || "Scan failed." });
  }
});

router.get("/people/:id/documents", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const r = await query(
    `SELECT d.*
     FROM documents d
     WHERE d.event_person_id = $1
     ORDER BY d.created_at DESC`,
    [eventPersonId]
  );
  res.json(r.rows);
});

router.get("/people/:id/aadhaar", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const r = await query(
    `SELECT d.*
     FROM documents d
     JOIN event_people ep ON ep.id = d.event_person_id
     WHERE d.event_person_id = $1 AND ep.event_id = $2 AND LOWER(d.doc_type) = 'aadhaar'
     ORDER BY d.created_at DESC
     LIMIT 1`,
    [eventPersonId, req.auth.eventId]
  );
  const doc = r.rows[0];
  if (!doc) return res.status(404).end();

  const mimeType = doc.mime_type || "application/octet-stream";
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${doc.file_name}"`);
  const absPath = await resolveExistingUploadPath(doc.file_path);
  res.sendFile(absPath);
});

router.get("/people/:id/badge", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const personRes = await query(
    `SELECT ep.person_type, p.*
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1 AND ep.event_id = $2`,
    [eventPersonId, req.auth.eventId]
  );
  const person = personRes.rows[0];
  if (!person) return res.status(404).json({ error: "Person not found." });

  const badge = await getOrCreateBadge(eventPersonId, person.id);
  res.json({ person, badge });
});

router.get("/people/:id/badge/download", async (req, res) => {
  const eventPersonId = Number(req.params.id);
  const personRes = await query(
    `SELECT ep.person_type, p.*
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1 AND ep.event_id = $2`,
    [eventPersonId, req.auth.eventId]
  );
  const person = personRes.rows[0];
  if (!person) return res.status(404).json({ error: "Person not found." });

  const badge = await getOrCreateBadge(eventPersonId, person.id);
  const event = await getEventSettings(req.auth.eventId);
  const brandingRes = await query(
    "SELECT * FROM branding_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [req.auth.eventId]
  );
  const branding = brandingRes.rows[0] || null;

  const pdfBuffer = await generateBadgePdf({ person, event, branding, badge });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="badge-${eventPersonId}.pdf"`
  );
  res.send(pdfBuffer);
});

router.post("/checkins/scan", async (req, res) => {
  const qrToken = String(req.body?.qr_token || "").trim();
  const dayDate = String(req.body?.day_date || "").trim();
  if (!qrToken || !dayDate) {
    return res.status(400).json({ error: "qr_token and day_date are required." });
  }

  const badgeRes = await query(
    `SELECT b.*, ep.id AS event_person_id, ep.person_type, p.name, p.firm
     FROM badges b
     JOIN event_people ep ON ep.id = b.event_person_id
     JOIN people p ON p.id = b.person_id
     WHERE b.qr_token = $1 AND ep.event_id = $2`,
    [qrToken, req.auth.eventId]
  );
  const badge = badgeRes.rows[0];
  if (!badge) {
    return res.status(404).json({ error: "Invalid QR token." });
  }

  const existing = await query(
    "SELECT * FROM checkins WHERE event_person_id = $1 AND day_date = $2",
    [badge.event_person_id, dayDate]
  );
  if (existing.rows[0]) {
    return res.json({ status: "already", checkin: existing.rows[0], person: badge });
  }

  const inserted = await query(
    `INSERT INTO checkins (person_id, event_person_id, day_date, checked_in_by_admin_id)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [badge.person_id, badge.event_person_id, dayDate, req.auth.admin.id]
  );

  res.json({ status: "checked_in", checkin: inserted.rows[0], person: badge });
});

router.get("/settings/theme", async (_req, res) => {
  const r = await query(
    "SELECT * FROM theme_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [_req.auth.eventId]
  );
  res.json(r.rows[0] || null);
});

router.put("/settings/theme", async (req, res) => {
  const preset = String(req.body?.preset || "").trim() || "neon-night";
  const r = await query(
    `INSERT INTO theme_settings (event_id, preset) VALUES ($1, $2)
     RETURNING *`,
    [req.auth.eventId, preset]
  );
  res.json(r.rows[0]);
});

router.get("/settings/branding", async (_req, res) => {
  const r = await query(
    "SELECT * FROM branding_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [_req.auth.eventId]
  );
  res.json(r.rows[0] || null);
});

router.put(
  "/settings/branding",
  brandingUpload.fields([
    { name: "logo", maxCount: 1 },
    { name: "favicon", maxCount: 1 },
  ]),
  async (req, res) => {
    const logo = req.files?.logo?.[0];
    const favicon = req.files?.favicon?.[0];

    const r = await query(
      `INSERT INTO branding_settings (event_id, logo_path, favicon_path)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [
        req.auth.eventId,
        logo ? path.join("branding", logo.filename) : null,
        favicon ? path.join("branding", favicon.filename) : null,
      ]
    );
    res.json(r.rows[0]);
  }
);

router.get("/settings/smtp", async (_req, res) => {
  const r = await query(
    "SELECT * FROM smtp_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [_req.auth.eventId]
  );
  res.json(r.rows[0] || null);
});

router.put("/settings/smtp", async (req, res) => {
  const { host, port, username, password, secure, from_email } = req.body || {};
  const r = await query(
    `INSERT INTO smtp_settings (event_id, host, port, username, password, secure, from_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      req.auth.eventId,
      host || null,
      port || null,
      username || null,
      password || null,
      Boolean(secure),
      from_email || null,
    ]
  );
  res.json(r.rows[0]);
});

router.post("/settings/smtp/test", async (req, res) => {
  const toEmail = String(req.body?.to_email || "").trim();
  if (!toEmail) return res.status(400).json({ error: "Recipient email required." });

  const settingsRes = await query(
    "SELECT * FROM smtp_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [req.auth.eventId]
  );
  const smtp = settingsRes.rows[0];
  if (!smtp?.host || !smtp?.port) {
    return res.status(400).json({ error: "SMTP not configured." });
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: Number(smtp.port),
    secure: Boolean(smtp.secure),
    auth: smtp.username ? { user: smtp.username, pass: smtp.password } : undefined,
  });

  await transporter.sendMail({
    from: smtp.from_email || "info@event.skillyak.com",
    to: toEmail,
    subject: "Event Portal SMTP Test",
    text: "This is a test email from the Event Portal SMTP settings.",
  });

  res.json({ ok: true });
});

router.get("/settings/admin-credentials", async (req, res) => {
  const r = await query("SELECT email, username FROM admins WHERE id = $1", [
    req.auth.admin.id,
  ]);
  res.json(r.rows[0] || null);
});

router.put("/settings/admin-credentials", async (req, res) => {
  const username = String(req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (username) {
    const existing = await query(
      "SELECT id FROM admins WHERE LOWER(username) = $1 AND id <> $2",
      [username, req.auth.admin.id]
    );
    if (existing.rows.length) {
      return res.status(400).json({ error: "Username already in use." });
    }
  }

  if (password && password.length < 6) {
    return res
      .status(400)
      .json({ error: "Password must be at least 6 characters." });
  }

  if (username) {
    await query("UPDATE admins SET username = $1 WHERE id = $2", [
      username,
      req.auth.admin.id,
    ]);
  }

  if (password) {
    const hash = await bcrypt.hash(password, 10);
    await query("UPDATE admins SET password_hash = $1 WHERE id = $2", [
      hash,
      req.auth.admin.id,
    ]);
  }

  res.json({ ok: true });
});

router.post("/emails/send", async (req, res) => {
  const subject = String(req.body?.subject || "").trim();
  const body = String(req.body?.body || "").trim();
  const ids = Array.isArray(req.body?.recipient_ids)
    ? req.body.recipient_ids.map(Number)
    : [];

  if (!subject || !body) {
    return res.status(400).json({ error: "Subject and body are required." });
  }
  if (!ids.length) {
    return res.status(400).json({ error: "Select at least one recipient." });
  }
  if (ids.length > 30) {
    return res.status(400).json({
      error: "You can send to a maximum of 30 attendees at a time. Please reduce selection.",
    });
  }

  const smtp = await getSmtpSettings(req.auth.eventId);
  if (!smtp?.host || !smtp?.port) {
    return res.status(400).json({ error: "SMTP not configured." });
  }

  const recipientsRes = await query(
    `SELECT ep.id AS event_person_id, p.name, p.email
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = ANY($1) AND ep.event_id = $2`,
    [ids, req.auth.eventId]
  );
  const recipients = recipientsRes.rows;

  const missingIds = ids.filter(
    (id) => !recipients.find((r) => r.event_person_id === id)
  );

  const message = await query(
    `INSERT INTO email_messages (event_id, admin_id, subject, body, body_hash)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      req.auth.eventId,
      req.auth.admin.id,
      subject,
      body,
      hashBody(body),
    ]
  );
  const messageId = message.rows[0].id;

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: Number(smtp.port),
    secure: Boolean(smtp.secure),
    auth: smtp.username ? { user: smtp.username, pass: smtp.password } : undefined,
  });

  const results = [];

  for (const missingId of missingIds) {
    results.push({
      event_person_id: missingId,
      email: null,
      status: "failed",
      error: "Recipient not found.",
    });
  }

  for (const recipient of recipients) {
    if (!isValidEmail(recipient.email)) {
      results.push({
        event_person_id: recipient.event_person_id,
        email: recipient.email,
        status: "failed",
        error: "Invalid email.",
      });
      continue;
    }

    try {
      await transporter.sendMail({
        from: smtp.from_email || "info@event.skillyak.com",
        to: recipient.email,
        subject,
        text: body,
        html: body.replace(/\n/g, "<br/>"),
      });
      results.push({
        event_person_id: recipient.event_person_id,
        email: recipient.email,
        status: "sent",
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
    } catch (err) {
      results.push({
        event_person_id: recipient.event_person_id,
        email: recipient.email,
        status: "failed",
        error: err.message,
      });
    }
  }

  for (const item of results) {
    await query(
      `INSERT INTO email_recipients
       (message_id, event_person_id, recipient_name, recipient_email, status, error, sent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        messageId,
        item.event_person_id || null,
        recipients.find((r) => r.event_person_id === item.event_person_id)?.name ||
          null,
        item.email || null,
        item.status,
        item.error || null,
        item.status === "sent" ? new Date() : null,
      ]
    );
  }

  await query(
    `INSERT INTO audit_logs (actor_admin_id, action, target_type, target_id, meta)
     VALUES ($1, 'email_send', 'email_message', $2, $3)`,
    [
      req.auth.admin.id,
      messageId,
      JSON.stringify({
        subject,
        recipients: results.map((r) => ({
          event_person_id: r.event_person_id,
          email: r.email,
          status: r.status,
        })),
      }),
    ]
  );

  const sent = results.filter((r) => r.status === "sent").length;
  const failed = results.filter((r) => r.status === "failed").length;
  res.json({ ok: true, sent, failed, results });
});

router.get("/reports/people", async (req, res) => {
  const { search, page, pageSize, offset } = getReportParams(req);
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const totalRes = await query(
    `SELECT COUNT(*) AS total
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}`,
    params
  );

  const r = await query(
    `SELECT
       ep.id AS event_person_id,
       p.name,
       p.email,
       p.phone,
       p.firm,
       p.designation,
       p.membership_no,
       p.landline_number,
       p.address,
       p.institute,
       ep.person_type,
       ep.portal_access_enabled,
       ep.occupancy_preference,
       ep.participation_confirmed,
       ep.participation_confirmed_at,
       ep.transport_status,
       ep.stay_status,
       ep.cab_status,
       ep.created_at,
       CASE WHEN EXISTS (
         SELECT 1 FROM documents d
         WHERE d.event_person_id = ep.id AND LOWER(d.doc_type) = 'aadhaar'
       ) THEN true ELSE false END AS has_aadhaar
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY ep.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  res.json({
    rows: r.rows,
    total: Number(totalRes.rows[0]?.total || 0),
    page,
    pageSize,
    generated_at: new Date().toISOString(),
    search,
  });
});

router.get("/reports/travel", async (req, res) => {
  const { search, page, pageSize, offset } = getReportParams(req);
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const totalRes = await query(
    `SELECT COUNT(*) AS total
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     LEFT JOIN travel_preferences t ON ep.id = t.event_person_id
     ${where}`,
    params
  );

  const r = await query(
    `SELECT p.name, p.email, ep.person_type, t.preferred_datetime, t.notes, t.status
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     LEFT JOIN travel_preferences t ON ep.id = t.event_person_id
     ${where}
     ORDER BY ep.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  res.json({
    rows: r.rows,
    total: Number(totalRes.rows[0]?.total || 0),
    page,
    pageSize,
    generated_at: new Date().toISOString(),
    search,
  });
});

router.get("/reports/stay", async (req, res) => {
  const { search, page, pageSize, offset } = getReportParams(req);
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const totalRes = await query(
    `SELECT COUNT(*) AS total
     FROM stay_rooms sr
     JOIN event_people ep ON ep.id = sr.event_person_id
     JOIN people p ON p.id = ep.person_id
     ${where}`,
    params
  );

  const r = await query(
    `SELECT p.name, p.email, ep.person_type, ep.occupancy_preference,
            sr.hotel_name, sr.room_number, sr.room_type, sr.occupancy,
            sr.check_in, sr.check_out, sr.booking_ref
     FROM stay_rooms sr
     JOIN event_people ep ON ep.id = sr.event_person_id
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY sr.check_in NULLS LAST, sr.id ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  res.json({
    rows: r.rows,
    total: Number(totalRes.rows[0]?.total || 0),
    page,
    pageSize,
    generated_at: new Date().toISOString(),
    search,
  });
});

router.get("/reports/missing-docs", async (req, res) => {
  const { search, page, pageSize, offset } = getReportParams(req);
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1 AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.event_person_id = ep.id)";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const totalRes = await query(
    `SELECT COUNT(*) AS total
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}`,
    params
  );

  const r = await query(
    `SELECT p.name, p.email, ep.person_type
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY p.name ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  res.json({
    rows: r.rows,
    total: Number(totalRes.rows[0]?.total || 0),
    page,
    pageSize,
    generated_at: new Date().toISOString(),
    search,
  });
});

router.get("/reports/checkins", async (req, res) => {
  const { search, page, pageSize, offset } = getReportParams(req);
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const totalRes = await query(
    `SELECT COUNT(*) AS total
     FROM checkins c
     JOIN event_people ep ON ep.id = c.event_person_id
     JOIN people p ON p.id = ep.person_id
     ${where}`,
    params
  );

  const r = await query(
    `SELECT p.name, p.email, ep.person_type, c.day_date, c.checked_in_at, a.email AS checked_in_by
     FROM checkins c
     JOIN event_people ep ON ep.id = c.event_person_id
     JOIN people p ON p.id = ep.person_id
     LEFT JOIN admins a ON a.id = c.checked_in_by_admin_id
     ${where}
     ORDER BY c.day_date, c.checked_in_at
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  res.json({
    rows: r.rows,
    total: Number(totalRes.rows[0]?.total || 0),
    page,
    pageSize,
    generated_at: new Date().toISOString(),
    search,
  });
});

router.get("/reports/people.csv", async (req, res) => {
  const search = String(req.query?.search || "").trim().toLowerCase();
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT
       ep.id AS event_person_id,
       p.name,
       p.email,
       p.phone,
       p.firm,
       p.designation,
       p.membership_no,
       p.landline_number,
       p.address,
       p.institute,
       ep.person_type,
       ep.portal_access_enabled,
       ep.occupancy_preference,
       ep.participation_confirmed,
       ep.participation_confirmed_at,
       ep.transport_status,
       ep.stay_status,
       ep.cab_status,
       ep.created_at,
       CASE WHEN EXISTS (
         SELECT 1 FROM documents d
         WHERE d.event_person_id = ep.id AND LOWER(d.doc_type) = 'aadhaar'
       ) THEN 'Yes' ELSE 'No' END AS aadhaar_uploaded
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY ep.created_at DESC`,
    params
  );
  const csv = stringify(r.rows, { header: true });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"people.csv\"");
  res.send(csv);
});

router.get("/reports/travel.csv", async (req, res) => {
  const search = String(req.query?.search || "").trim().toLowerCase();
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT p.name, p.email, ep.person_type, t.preferred_datetime, t.notes, t.status
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     LEFT JOIN travel_preferences t ON ep.id = t.event_person_id
     ${where}
     ORDER BY ep.created_at DESC`,
    params
  );
  const csv = stringify(r.rows, { header: true });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"travel-preferences.csv\"");
  res.send(csv);
});

router.get("/reports/stay.csv", async (req, res) => {
  const search = String(req.query?.search || "").trim().toLowerCase();
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT p.name, p.email, ep.person_type, ep.occupancy_preference,
            sr.hotel_name, sr.room_number, sr.room_type, sr.occupancy,
            sr.check_in, sr.check_out, sr.booking_ref
     FROM stay_rooms sr
     JOIN event_people ep ON ep.id = sr.event_person_id
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY sr.check_in NULLS LAST, sr.id ASC`,
    params
  );
  const csv = stringify(r.rows, { header: true });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"stay-rooming.csv\"");
  res.send(csv);
});

router.get("/reports/missing-docs.csv", async (req, res) => {
  const search = String(req.query?.search || "").trim().toLowerCase();
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1 AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.event_person_id = ep.id)";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT p.name, p.email, ep.person_type
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${where}
     ORDER BY p.name ASC`,
    params
  );
  const csv = stringify(r.rows, { header: true });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"missing-documents.csv\"");
  res.send(csv);
});

router.get("/reports/checkins.csv", async (req, res) => {
  const search = String(req.query?.search || "").trim().toLowerCase();
  const params = [req.auth.eventId];
  let where = "WHERE ep.event_id = $1";
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`;
  }

  const r = await query(
    `SELECT p.name, p.email, ep.person_type, c.day_date, c.checked_in_at, a.email AS checked_in_by
     FROM checkins c
     JOIN event_people ep ON ep.id = c.event_person_id
     JOIN people p ON p.id = ep.person_id
     LEFT JOIN admins a ON a.id = c.checked_in_by_admin_id
     ${where}
     ORDER BY c.day_date, c.checked_in_at`,
    params
  );
  const csv = stringify(r.rows, { header: true });
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"checkins.csv\"");
  res.send(csv);
});

router.get("/dashboard/attendees", async (req, res) => {
  const category = String(req.query?.category || "").trim().toLowerCase();
  const status = String(req.query?.status || "").trim().toLowerCase();
  const search = String(req.query?.search || "").trim().toLowerCase();
  const page = Math.max(1, Number(req.query?.page || 1));
  const pageSize = Math.min(50, Math.max(5, Number(req.query?.pageSize || 10)));
  const offset = (page - 1) * pageSize;

  const where = ["ep.event_id = $1", "ep.person_type = 'attendee'"];
  const params = [req.auth.eventId];

  if (category === "confirmation") {
    if (status !== "confirmed" && status !== "not_confirmed") {
      return res.status(400).json({ error: "Invalid confirmation status." });
    }
    where.push(`ep.participation_confirmed = $${params.length + 1}`);
    params.push(status === "confirmed");
  } else if (category === "stay") {
    if (status !== "assigned" && status !== "not_assigned") {
      return res.status(400).json({ error: "Invalid stay status." });
    }
    where.push(`ep.stay_status = $${params.length + 1}`);
    params.push(status);
  } else if (category === "transport") {
    if (status !== "assigned" && status !== "not_assigned") {
      return res.status(400).json({ error: "Invalid transport status." });
    }
    where.push(`ep.transport_status = $${params.length + 1}`);
    params.push(status);
  } else if (category === "cab") {
    if (status !== "assigned" && status !== "not_assigned") {
      return res.status(400).json({ error: "Invalid cab status." });
    }
    where.push(`ep.cab_status = $${params.length + 1}`);
    params.push(status);
  } else {
    return res.status(400).json({ error: "Invalid dashboard category." });
  }

  if (search) {
    params.push(`%${search}%`);
    where.push(
      `(LOWER(p.name) LIKE $${params.length} OR LOWER(p.email) LIKE $${params.length} OR LOWER(p.firm) LIKE $${params.length})`
    );
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const totalRes = await query(
    `SELECT COUNT(*) AS total
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${whereSql}`,
    params
  );

  const dataRes = await query(
    `SELECT ep.id AS event_person_id, p.name, p.email, p.firm, ep.person_type,
            ep.participation_confirmed, ep.transport_status, ep.stay_status, ep.cab_status
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     ${whereSql}
     ORDER BY p.name ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  res.json({
    items: dataRes.rows,
    total: Number(totalRes.rows[0]?.total || 0),
    page,
    pageSize,
  });
});

router.get("/dashboard", async (_req, res) => {
  const totals = await query(
    `SELECT
       COUNT(*) FILTER (WHERE person_type = 'attendee') AS total_attendees,
       COUNT(*) FILTER (WHERE person_type = 'attendee' AND participation_confirmed = true) AS confirmed_attendees
     FROM event_people
     WHERE event_id = $1`,
    [_req.auth.eventId]
  );

  const stay = await query(
    `SELECT COUNT(DISTINCT p.id) AS stay_assigned
     FROM event_people p
     WHERE p.event_id = $1 AND p.person_type = 'attendee'
       AND p.stay_status = 'assigned'`,
    [_req.auth.eventId]
  );

  const transport = await query(
    `SELECT COUNT(DISTINCT p.id) AS transport_assigned
     FROM event_people p
     WHERE p.event_id = $1 AND p.person_type = 'attendee'
       AND p.transport_status = 'assigned'`,
    [_req.auth.eventId]
  );

  const cab = await query(
    `SELECT COUNT(DISTINCT p.id) AS cab_assigned
     FROM event_people p
     WHERE p.event_id = $1 AND p.person_type = 'attendee'
       AND p.cab_status = 'assigned'`,
    [_req.auth.eventId]
  );

  res.json({
    total_attendees: Number(totals.rows[0]?.total_attendees || 0),
    confirmed_attendees: Number(totals.rows[0]?.confirmed_attendees || 0),
    stay_assigned: Number(stay.rows[0]?.stay_assigned || 0),
    transport_assigned: Number(transport.rows[0]?.transport_assigned || 0),
    flight_booked: Number(transport.rows[0]?.transport_assigned || 0),
    cab_assigned: Number(cab.rows[0]?.cab_assigned || 0),
  });
});

export default router;
