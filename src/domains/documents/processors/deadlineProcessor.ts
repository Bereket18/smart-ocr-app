import type { Processor } from "@/core/pipeline/types";
import type { SmartDocument } from "@/core/types/document";
import { extractDeadline } from "./deadlineParser";

/** Sets `document.expiresAt` from OCR text. Cheap, offline, no API calls. */
export const deadlineProcessor: Processor = {
  id: "deadline-extractor",
  order: 40,
  supports: (document) => document.pages.some((page) => page.text.trim().length > 0),
  async run(document: SmartDocument): Promise<SmartDocument> {
    const text = document.pages.map((page) => page.text).join("\n");
    const expiresAt = extractDeadline(text);
    if (!expiresAt || expiresAt === document.expiresAt) return document;
    return { ...document, expiresAt, updatedAt: new Date().toISOString() };
  },
};
