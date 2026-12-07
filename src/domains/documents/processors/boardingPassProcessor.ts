import { parseBcbp, type BoardingPass } from "@/domains/barcode/bcbp";
import type { Processor } from "@/core/pipeline/types";
import type { ExtractedField, SmartDocument } from "@/core/types/document";

const PREFIX = "boarding_pass.";

/** Finds the first line that is a valid BCBP mandatory part. */
function findBcbp(text: string, now: Date): BoardingPass | null {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length < 60) continue;
    const parsed = parseBcbp(line, now);
    if (parsed) return parsed;
  }
  return null;
}

function fieldsFrom(bp: BoardingPass): ExtractedField[] {
  const field = (key: string, value: string): ExtractedField => ({
    key: `${PREFIX}${key}`,
    value,
    confidence: 0.95,
    source: "regex",
    pageIndex: 0,
  });

  return [
    field("passenger_name", bp.passengerName),
    field("surname", bp.surname),
    field("given_names", bp.givenNames),
    field("from", bp.from),
    field("to", bp.to),
    field("carrier", bp.carrier),
    field("flight_number", bp.flightNumber),
    field("travel_date", bp.travelDate ?? ""),
    field("seat", bp.seat),
    field("pnr", bp.pnr),
    field("sequence", bp.sequence),
  ].filter((entry) => entry.value.length > 0);
}

/**
 * Detects an IATA BCBP boarding pass in OCR text (the barcode payload once the
 * camera can decode it) and emits `boarding_pass.*` fields. Pure/offline.
 */
export const boardingPassProcessor: Processor = {
  id: "boarding-pass",
  order: 35,
  supports: (document) =>
    document.pages.some((page) => page.text.trim().length > 0),
  async run(document: SmartDocument): Promise<SmartDocument> {
    const text = document.pages.map((page) => page.text).join("\n");
    const boardingPass = findBcbp(text, new Date());
    if (!boardingPass) return document;

    const kept = document.fields.filter((field) => !field.key.startsWith(PREFIX));
    return {
      ...document,
      type: document.type === "unknown" ? "boarding_pass" : document.type,
      fields: [...kept, ...fieldsFrom(boardingPass)],
      updatedAt: new Date().toISOString(),
    };
  },
};
