import { describe, expect, it } from "vitest";

import { createEmptyDocument, type SmartDocument } from "@/core/types/document";
import { testContext } from "@/test-utils/context";
import { boardingPassProcessor } from "../boardingPassProcessor";

function bcbp(): string {
  const name = "ERIKSSON/ANNA".padEnd(20, " ").slice(0, 20);
  const value =
    "M1" + name + "E" + "ABC123 " + "ADD" + "LON" + "ET " + "00712" + "359" + "Y" + "012A" + "00001" + "1" + "00";
  return value.padEnd(60, " ").slice(0, 60);
}

function document(text: string): SmartDocument {
  const base = createEmptyDocument({ ownerId: "specimen-owner" });
  return {
    ...base,
    pages: [{ index: 0, imageUri: "", remoteUrl: null, text, language: "en" }],
  };
}

describe("boardingPassProcessor", () => {
  it("opts in only for documents with text", () => {
    expect(boardingPassProcessor.supports?.(document(bcbp()))).toBe(true);
    expect(boardingPassProcessor.supports?.(document("   "))).toBe(false);
  });

  it("extracts boarding_pass fields and classifies an unknown doc", async () => {
    const result = await boardingPassProcessor.run(
      document(`Scan result:\n${bcbp()}\n`),
      testContext(),
    );

    expect(result.type).toBe("boarding_pass");
    const fields = Object.fromEntries(result.fields.map((field) => [field.key, field.value]));
    expect(fields["boarding_pass.surname"]).toBe("ERIKSSON");
    expect(fields["boarding_pass.given_names"]).toBe("ANNA");
    expect(fields["boarding_pass.from"]).toBe("ADD");
    expect(fields["boarding_pass.to"]).toBe("LON");
    expect(fields["boarding_pass.flight_number"]).toBe("00712");
    expect(fields["boarding_pass.travel_date"]).toMatch(/-12-25$/);
  });

  it("does not touch a document without a boarding pass", async () => {
    const before = document("just an ordinary invoice, no barcode here");
    const result = await boardingPassProcessor.run(before, testContext());

    expect(result).toBe(before);
  });
});
