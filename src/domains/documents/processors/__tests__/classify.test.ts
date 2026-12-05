import { describe, expect, it } from "vitest";

import { createEmptyDocument } from "@/core/types/document";

import { classifyProcessor, classifyText } from "../classifyProcessor";

function withText(document: ReturnType<typeof createEmptyDocument>, text: string) {
  return {
    ...document,
    pages: [{ index: 0, imageUri: "", remoteUrl: null, text, language: "en" }],
  };
}

describe("classifyText", () => {
  it.each([
    ["TAX INVOICE\nBill To: Acme Ltd\nVAT 15%", "invoice"],
    ["PAY TO THE ORDER OF Bereket\nCheque No 004512", "cheque"],
    ["PASSPORT\nP<ETHASRESS<<BEREKET", "passport"],
    ["UNIVERSITY DIPLOMA\nThis certifies the degree of", "diploma"],
    ["RECEIPT\nSUBTOTAL 120.00\nCASH 150.00\nCHANGE 30.00", "receipt"],
    ["LEASE AGREEMENT\nLandlord: X\nTenant: Y", "lease"],
    ["BANK STATEMENT\nAccount Number 123\nDebit / Credit", "bank_statement"],
    ["ID CARD\nDate of Birth 01/01/2000", "id_card"],
  ])("classifies %s", (text, expected) => {
    expect(classifyText(text)).toBe(expected);
  });

  it("is case insensitive", () => {
    expect(classifyText("tax invoice")).toBe(classifyText("TAX INVOICE"));
  });

  it("returns unknown when there is no signal", () => {
    expect(classifyText("just some random words")).toBe("unknown");
    expect(classifyText("")).toBe("unknown");
  });
});

describe("classifyProcessor", () => {
  it("only claims documents of unknown type", () => {
    const unknown = withText(createEmptyDocument({ ownerId: "u1" }), "TAX INVOICE");
    const cheque = withText(createEmptyDocument({ ownerId: "u1", type: "cheque" }), "TAX INVOICE");
    expect(classifyProcessor.supports?.(unknown)).toBe(true);
    expect(classifyProcessor.supports?.(cheque)).toBe(false);
  });

  it("skips documents with no OCR text", () => {
    const empty = createEmptyDocument({ ownerId: "u1" });
    expect(classifyProcessor.supports?.(empty)).toBe(false);
  });

  it("sets the detected type without touching the owner", async () => {
    const base = createEmptyDocument({ ownerId: "u1" });
    const document = {
      ...base,
      pages: [{ index: 0, imageUri: "", remoteUrl: null, text: "TAX INVOICE", language: "en" }],
    };

    const result = await classifyProcessor.run(document, {} as never);

    expect(result.type).toBe("invoice");
    expect(result.ownerId).toBe("u1");
    expect(result.id).toBe(base.id);
  });
});
