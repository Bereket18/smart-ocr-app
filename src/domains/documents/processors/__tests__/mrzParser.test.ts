import { describe, expect, it } from "vitest";

import { calculateCheckDigit, parseTd3, resolveTd3Date } from "../mrzParser";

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

/** Rebuilds a fully self-consistent specimen line 2 with different dates. */
function specimenWithDates(birthDate: string, expiryDate: string): string {
  const documentNumber = "L898902C3";
  const nationality = "UTO";
  const sex = "F";
  const optionalData = "ZE184226B<<<<<";

  const documentDigit = calculateCheckDigit(documentNumber);
  const birthDigit = calculateCheckDigit(birthDate);
  const expiryDigit = calculateCheckDigit(expiryDate);
  const optionalDigit = calculateCheckDigit(optionalData);
  if (
    documentDigit === null ||
    birthDigit === null ||
    expiryDigit === null ||
    optionalDigit === null
  ) {
    throw new Error("Invalid specimen fixture");
  }

  // The composite digit excludes nationality and sex.
  const compositeInput =
    documentNumber +
    documentDigit +
    birthDate +
    birthDigit +
    expiryDate +
    expiryDigit +
    optionalData +
    optionalDigit;
  const composite = calculateCheckDigit(compositeInput);
  if (composite === null) throw new Error("Invalid specimen fixture");

  const line2 =
    documentNumber +
    documentDigit +
    nationality +
    birthDate +
    birthDigit +
    sex +
    expiryDate +
    expiryDigit +
    optionalData +
    optionalDigit +
    composite;

  return `${SPECIMEN_LINE_1}\n${line2}`;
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

// One named case per failure mode seen in the field. All vectors are synthetic
// specimens; no real passport data appears here or in logs.
describe("MRZ regression cases", () => {
  it("rejects a wrong document-number check digit", () => {
    const wrongDigit = SPECIMEN.replace("L898902C36", "L898902C37");
    const result = parseTd3(wrongDigit, NOW);

    expect(result?.valid).toBe(false);
    expect(result?.checks.documentNumber).toBe("invalid");
    expect(result?.fields).toEqual([]);
  });

  it("rejects an ambiguous single-character repair", () => {
    // Four different one-character corrections of "0O0000000" satisfy the
    // target digit, so the parser must not pick one.
    const result = parseTd3(specimenWithDocumentNumber("0O0000000", 0), NOW);

    expect(result?.valid).toBe(false);
    expect(result?.checks.documentNumber).toBe("invalid");
  });

  it("rejects malformed MRZ line lengths", () => {
    const shortLine = SPECIMEN_LINE_1.slice(0, 43);
    const longLine = `${SPECIMEN_LINE_2}0`;

    expect(parseTd3(`${shortLine}\n${SPECIMEN_LINE_2}`, NOW)).toBeNull();
    expect(parseTd3(`${SPECIMEN_LINE_1}\n${longLine}`, NOW)).toBeNull();
  });

  it("tolerates OCR whitespace and case noise around valid lines", () => {
    const noisyLine = (line: string) =>
      line
        .toLowerCase()
        .split("")
        .join(" ");

    const noisy = [
      "united kingdom passport scan",
      noisyLine(SPECIMEN_LINE_1),
      noisyLine(SPECIMEN_LINE_2),
      "end of scan",
    ].join("\n");
    const result = parseTd3(noisy, NOW);

    expect(result?.valid).toBe(true);
    expect(result?.repaired).toBe(false);
    expect(
      result?.fields.find((field) => field.key === "mrz.document_number")?.value,
    ).toBe("L898902C3");
  });

  it("rejects a corrupted composite check digit even when every field passes", () => {
    const corrupted = `${SPECIMEN.slice(0, -1)}9`;
    const result = parseTd3(corrupted, NOW);

    expect(result?.checks.documentNumber).toBe("valid");
    expect(result?.checks.birthDate).toBe("valid");
    expect(result?.checks.expiryDate).toBe("valid");
    expect(result?.checks.composite).toBe("invalid");
    expect(result?.valid).toBe(false);
    expect(result?.fields).toEqual([]);
  });

  it("pivots two-digit years by document context", () => {
    expect(resolveTd3Date("740812", "birth", NOW)).toBe("1974-08-12");
    // A birth date in the future cannot belong to this century.
    expect(resolveTd3Date("270101", "birth", NOW)).toBe("1927-01-01");
    expect(resolveTd3Date("120415", "expiry", NOW)).toBe("2012-04-15");
    // More than 20 years ahead is read as the previous century.
    expect(resolveTd3Date("500101", "expiry", NOW)).toBe("1950-01-01");
    expect(resolveTd3Date("300101", "expiry", NOW)).toBe("2030-01-01");

    const parsed = parseTd3(specimenWithDates("270101", "120415"), NOW);
    expect(parsed?.valid).toBe(true);
    expect(
      parsed?.fields.find((field) => field.key === "mrz.date_of_birth")?.value,
    ).toBe("1927-01-01");
  });
});
