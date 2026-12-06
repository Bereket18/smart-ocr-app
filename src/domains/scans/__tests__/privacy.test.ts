import { describe, expect, it } from "vitest";

import type { Scan } from "@/types";
import { isSensitiveScan, isSensitiveText } from "../privacy";

// Synthetic ICAO specimen only — never real passport data.
const MRZ = [
  "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
  "L898902C36UTO7408122F1204159ZE184226B<<<<<10",
].join("\n");

function scan(text: string): Scan {
  return {
    id: "s1",
    imageUri: "",
    imageUrl: "",
    extractedText: text,
    editedText: text,
    language: "en",
    summary: null,
    translation: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    pageCount: 1,
    tags: [],
    folderId: null,
    synced: false,
  };
}

describe("isSensitiveText", () => {
  it("flags passport MRZ text", () => {
    expect(isSensitiveText(MRZ)).toBe(true);
  });

  it("flags national / identity cards", () => {
    expect(isSensitiveText("NATIONAL ID CARD")).toBe(true);
    expect(isSensitiveText("Identity card holder: A. Example")).toBe(true);
  });

  it("flags cheques and bank statements", () => {
    expect(isSensitiveText("CHEQUE  pay to the order of J Doe")).toBe(true);
    expect(isSensitiveText("MICR check no 001234")).toBe(true);
    expect(isSensitiveText("Bank statement account number 12345678")).toBe(true);
  });

  it("does not flag ordinary documents", () => {
    expect(isSensitiveText("Invoice for office rent, due 2026-01-01")).toBe(false);
    expect(isSensitiveText("Meeting notes about the product roadmap")).toBe(false);
    expect(isSensitiveText("")).toBe(false);
    expect(isSensitiveText("   ")).toBe(false);
  });
});

describe("isSensitiveScan", () => {
  it("checks both original and edited text", () => {
    expect(isSensitiveScan(scan(MRZ))).toBe(true);
    expect(
      isSensitiveScan({ ...scan("ordinary invoice"), editedText: "passport" }),
    ).toBe(true);
  });
});
