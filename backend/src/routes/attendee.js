import express from "express";
import path from "path";
import multer from "multer";
import { query } from "../db.js";
import { requirePerson } from "../auth.js";
import { UPLOAD_DIR } from "../storage.js";
import { generateBadgePdf, getOrCreateBadge } from "../badge.js";

const router = express.Router();
router.use(requirePerson);

const docUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, path.join(UPLOAD_DIR, "docs"));
    },
    filename: (_req, file, cb) => {
      const safeBase = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `${Date.now()}_${safeBase}`);
    },
  }),
});

function requireAttendeeScope(req, res, next) {
  if (req.auth.person.personType !== "attendee") {
    return res.status(403).json({ error: "Access restricted for this role." });
  }
  next();
}

router.get("/me", async (req, res) => {
  const r = await query(
    `SELECT ep.person_type, ep.portal_access_enabled, ep.occupancy_preference,
            ep.roommate_event_person_id, ep.participation_confirmed,
            p.*
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1 AND ep.event_id = $2`,
    [req.auth.person.eventPersonId, req.auth.eventId]
  );
  res.json(r.rows[0] || null);
});

router.get("/event", async (_req, res) => {
  const settings = await query(
    "SELECT id, event_name, event_start_at, event_end_at, timezone, venue_address, venue_map_link, lunch_notes FROM event_settings WHERE id = $1",
    [_req.auth.eventId]
  );
  const event = settings.rows[0] || null;
  const schedule = event
    ? await query(
        "SELECT * FROM event_schedule WHERE event_settings_id = $1 ORDER BY day_date, sort_order",
        [event.id]
      )
    : { rows: [] };
  res.json({ settings: event, schedule: schedule.rows });
});

router.get("/travel-preferences", requireAttendeeScope, async (req, res) => {
  const r = await query(
    "SELECT * FROM travel_preferences WHERE event_person_id = $1",
    [req.auth.person.eventPersonId]
  );
  res.json(r.rows[0] || null);
});

router.put("/travel-preferences", requireAttendeeScope, async (req, res) => {
  const { preferred_datetime, notes, status } = req.body || {};
  const r = await query(
    `INSERT INTO travel_preferences (person_id, event_person_id, preferred_datetime, notes, status)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (event_person_id) DO UPDATE SET
       preferred_datetime = EXCLUDED.preferred_datetime,
       notes = EXCLUDED.notes,
       status = EXCLUDED.status,
       updated_at = NOW()
     RETURNING *`,
    [
      req.auth.person.id,
      req.auth.person.eventPersonId,
      preferred_datetime || null,
      notes || null,
      status || "submitted",
    ]
  );
  res.json(r.rows[0]);
});

router.get("/logistics", requireAttendeeScope, async (req, res) => {
  const epRes = await query(
    `SELECT transport_status, transport_mode, stay_status, cab_status
     FROM event_people
     WHERE id = $1 AND event_id = $2`,
    [req.auth.person.eventPersonId, req.auth.eventId]
  );
  if (!epRes.rows[0]) return res.status(404).json({ error: "Person not found." });

  const transport = await query(
    "SELECT * FROM transport_legs WHERE event_person_id = $1 ORDER BY depart_at NULLS LAST, id ASC",
    [req.auth.person.eventPersonId]
  );
  const rooms = await query(
    "SELECT * FROM stay_rooms WHERE event_person_id = $1 ORDER BY check_in NULLS LAST, id ASC",
    [req.auth.person.eventPersonId]
  );
  const cabs = await query(
    "SELECT * FROM cab_bookings WHERE event_person_id = $1 ORDER BY pickup_at NULLS LAST, id ASC",
    [req.auth.person.eventPersonId]
  );

  res.json({
    statuses: epRes.rows[0],
    transport_legs: transport.rows,
    stay_rooms: rooms.rows,
    cab_bookings: cabs.rows,
  });
});

router.get("/documents", requireAttendeeScope, async (req, res) => {
  const r = await query(
    "SELECT id, doc_type, file_name, created_at FROM documents WHERE event_person_id = $1 ORDER BY created_at DESC",
    [req.auth.person.eventPersonId]
  );
  res.json(r.rows);
});

router.post(
  "/documents",
  requireAttendeeScope,
  docUpload.single("file"),
  async (req, res) => {
    const docType = String(req.body?.doc_type || "").trim();
    if (!req.file) return res.status(400).json({ error: "File is required." });
    if (!docType) return res.status(400).json({ error: "Document type required." });

    const r = await query(
      `INSERT INTO documents
       (person_id, event_person_id, doc_type, file_path, file_name, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, doc_type, file_name, created_at`,
      [
        req.auth.person.id,
        req.auth.person.eventPersonId,
        docType,
        path.join("docs", req.file.filename),
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
      ]
    );
    res.json(r.rows[0]);
  }
);

router.get("/badge", async (req, res) => {
  const personRes = await query(
    `SELECT ep.person_type, p.*
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1 AND ep.event_id = $2`,
    [req.auth.person.eventPersonId, req.auth.eventId]
  );
  const person = personRes.rows[0];
  if (!person) return res.status(404).json({ error: "Person not found." });

  const badge = await getOrCreateBadge(
    req.auth.person.eventPersonId,
    req.auth.person.id
  );
  res.json({ person, badge });
});

router.get("/badge/download", async (req, res) => {
  const personRes = await query(
    `SELECT ep.person_type, p.*
     FROM event_people ep
     JOIN people p ON p.id = ep.person_id
     WHERE ep.id = $1 AND ep.event_id = $2`,
    [req.auth.person.eventPersonId, req.auth.eventId]
  );
  const person = personRes.rows[0];
  if (!person) return res.status(404).json({ error: "Person not found." });

  const badge = await getOrCreateBadge(
    req.auth.person.eventPersonId,
    req.auth.person.id
  );
  const settingsRes = await query(
    "SELECT * FROM event_settings WHERE id = $1",
    [req.auth.eventId]
  );
  const brandingRes = await query(
    "SELECT * FROM branding_settings WHERE event_id = $1 ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1",
    [req.auth.eventId]
  );

  const pdfBuffer = await generateBadgePdf({
    person,
    event: settingsRes.rows[0] || null,
    branding: brandingRes.rows[0] || null,
    badge,
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "attachment; filename=\"my-badge.pdf\"");
  res.send(pdfBuffer);
});

export default router;
