import type { ExtractedField } from "@/core/types/document";

const WEIGHTS = [7, 3, 1] as const;

/** OCR-confusable ICAO characters, paired both ways for one-character repair. */
const CONFUSIONS: readonly (readonly [string, string])[] = [
  ["O", "0"],
  ["I", "1"],
  ["S", "5"],
  ["B", "8"],
  ["G", "6"],
  ["Z", "2"],
];

export type CheckStatus = "valid" | "repaired" | "not_applicable" | "invalid";

export interface Td3Checks {
  documentNumber: CheckStatus;
  birthDate: CheckStatus;
  expiryDate: CheckStatus;
  optionalData: CheckStatus;
  composite: CheckStatus;
}

export interface Td3ParseResult {
  valid: boolean;
  repaired: boolean;
  checks: Td3Checks;
  fields: ExtractedField[];
}

interface CheckedValue {
  value: string;
  status: "valid" | "repaired" | "invalid";
  checkDigit: string;
}

function charValue(char: string): number {
  if (char === "<") return 0;
  if (char >= "0" && char <= "9") return char.charCodeAt(0) - 48;
  if (char >= "A" && char <= "Z") return char.charCodeAt(0) - 55;
  return -1;
}

/** ICAO 9303 check digit: character values multiplied by repeating 7,3,1. */
export function calculateCheckDigit(value: string): number | null {
  let sum = 0;
  for (let index = 0; index < value.length; index += 1) {
    const numeric = charValue(value[index] ?? "");
    if (numeric < 0) return null;
    sum += numeric * WEIGHTS[index % WEIGHTS.length]!;
  }
  return sum % 10;
}

function confusionAlternatives(char: string): string[] {
  const result: string[] = [];
  for (const [left, right] of CONFUSIONS) {
    if (char === left) result.push(right);
    else if (char === right) result.push(left);
  }
  return result;
}

function normalizeCheckDigit(raw: string): { digit: string; repaired: boolean } | null {
  if (/^\d$/.test(raw)) return { digit: raw, repaired: false };
  const alternatives = confusionAlternatives(raw).filter((char) => /^\d$/.test(char));
  return alternatives.length === 1
    ? { digit: alternatives[0]!, repaired: true }
    : null;
}

/**
 * Validate a data field and, on failure, try every single-character OCR
 * confusion. A repair is accepted only if exactly one candidate satisfies
 * the ICAO check digit; ambiguous repairs are rejected.
 */
function checkAndRepair(value: string, rawCheckDigit: string): CheckedValue {
  const normalized = normalizeCheckDigit(rawCheckDigit);
  if (!normalized) return { value, status: "invalid", checkDigit: rawCheckDigit };

  const expected = Number(normalized.digit);
  const current = calculateCheckDigit(value);
  if (current === expected) {
    return {
      value,
      status: normalized.repaired ? "repaired" : "valid",
      checkDigit: normalized.digit,
    };
  }

  // A check-digit correction already consumes the one allowed OCR repair.
  // Never combine it with a second correction to the field body.
  if (normalized.repaired) {
    return { value, status: "invalid", checkDigit: normalized.digit };
  }

  const candidates = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    for (const replacement of confusionAlternatives(value[index] ?? "")) {
      const candidate = `${value.slice(0, index)}${replacement}${value.slice(index + 1)}`;
      if (calculateCheckDigit(candidate) === expected) candidates.add(candidate);
    }
  }

  if (candidates.size !== 1) {
    return { value, status: "invalid", checkDigit: normalized.digit };
  }

  return {
    value: [...candidates][0]!,
    status: "repaired",
    checkDigit: normalized.digit,
  };
}

function compactLine(line: string): string {
  return line.toUpperCase().replace(/\s+/g, "");
}

/** Find exactly two TD3-shaped lines; reject rather than guess at malformed OCR. */
function findTd3Lines(text: string): [string, string] | null {
  const lines = text
    .split(/\r?\n/)
    .map(compactLine)
    .filter((line) => /^[A-Z0-9<]{44}$/.test(line));

  for (let index = 0; index < lines.length - 1; index += 1) {
    const first = lines[index]!;
    const second = lines[index + 1]!;
    if (first.startsWith("P<") && /^[A-Z0-9<]{9}[A-Z0-9<][A-Z<]{3}/.test(second)) {
      return [first, second];
    }
  }

  return null;
}

export function resolveTd3Date(raw: string, kind: "birth" | "expiry", now: Date): string | null {
  if (!/^\d{6}$/.test(raw)) return null;
  const yy = Number(raw.slice(0, 2));
  const month = Number(raw.slice(2, 4));
  const day = Number(raw.slice(4, 6));
  const currentYear = now.getFullYear();
  const currentCentury = Math.floor(currentYear / 100) * 100;
  let year = currentCentury + yy;

  // TD3 omits century. For DOB, dates after today are previous-century dates;
  // for expiry, dates more than 20 years ahead are previous-century values.
  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  if (kind === "birth" && candidate > now) year -= 100;
  if (kind === "expiry" && year > currentYear + 20) year -= 100;

  return `${year.toString().padStart(4, "0")}-${raw.slice(2, 4)}-${raw.slice(4, 6)}`;
}

function namesFromLine(line: string): { surname: string; givenNames: string } {
  const nameSection = line.slice(5).replace(/<+$/, "");
  const [surname = "", givenNames = ""] = nameSection.split("<<", 2);
  return {
    surname: surname.replace(/</g, " ").trim(),
    givenNames: givenNames.replace(/</g, " ").trim(),
  };
}

function field(key: string, value: string, confidence: number): ExtractedField {
  return { key, value, confidence, source: "regex", pageIndex: 0 };
}

/**
 * Parse an ICAO TD3 passport MRZ. A result is valid only when all mandatory
 * checks pass. Never logs input or extracted values; callers should keep MRZ
 * strings out of telemetry and error messages too.
 */
export function parseTd3(text: string, now: Date = new Date()): Td3ParseResult | null {
  const lines = findTd3Lines(text);
  if (!lines) return null;

  const [line1, line2] = lines;
  const rawDocumentNumber = line2.slice(0, 9);
  const rawBirthDate = line2.slice(13, 19);
  const rawExpiryDate = line2.slice(21, 27);
  const rawOptionalData = line2.slice(28, 42);

  const documentNumber = checkAndRepair(rawDocumentNumber, line2[9] ?? "");
  const birthDate = checkAndRepair(rawBirthDate, line2[19] ?? "");
  const expiryDate = checkAndRepair(rawExpiryDate, line2[27] ?? "");

  const optionalIsEmpty = /^<*$/.test(rawOptionalData);
  const optionalDigit = normalizeCheckDigit(line2[42] ?? "");
  const optionalData = optionalIsEmpty
    ? {
        value: rawOptionalData,
        status:
          optionalDigit && Number(optionalDigit.digit) === 0
            ? ("not_applicable" as const)
            : ("invalid" as const),
        checkDigit: optionalDigit?.digit ?? "",
      }
    : checkAndRepair(rawOptionalData, line2[42] ?? "");

  // Composite covers document number + its check digit, DOB + check digit,
  // expiry + check digit, and optional data + optional-data check digit.
  const compositeInput =
    documentNumber.value +
    documentNumber.checkDigit +
    birthDate.value +
    birthDate.checkDigit +
    expiryDate.value +
    expiryDate.checkDigit +
    line2.slice(28, 43);
  const compositeDigit = normalizeCheckDigit(line2[43] ?? "");
  const compositeValue = calculateCheckDigit(compositeInput);
  const composite: CheckedValue =
    compositeDigit && compositeValue === Number(compositeDigit.digit)
      ? {
          value: compositeInput,
          status: compositeDigit.repaired ? "repaired" : "valid",
          checkDigit: compositeDigit.digit,
        }
      : {
          value: compositeInput,
          status: "invalid",
          checkDigit: compositeDigit?.digit ?? (line2[43] ?? ""),
        };

  const checks: Td3Checks = {
    documentNumber: documentNumber.status,
    birthDate: birthDate.status,
    expiryDate: expiryDate.status,
    optionalData: optionalData.status,
    composite: composite.status,
  };
  const valid =
    documentNumber.status !== "invalid" &&
    birthDate.status !== "invalid" &&
    expiryDate.status !== "invalid" &&
    optionalData.status !== "invalid" &&
    composite.status !== "invalid";

  if (!valid) return { valid: false, repaired: false, checks, fields: [] };

  const normalizedBirth = resolveTd3Date(birthDate.value, "birth", now);
  const normalizedExpiry = resolveTd3Date(expiryDate.value, "expiry", now);
  if (!normalizedBirth || !normalizedExpiry) {
    return {
      valid: false,
      repaired: false,
      checks: { ...checks, birthDate: normalizedBirth ? checks.birthDate : "invalid", expiryDate: normalizedExpiry ? checks.expiryDate : "invalid" },
      fields: [],
    };
  }

  const names = namesFromLine(line1);
  const allChecks: CheckStatus[] = Object.values(checks);
  const repaired = allChecks.includes("repaired");
  const confidence = repaired ? 0.9 : 0.99;
  const nationality = line2.slice(10, 13).replace(/</g, "");
  const sexCode = line2[20] ?? "<";

  return {
    valid: true,
    repaired,
    checks,
    fields: [
      field("mrz.document_type", line1[0] ?? "P", confidence),
      field("mrz.issuing_country", line1.slice(2, 5), confidence),
      field("mrz.surname", names.surname, confidence),
      field("mrz.given_names", names.givenNames, confidence),
      field("mrz.document_number", documentNumber.value.replace(/<+$/, ""), confidence),
      field("mrz.nationality", nationality, confidence),
      field("mrz.date_of_birth", normalizedBirth, confidence),
      field("mrz.sex", sexCode === "<" ? "unspecified" : sexCode, confidence),
      field("mrz.date_of_expiry", normalizedExpiry, confidence),
    ],
  };
}
