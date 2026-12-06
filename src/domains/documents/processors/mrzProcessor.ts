import type { Processor } from "@/core/pipeline/types";
import type { SmartDocument } from "@/core/types/document";
import { parseTd3 } from "./mrzParser";

const MRZ_FIELD_PREFIX = "mrz.";

/** Validates TD3 passport MRZ data and emits only non-sensitive check metadata. */
export const mrzProcessor: Processor = {
  id: "mrz-passport",
  order: 30,
  supports: (document) =>
    (document.type === "unknown" || document.type === "passport") &&
    document.pages.some((page) => page.text.trim().length > 0),
  async run(document: SmartDocument, context): Promise<SmartDocument> {
    const text = document.pages.map((page) => page.text).join("\n");
    const result = parseTd3(text);
    if (!result) return document;

    // Logs are intentionally limited to check status and repair state. Never
    // include the MRZ string, name, passport number, dates, or extracted fields.
    if (!result.valid) {
      context.log.warn("MRZ validation failed", { checks: result.checks });
      return document;
    }

    context.log.info("MRZ validation passed", {
      repaired: result.repaired,
      checks: result.checks,
    });

    const fields = document.fields.filter((field) => !field.key.startsWith(MRZ_FIELD_PREFIX));
    return {
      ...document,
      type: "passport",
      fields: [...fields, ...result.fields],
      updatedAt: new Date().toISOString(),
    };
  },
};
