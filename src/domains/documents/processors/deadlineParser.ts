/**
 * Pure deadline/expiry parser — no imports, no side effects, easy to unit test.
 * Finds a date that follows an expiry-style keyword ("expires", "valid until",
 * "due date", "renew by", ...) and returns it as an ISO yyyy-mm-dd string.
 */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

function toIso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // Reject impossible dates like 2026-02-31.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function normalizeYear(year: number): number {
  if (year >= 100) return year;
  return year >= 70 ? 1900 + year : 2000 + year;
}

/**
 * Parse a single date token. Numeric dates are treated as dd/mm/yyyy by default
 * (common in Ethiopia), switching to mm/dd/yyyy only when the first part > 12.
 */
export function parseDateToken(token: string): string | null {
  const value = token.trim();

  // ISO: 2026-12-31
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (match) return toIso(Number(match[1]), Number(match[2]), Number(match[3]));

  // Numeric: 31/12/2026, 12-31-26
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(value);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = normalizeYear(Number(match[3]));
    if (first > 12) return toIso(year, second, first);
    if (second > 12) return toIso(year, first, second);
    return toIso(year, second, first); // ambiguous -> dd/mm
  }

  // Month D, YYYY
  match = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/.exec(value);
  if (match) {
    const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
    if (month) return toIso(normalizeYear(Number(match[3])), month, Number(match[2]));
  }

  // D Month YYYY
  match = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{2,4})$/.exec(value);
  if (match) {
    const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
    if (month) return toIso(normalizeYear(Number(match[3])), month, Number(match[1]));
  }

  return null;
}

const DATE_TOKEN =
  "(?:\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}" +
  "|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}" +
  "|[A-Za-z]{3,9}\\.?\\s+\\d{1,2},?\\s+\\d{2,4}" +
  "|\\d{1,2}\\s+[A-Za-z]{3,9}\\.?,?\\s+\\d{2,4})";

const KEYWORD =
  "(?:expir(?:es|ed|ing|y|ation)|valid\\s+(?:until|through|to)|due\\s+(?:date|on|by)|renew(?:al|\\s+by)|deadline)";

/**
 * Return the most actionable deadline in the text: the earliest date that is
 * still upcoming, or (if all dates are past) the most recent past date.
 */
export function extractDeadline(text: string, now: Date = new Date()): string | null {
  if (!text) return null;

  const pattern = new RegExp(`${KEYWORD}[^\\d\\n]{0,24}(${DATE_TOKEN})`, "gi");
  const found: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const iso = parseDateToken(match[1] ?? "");
    if (iso) found.push(iso);
    if (match.index === pattern.lastIndex) pattern.lastIndex += 1;
  }

  if (found.length === 0) return null;

  const unique = [...new Set(found)].sort();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return unique.find((date) => date >= today) ?? unique[unique.length - 1];
}
