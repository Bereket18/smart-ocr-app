import { parseBcbp, type BoardingPass } from "@/domains/barcode/bcbp";
import {
  parseTd3,
  type Td3ParseResult,
} from "@/domains/documents/processors/mrzParser";

/**
 * Airport Mode core: deterministic, offline checks that combine a passport MRZ
 * with an optional boarding pass. No network, no LLM, no PII leaves the device.
 */

export type CheckStatus = "pass" | "warn" | "fail";

export interface VerificationCheck {
  id: "mrz" | "expiry" | "name";
  status: CheckStatus;
  message: string;
}

export interface TravelCheckResult {
  overall: CheckStatus;
  checks: VerificationCheck[];
  document: Td3ParseResult | null;
  boardingPass: BoardingPass | null;
}

/** Warn when the passport expires within this many days of travel. */
export const EXPIRY_WARN_DAYS = 30;

function fieldValue(result: Td3ParseResult, key: string): string {
  return result.fields.find((field) => field.key === key)?.value ?? "";
}

function normalizeName(value: string): string {
  return value.toUpperCase().replace(/[^A-Z]/g, "");
}

function firstToken(value: string): string {
  return normalizeName(value.trim().split(/[\s,]+/)[0] ?? "");
}

function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function daysBetween(later: Date, earlier: Date): number {
  return Math.round((later.getTime() - earlier.getTime()) / 86_400_000);
}

export function verifyTravelDocuments(input: {
  passportText: string;
  boardingPassPayload?: string | null;
  /** Overrides the boarding pass date, e.g. a user-entered travel date. */
  travelDate?: string | null;
  now?: Date;
}): TravelCheckResult {
  const now = input.now ?? new Date();
  const checks: VerificationCheck[] = [];

  const document = input.passportText ? parseTd3(input.passportText, now) : null;
  const boardingPass = input.boardingPassPayload
    ? parseBcbp(input.boardingPassPayload, now)
    : null;
  const travelDateIso = input.travelDate ?? boardingPass?.travelDate ?? null;
  const travelDate = travelDateIso ? new Date(`${travelDateIso}T00:00:00Z`) : null;
  const documentValid = document?.valid === true;

  checks.push(
    documentValid
      ? { id: "mrz", status: "pass", message: "Passport MRZ check digits are valid." }
      : { id: "mrz", status: "fail", message: "Passport MRZ could not be validated." },
  );

  if (documentValid && document) {
    const expiryIso = fieldValue(document, "mrz.date_of_expiry");
    if (!expiryIso) {
      checks.push({ id: "expiry", status: "warn", message: "Passport expiry date is missing." });
    } else {
      const expiry = new Date(`${expiryIso}T00:00:00Z`);

      if (travelDate) {
        const gap = daysBetween(expiry, travelDate);
        const label = travelDateIso ?? "the travel date";
        if (gap < 0) {
          checks.push({ id: "expiry", status: "fail", message: `Passport expires before ${label}.` });
        } else if (gap <= EXPIRY_WARN_DAYS) {
          checks.push({
            id: "expiry",
            status: "warn",
            message: `Passport expires within ${EXPIRY_WARN_DAYS} days of ${label}.`,
          });
        } else {
          checks.push({ id: "expiry", status: "pass", message: `Passport is valid for ${label}.` });
        }
      } else {
        const gap = daysBetween(expiry, utcDay(now));
        checks.push(
          gap < 0
            ? { id: "expiry", status: "fail", message: "Passport has expired." }
            : { id: "expiry", status: "pass", message: "Passport is currently valid." },
        );
      }
    }

    if (boardingPass) {
      const surnameMatch =
        normalizeName(boardingPass.surname) === normalizeName(fieldValue(document, "mrz.surname"));
      const givenMatch =
        firstToken(boardingPass.givenNames) === firstToken(fieldValue(document, "mrz.given_names"));

      if (surnameMatch && givenMatch) {
        checks.push({ id: "name", status: "pass", message: "Passenger name matches the boarding pass." });
      } else if (surnameMatch) {
        checks.push({
          id: "name",
          status: "warn",
          message: "Surname matches; given names differ (check middle names/initials).",
        });
      } else {
        checks.push({
          id: "name",
          status: "fail",
          message: "Passenger surname does not match the boarding pass.",
        });
      }
    } else {
      checks.push({
        id: "name",
        status: "warn",
        message: "No boarding pass provided to cross-check the name.",
      });
    }
  }

  const overall: CheckStatus = checks.some((check) => check.status === "fail")
    ? "fail"
    : checks.some((check) => check.status === "warn")
      ? "warn"
      : "pass";

  return { overall, checks, document, boardingPass };
}
