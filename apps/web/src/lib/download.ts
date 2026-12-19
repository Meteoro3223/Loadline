// Helpers for file downloads from the API (workspace JSON export, P3-T7).

const FILENAME_PATTERN = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i;

// Extracts the download filename from a Content-Disposition header, falling
// back to `fallback` when the header is missing or unparseable. Only the
// base name is kept so a hostile header cannot smuggle path separators.
export function filenameFromContentDisposition(header: string | null, fallback: string): string {
  if (header === null) {
    return fallback;
  }
  const match = FILENAME_PATTERN.exec(header);
  const raw = match?.[1]?.trim();
  if (raw === undefined || raw === "") {
    return fallback;
  }
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Keep the raw value; it is only a suggested filename.
  }
  const base = decoded.split(/[\\/]/).pop()?.trim();
  return base === undefined || base === "" ? fallback : base;
}
