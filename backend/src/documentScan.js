import fs from "fs/promises";

function normalizeText(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function asKind(docTypeOrKind) {
  const raw = String(docTypeOrKind || "").trim().toLowerCase();
  if (!raw) return "generic";
  if (raw.includes("aadhaar") || raw.includes("aadhar") || raw.includes("adhaar")) {
    return "aadhaar";
  }
  if (raw.includes("passport")) return "passport";
  if (raw.includes("driving")) return "driving_license";
  if (raw.includes("boarding") || raw.includes("flight")) return "flight_ticket";
  if (raw.includes("train")) return "train_ticket";
  if (raw.includes("hotel") || raw.includes("stay")) return "stay_confirmation";
  return raw;
}

async function extractTextFromPdf(absPath) {
  let pdfParse;
  try {
    pdfParse = (await import("pdf-parse")).default;
  } catch (err) {
    const e = new Error(
      "PDF scanning requires `pdf-parse`. Run `npm i pdf-parse` in backend."
    );
    e.cause = err;
    throw e;
  }
  const buffer = await fs.readFile(absPath);
  const data = await pdfParse(buffer);
  return normalizeText(data?.text || "");
}

async function extractTextFromImage(absPath) {
  let createWorker;
  try {
    ({ createWorker } = await import("tesseract.js"));
  } catch (err) {
    const e = new Error(
      "Image scanning requires `tesseract.js`. Run `npm i tesseract.js` in backend."
    );
    e.cause = err;
    throw e;
  }

  const worker = await createWorker("eng");
  try {
    const result = await worker.recognize(absPath);
    return normalizeText(result?.data?.text || "");
  } finally {
    await worker.terminate();
  }
}

export async function ocrExtractText({ absPath, mimeType }) {
  const mt = String(mimeType || "").toLowerCase();
  if (mt.includes("pdf") || absPath.toLowerCase().endsWith(".pdf")) {
    return extractTextFromPdf(absPath);
  }
  return extractTextFromImage(absPath);
}

function pickFirstMatch(text, patterns) {
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function extractEmail(text) {
  return pickFirstMatch(text, [/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);
}

function extractPhone(text) {
  const match = text.match(/\b(?:\+?91[\s-]?)?([6-9]\d{9})\b/);
  return match?.[1] || null;
}

function extractPnr(text) {
  return pickFirstMatch(text, [
    /\bPNR\b\s*[:\-]?\s*([A-Z0-9]{5,10})\b/i,
    /\bBOOKING\s*(?:REF|REFERENCE)\b\s*[:\-]?\s*([A-Z0-9]{5,12})\b/i,
    /\bRESERVATION\b\s*[:\-]?\s*([A-Z0-9]{5,12})\b/i,
  ]);
}

function extractFlightNumber(text) {
  const m =
    text.match(/\b([A-Z]{2,3})\s*-?\s*(\d{2,4})\b/) ||
    text.match(/\bFLIGHT\b\s*(?:NO|NUMBER)?\s*[:\-]?\s*([A-Z]{2,3}\s*-?\s*\d{2,4})\b/i);
  if (!m) return null;
  if (m[1] && m[2]) return `${m[1]}${m[2]}`;
  return m[1]?.replace(/\s|-/g, "") || null;
}

function extractTrainNumber(text) {
  return pickFirstMatch(text, [
    /\bTRAIN\b\s*(?:NO|NUMBER)?\s*[:\-]?\s*(\d{4,6})\b/i,
    /\b(\d{5})\b(?=.*\bTRAIN\b)/i,
  ]);
}

function extractLocations(text) {
  const from = pickFirstMatch(text, [
    /\bFROM\b\s*[:\-]?\s*([A-Z][A-Z .'-]{2,})/i,
    /\bORIGIN\b\s*[:\-]?\s*([A-Z][A-Z .'-]{2,})/i,
  ]);
  const to = pickFirstMatch(text, [
    /\bTO\b\s*[:\-]?\s*([A-Z][A-Z .'-]{2,})/i,
    /\bDESTINATION\b\s*[:\-]?\s*([A-Z][A-Z .'-]{2,})/i,
  ]);
  return { from_location: from, to_location: to };
}

function extractAadhaarNameAndAddress(text) {
  const lines = normalizeText(text).split("\n").map((l) => l.trim()).filter(Boolean);
  const isNoise = (line) => {
    const l = line.toLowerCase();
    if (l.includes("government of india")) return true;
    if (l.includes("unique identification authority")) return true;
    if (l.includes("aadhaar")) return true;
    if (l.includes("enrolment")) return true;
    if (l.includes("dob") || l.includes("year of birth")) return true;
    if (l.includes("male") || l.includes("female") || l.includes("gender")) return true;
    return false;
  };

  const nameLine = lines.find(
    (l) =>
      !isNoise(l) &&
      /^[A-Z][A-Z .'-]{2,}$/i.test(l) &&
      l.split(/\s+/).length >= 2 &&
      !/\d/.test(l)
  );

  const normalized = normalizeText(text);
  const addrIdx = normalized.toLowerCase().indexOf("address");
  let address = null;
  if (addrIdx !== -1) {
    const after = normalized.slice(addrIdx);
    const parts = after.split("\n");
    const collected = [];
    for (let i = 0; i < parts.length; i++) {
      const line = parts[i].trim();
      if (!line) continue;
      if (i === 0) continue; // "Address" label line
      collected.push(line);
      if (/\b\d{6}\b/.test(line)) break;
      if (collected.length >= 6) break;
    }
    if (collected.length) address = collected.join(", ");
  }

  return {
    name: nameLine || null,
    address,
  };
}

export function extractFieldsFromText({ text, kind }) {
  const normalized = normalizeText(text);
  const k = asKind(kind);

  const common = {
    email: extractEmail(normalized),
    phone: extractPhone(normalized),
  };

  if (k === "aadhaar") {
    const aadhaar = extractAadhaarNameAndAddress(normalized);
    return {
      kind: k,
      person: {
        name: aadhaar.name || null,
        address: aadhaar.address || null,
        phone: common.phone || null,
        email: common.email || null,
      },
    };
  }

  if (k === "flight_ticket") {
    const loc = extractLocations(normalized);
    return {
      kind: k,
      transport_leg: {
        mode: "flight",
        service_number: extractFlightNumber(normalized),
        pnr: extractPnr(normalized),
        from_location: loc.from_location,
        to_location: loc.to_location,
      },
    };
  }

  if (k === "train_ticket") {
    const loc = extractLocations(normalized);
    return {
      kind: k,
      transport_leg: {
        mode: "train",
        service_number: extractTrainNumber(normalized),
        pnr: extractPnr(normalized),
        from_location: loc.from_location,
        to_location: loc.to_location,
      },
    };
  }

  return { kind: k, raw: { email: common.email, phone: common.phone } };
}

