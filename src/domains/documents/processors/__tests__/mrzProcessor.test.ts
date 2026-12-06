import { describe, expect, it, vi } from "vitest";

import { createEmptyDocument } from "@/core/types/document";
import { testContext } from "@/test-utils/context";
import { mrzProcessor } from "../mrzProcessor";

const SPECIMEN = [
  "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
  "L898902C36UTO7408122F1204159ZE184226B<<<<<10",
].join("\n");

describe("mrzProcessor", () => {
  it("supports unknown/passport documents with OCR text, but not other explicit types", () => {
    const unknown = {
      ...createEmptyDocument({ ownerId: "specimen-owner" }),
      pages: [{ index: 0, imageUri: "", remoteUrl: null, text: SPECIMEN, language: "und" }],
    };
    const invoice = { ...unknown, type: "invoice" as const };

    expect(mrzProcessor.supports?.(unknown)).toBe(true);
    expect(mrzProcessor.supports?.({ ...unknown, type: "passport" })).toBe(true);
    expect(mrzProcessor.supports?.(invoice)).toBe(false);
  });

  it("adds extracted fields and classifies only a validated specimen as passport", async () => {
    const base = createEmptyDocument({ ownerId: "specimen-owner" });
    const document = {
      ...base,
      pages: [{ index: 0, imageUri: "", remoteUrl: null, text: SPECIMEN, language: "und" }],
    };

    const result = await mrzProcessor.run(document, testContext());

    expect(result.type).toBe("passport");
    expect(result.fields.map((field) => field.key)).toContain("mrz.document_number");
    expect(result.fields.find((field) => field.key === "mrz.surname")?.value).toBe("ERIKSSON");
  });

  it("does not change document fields on invalid checks", async () => {
    const base = createEmptyDocument({ ownerId: "specimen-owner" });
    const invalid = SPECIMEN.replace("L898902C36", "L898902C37");
    const document = {
      ...base,
      pages: [{ index: 0, imageUri: "", remoteUrl: null, text: invalid, language: "und" }],
    };

    const result = await mrzProcessor.run(document, testContext());

    expect(result.type).toBe("unknown");
    expect(result.fields).toEqual([]);
  });

  it("logs check status only; it never logs specimen PII or the raw MRZ", async () => {
    const base = createEmptyDocument({ ownerId: "specimen-owner" });
    const document = {
      ...base,
      pages: [{ index: 0, imageUri: "", remoteUrl: null, text: SPECIMEN, language: "und" }],
    };
    const info = vi.fn();
    const warn = vi.fn();
    const context = {
      ...testContext(),
      log: { ...testContext().log, info, warn },
    };

    await mrzProcessor.run(document, context);

    const serialized = JSON.stringify([...info.mock.calls, ...warn.mock.calls]);
    expect(serialized).not.toContain(SPECIMEN);
    expect(serialized).not.toContain("ERIKSSON");
    expect(serialized).not.toContain("L898902C3");
    expect(serialized).toContain("documentNumber");
  });
});
