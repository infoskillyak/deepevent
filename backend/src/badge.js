import fs from "fs/promises";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { query } from "./db.js";
import { generateToken } from "./auth.js";
import { resolveExistingUploadPath } from "./storage.js";

export async function getOrCreateBadge(eventPersonId, personId) {
  const existing = await query(
    "SELECT * FROM badges WHERE event_person_id = $1 LIMIT 1",
    [eventPersonId]
  );
  if (existing.rows[0]) return existing.rows[0];

  let token = generateToken();
  const inserted = await query(
    "INSERT INTO badges (event_person_id, person_id, qr_token) VALUES ($1, $2, $3) RETURNING *",
    [eventPersonId, personId, token]
  );
  return inserted.rows[0];
}

export async function generateBadgePdf({ person, event, branding, badge }) {
  const qrBuffer = await QRCode.toBuffer(badge.qr_token, { width: 256 });
  const doc = new PDFDocument({ size: [420, 600], margin: 24 });
  const chunks = [];
  const timezone = event?.timezone || "Asia/Kolkata";
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  doc.on("data", (d) => chunks.push(d));

  doc.rect(0, 0, 420, 600).fill("#0B111C");
  doc.fillColor("#16EDD9");
  doc.fontSize(18).text(event?.event_name || "Event Portal", 24, 24);
  const startLabel = event?.event_start_at
    ? formatter.format(new Date(event.event_start_at))
    : null;
  const endLabel = event?.event_end_at
    ? formatter.format(new Date(event.event_end_at))
    : null;
  const dateLabel = startLabel
    ? endLabel
      ? `${startLabel} - ${endLabel}`
      : startLabel
    : "Jaipur Architectural Festival";

  doc.fillColor("#B7C0CC");
  doc.fontSize(10).text(`${dateLabel} • ${timezone}`, 24, 48);

  if (branding?.logo_path) {
    try {
      const logoPath = await resolveExistingUploadPath(branding.logo_path);
      const logo = await fs.readFile(logoPath);
      doc.image(logo, 300, 20, { width: 80, height: 80, fit: [80, 80] });
    } catch {
      // ignore missing logo
    }
  }

  doc.fillColor("#FFFFFF");
  doc.fontSize(24).text(person.name || "Guest", 24, 120);
  doc.fillColor("#B7C0CC");
  doc.fontSize(14).text(person.firm || "—", 24, 150);
  doc.fillColor("#16EDD9");
  doc.fontSize(12).text(
    (person.person_type || "attendee").toUpperCase(),
    24,
    175
  );

  doc.image(qrBuffer, 100, 220, { width: 220, height: 220 });

  doc.fillColor("#B7C0CC");
  doc.fontSize(10).text(
    "Scan at check-in to validate badge.",
    24,
    470
  );

  doc.end();

  return new Promise((resolve) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
}
