/**
 * IATA BCBP (Bar Coded Boarding Pass) M1 parser.
 *
 * Pure, offline, deterministic — the input is the decoded barcode payload
 * (PDF417/QR), so no camera or network is involved. The mandatory part is
 * exactly 60 characters; anything after it is the conditional/structured part,
 * which this parser ignores for now.
 *
 * Layout (1-based character positions):
 *   1     format code ('M' mandatory / 'S')
 *   2     number of legs
 *   3-22  passenger name (20) "SURNAME/GIVEN NAMES"
 *   23    electronic ticket indicator
 *   24-30 operating carrier PNR (7)
 *   31-33 from airport (3)
 *   34-36 to airport (3)
 *   37-39 operating carrier (3)
 *   40-44 flight number (5)
 *   45-47 Julian date of flight (3, day of year)
 *   48    compartment / class
 *   49-52 seat (4)
 *   53-57 check-in sequence (5)
 *   58    passenger status
 *   59-60 size of the following structured message (2)
 */

export const BCBP_MANDATORY_LENGTH = 60;

export interface BoardingPass {
  formatCode: string;
  legs: number;
  passengerName: string;
  surname: string;
  givenNames: string;
  electronicTicket: string;
  pnr: string;
  from: string;
  to: string;
  carrier: string;
  flightNumber: string;
  julianDate: string;
  /** ISO yyyy-mm-dd, resolved to the year closest to `now`. */
  travelDate: string | null;
  compartment: string;
  seat: string;
  sequence: string;
  passengerStatus: string;
}

/** 1-based inclusive slice, trimmed. */
function field(payload: string, from: number, to: number): string {
  return payload.slice(from - 1, to).trim();
}

function pad(value: number, width: number): string {
  return value.toString().padStart(width, "0");
}

function isoFromParts(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/**
 * Julian day-of-year → ISO date. Boarding passes omit the year, so pick the
 * candidate year (±1) whose date is closest to `now`.
 */
export function julianToIso(julian: string, now: Date): string | null {
  if (!/^\d{3}$/.test(julian)) return null;
  const dayOfYear = Number(julian);
  if (dayOfYear < 1 || dayOfYear > 366) return null;

  let bestIso: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  const baseYear = now.getUTCFullYear();

  for (const year of [baseYear - 1, baseYear, baseYear + 1]) {
    const date = new Date(Date.UTC(year, 0, dayOfYear));
    // Day 366 rolls over in a non-leap year; skip that candidate.
    if (date.getUTCFullYear() !== year) continue;

    const iso = isoFromParts(
      date.getUTCFullYear(),
      date.getUTCMonth() + 1,
      date.getUTCDate(),
    );
    if (!iso) continue;

    const distance = Math.abs(date.getTime() - now.getTime());
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIso = iso;
    }
  }

  return bestIso;
}

/** Parses the mandatory part of an M1 bar-coded boarding pass, or null. */
export function parseBcbp(
  payload: string,
  now: Date = new Date(),
): BoardingPass | null {
  if (typeof payload !== "string") return null;

  const value = payload.replace(/[\r\n]+/g, "").trim();
  if (value.length < BCBP_MANDATORY_LENGTH) return null;
  if (!/^[MS]/.test(value)) return null;

  const legsRaw = value.slice(1, 2);
  if (!/^[0-9A-Z ]$/.test(legsRaw)) return null;

  const passengerName = field(value, 3, 22);
  if (!passengerName.includes("/")) return null;
  const [surname = "", givenNames = ""] = passengerName.split("/");

  const julianDate = field(value, 45, 47);

  return {
    formatCode: value.slice(0, 1),
    legs: /^\d$/.test(legsRaw) ? Number(legsRaw) : 0,
    passengerName,
    surname: surname.trim(),
    givenNames: givenNames.trim(),
    electronicTicket: field(value, 23, 23),
    pnr: field(value, 24, 30),
    from: field(value, 31, 33),
    to: field(value, 34, 36),
    carrier: field(value, 37, 39),
    flightNumber: field(value, 40, 44),
    julianDate,
    travelDate: julianToIso(julianDate, now),
    compartment: field(value, 48, 48),
    seat: field(value, 49, 52),
    sequence: field(value, 53, 57),
    passengerStatus: field(value, 58, 58),
  };
}
