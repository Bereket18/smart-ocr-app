import type { Scan } from "@/types";
import { classifyText } from "@/domains/documents/processors/classifyProcessor";
import { parseTd3 } from "@/domains/documents/processors/mrzParser";

/** Conservative client-side guard: false negatives must not make passports sync by default. */
export function isSensitiveScan(scan: Scan): boolean {
  const text = `${scan.extractedText}\n${scan.editedText}`;
  const type = classifyText(text);
  if (type === "passport" || type === "id_card") return true;
  if (parseTd3(text)) return true;

  // Catch common headings even when the classifier lacks enough supporting terms.
  return /\b(passport|identity\s+card|id\s+card|national\s+id)\b/i.test(text);
}
