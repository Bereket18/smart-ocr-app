import { describe, expect, it } from "vitest";

import { calculateCheckDigit } from "@/domains/documents/processors/mrzParser";
import { verifyTravelDocuments } from "../travelCheck";

// Synthetic ICAO specimen (ERIKSSON). Never real passport data.
const LINE_1 = "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<";
const NOW = new Date("2026-12-07T12:00:00Z");

/** Rebuilds a self-consistent specimen with a chosen expiry (and birth). */
function specimen(expiry: string, birth = "740812"): string {
  const documentNumber = "L898902C3";
  const nationality = "UTO";
  const sex = "F";
  const optional = "ZE184226B<<<<<";

  const parts = {
    doc: calculateCheckDigit(documentNumber)!,
    birth: calculateCheckDigit(birth)!,
    expiry: calculateCheckDigit(expiry)!,
    optional: calculateCheckDigit(optional)!,
  };
  const compositeInput =
    documentNumber + parts.doc + birth + parts.birth + expiry + parts.expiry + optional + parts.optional;
  const composite = calculateCheckDigit(compositeInput)!;

  const line2 =
    documentNumber +
    parts.doc +
    nationality +
    birth +
    parts.birth +
    sex +
    expiry +
    parts.expiry +
    optional +
    parts.optional +
    composite;

  return `${LINE_1}\n${line2}`;
}

/** Minimal specimen boarding pass with the same passenger. */
function bcbp(overrides: { surname?: string; given?: string; julian?: string } = {}): string {
  const o = { surname: "ERIKSSON", given: "ANNA", julian: "359", ...overrides };
  const name = `${o.surname}/${o.given}`.padEnd(20, " ").slice(0, 20);
  const value =
    "M1" +
    name +
    "E" +
    "ABC123 ".slice(0, 7) +
    "ADD" +
    "LON" +
    "ET " +
    "00712" +
    o.julian +
    "Y" +
    "012A" +
    "00001" +
    "1" +
    "00";
  return value.padEnd(60, " ").slice(0, 60);
}

describe("verifyTravelDocuments", () => {
  it("passes a valid, unexpired passport with a matching boarding pass", () => {
    const result = verifyTravelDocuments({
      passportText: specimen("300101"),
      boardingPassPayload: bcbp(),
      travelDate: "2026-12-20",
      now: NOW,
    });

    expect(result.overall).toBe("pass");
    expect(result.checks.map((check) => check.status)).toEqual(["pass", "pass", "pass"]);
  });

  it("fails when the passport expires before the travel date", () => {
    const result = verifyTravelDocuments({
      passportText: specimen("251201"),
      boardingPassPayload: bcbp(),
      travelDate: "2026-12-20",
      now: NOW,
    });

    expect(result.overall).toBe("fail");
    expect(result.checks.find((check) => check.id === "expiry")?.status).toBe("fail");
  });

  it("warns when the passport expires within 30 days of travel", () => {
    const result = verifyTravelDocuments({
      passportText: specimen("261225"),
      boardingPassPayload: bcbp(),
      travelDate: "2026-12-20",
      now: NOW,
    });

    expect(result.overall).toBe("warn");
    expect(result.checks.find((check) => check.id === "expiry")?.status).toBe("warn");
  });

  it("fails on a surname mismatch with the boarding pass", () => {
    const result = verifyTravelDocuments({
      passportText: specimen("300101"),
      boardingPassPayload: bcbp({ surname: "ERIKSON" }),
      travelDate: "2026-12-20",
      now: NOW,
    });

    expect(result.overall).toBe("fail");
    expect(result.checks.find((check) => check.id === "name")?.status).toBe("fail");
  });

  it("warns when no boarding pass is provided to cross-check", () => {
    const result = verifyTravelDocuments({
      passportText: specimen("300101"),
      now: NOW,
    });

    expect(result.overall).toBe("warn");
    expect(result.checks.find((check) => check.id === "mrz")?.status).toBe("pass");
    expect(result.checks.find((check) => check.id === "name")?.status).toBe("warn");
  });

  it("fails when the MRZ cannot be validated", () => {
    const result = verifyTravelDocuments({
      passportText: "not a machine readable passport",
      now: NOW,
    });

    expect(result.overall).toBe("fail");
    expect(result.document).toBeNull();
  });

  it("uses the boarding pass Julian date as the travel date", () => {
    const result = verifyTravelDocuments({
      passportText: specimen("300101"),
      boardingPassPayload: bcbp({ julian: "359" }),
      now: NOW,
    });

    expect(result.overall).toBe("pass");
    expect(result.boardingPass?.travelDate).toBe("2026-12-25");
  });
});
