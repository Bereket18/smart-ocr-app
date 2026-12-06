import { describe, expect, it } from "vitest";

import { calculateCheckDigit, parseTd3 } from "../mrzParser";

// ICAO 9303 specimen (the widely published L898902C3 / ERIKSSON example).
// Synthetic specimen data only — never use real passport data in tests/logs.
const SPECIMEN_LINE_1 = "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<";
const SPECIMEN_LINE_2 = "L898902C36UTO7408122F1204159ZE184226B<<<<<10";
const SPECIMEN = `${SPECIMEN_LINE_1}\n${SPECIMEN_LINE_2}`;
const NOW = new Date("2026-12-06T12:00:00Z");

function specimenWithDocumentNumber(documentNumber: string, checkDigit?: number): string {
  const body = SPECIMEN_LINE_2.slice(10, 43);
  const fieldDigit = checkDigit ?? calculateCheckDigit(documentNumber);
  if (fieldDigit === null) throw new Error("Invalid specimen fixture");

  const first43 = `${documentNumber}${fieldDigit}${body}`;
  // Preserve the specimen composite check digit: this helper models OCR
  // corruption of the field body, not a newly generated passport.
  return `${SPECIMEN_LINE_1}\n${first43}${SPECIMEN_LINE_2[43]}`;
}

describe("ICAO 9303 check digit", () => {
  it.each([
    ["L898902C3", 6],
    ["740812", 2],
    ["120415", 9],
    ["ZE184226B<<<<<", 1],
    ["000000000", 0],
    ["<<<<<<<<", 0],
  ])("calculates the digit for a specimen value", (value, expected) => {
    expect(calculateCheckDigit(value)).toBe(expected);
  });

  it("returns null for characters outside the MRZ alphabet", () => {
    expect(calculateCheckDigit("ABC-123")).toBeNull();
  });
});

describe("parseTd3 specimen", () => {
  it("accepts the valid ICAO specimen and extracts fields", () => {
    const result = parseTd3(SPECIMEN, NOW);

    expect(result?.valid).toBe(true);
    expect(result?.repaired).toBe(false);
    expect(result?.checks).toEqual({
      documentNumber: "valid",
      birthDate: "valid",
      expiryDate: "valid",
      optionalData: "valid",
      composite: "valid",
    });

    const fields = Object.fromEntries((result?.fields ?? []).map(({ key, value }) => [key, value]));
    expect(fields["mrz.surname"]).toBe("ERIKSSON");
    expect(fields["mrz.given_names"]).toBe("ANNA MARIA");
    expect(fields["mrz.document_number"]).toBe("L898902C3");
    expect(fields["mrz.nationality"]).toBe("UTO");
    expect(fields["mrz.date_of_birth"]).toBe("1974-08-12");
    expect(fields["mrz.date_of_expiry"]).toBe("2012-04-15");
  });

  it("repairs one OCR-confused document-number character when the digit proves it", () => {
    const confused = specimenWithDocumentNumber("L8989O2C3", 6);
    const result = parseTd3(confused, NOW);

    expect(result?.checks).toEqual({
      documentNumber: "repaired",
      birthDate: "valid",
      expiryDate: "valid",
      optionalData: "valid",
      composite: "valid",
    });
    expect(result?.valid).toBe(true);
    expect(result?.repaired).toBe(true);
    expect(result?.fields.find((field) => field.key === "mrz.document_number")?.value).toBe("L898902C3");
  });

  it("rejects a corrupted check digit rather than guessing", () => {
    const corrupted = SPECIMEN.replace("L898902C36", "L898902C37");
    const result = parseTd3(corrupted, NOW);

    expect(result?.valid).toBe(false);
    expect(result?.fields).toEqual([]);
  });

  it("rejects an ambiguous repair instead of choosing between candidates", () => {
    // In this synthetic number, correcting either of the first two characters
    // yields the same check digit. The parser must reject both candidates.
    const value = "0O0000000";
    const current = calculateCheckDigit(value);
    expect(current).not.toBeNull();
    const expectedDigit = ((current ?? 0) + 8) % 10;
    const ambiguous = specimenWithDocumentNumber(value, expectedDigit);
    const result = parseTd3(ambiguous, NOW);

    expect(result?.valid).toBe(false);
    expect(result?.checks.documentNumber).toBe("invalid");
  });

  it("rejects an unsupported check-digit character", () => {
    const corrupted = SPECIMEN.replace("L898902C36", "L898902C3X");
    const result = parseTd3(corrupted, NOW);

    expect(result?.valid).toBe(false);
  });

  it("returns null for non-TD3 text and for partial lines", () => {
    expect(parseTd3("a passport with no machine-readable zone", NOW)).toBeNull();
    expect(parseTd3(`${SPECIMEN_LINE_1}\n${SPECIMEN_LINE_2.slice(0, 30)}`, NOW)).toBeNull();
  });

  it("marks all-filler optional data as not applicable when its check digit is zero", () => {
    // Specimen-only variant with the zero check digit for the all-filler field
    // and its corresponding composite digit.
    const line2 = "L898902C36UTO7408122F1204159" + "<<<<<<<<<<<<<<" + "08";
    const result = parseTd3(`${SPECIMEN_LINE_1}\n${line2}`, NOW);

    expect(result?.valid).toBe(true);
    expect(result?.checks.optionalData).toBe("not_applicable");
  });

  it("rejects all-filler optional data with a non-zero check digit", () => {
    const line2 = "L898902C36UTO7408122F1204159" + "<<<<<<<<<<<<<<" + "18";
    const result = parseTd3(`${SPECIMEN_LINE_1}\n${line2}`, NOW);

    expect(result?.valid).toBe(false);
    expect(result?.checks.optionalData).toBe("invalid");
  });
});
