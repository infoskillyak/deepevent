import fs from "fs/promises";
import path from "path";

export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve("uploads");

export async function ensureStorage() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.mkdir(path.join(UPLOAD_DIR, "docs"), { recursive: true });
  await fs.mkdir(path.join(UPLOAD_DIR, "branding"), { recursive: true });
  await fs.mkdir(path.join(UPLOAD_DIR, "imports"), { recursive: true });
  await fs.mkdir(path.join(UPLOAD_DIR, "transport"), { recursive: true });
  await fs.mkdir(path.join(UPLOAD_DIR, "stay"), { recursive: true });
}

function isWinAbs(p) {
  return /^[A-Za-z]:[\\/]/.test(p);
}

function normalizeSlashes(p) {
  return String(p || "").replace(/\\/g, "/");
}

export function resolveUploadPath(storedPath) {
  if (!storedPath) return null;
  const raw = String(storedPath);
  const normalized = normalizeSlashes(raw);

  const uploadsMarker = "/uploads/";
  const idx = normalized.toLowerCase().lastIndexOf(uploadsMarker);
  if (idx !== -1) {
    const rel = normalized.slice(idx + uploadsMarker.length);
    return path.join(UPLOAD_DIR, ...rel.split("/").filter(Boolean));
  }

  if (path.isAbsolute(raw) || isWinAbs(raw)) return raw;

  const rel = normalized.toLowerCase().startsWith("uploads/")
    ? normalized.slice("uploads/".length)
    : normalized;
  return path.join(UPLOAD_DIR, ...rel.split("/").filter(Boolean));
}

export async function resolveExistingUploadPath(storedPath) {
  if (!storedPath) return null;

  const candidates = [];
  const raw = String(storedPath);
  const mapped = resolveUploadPath(raw);
  if (raw) candidates.push(raw);
  if (mapped && mapped !== raw) candidates.push(mapped);

  for (const candidate of candidates) {
    const isAbs = path.isAbsolute(candidate) || isWinAbs(candidate);
    if (!isAbs) continue;
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // keep trying
    }
  }

  return mapped || raw;
}
