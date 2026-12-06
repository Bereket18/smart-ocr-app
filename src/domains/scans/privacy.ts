import { classifyText } from "@/domains/documents/processors/classifyProcessor";
import { parseTd3 } from "@/domains/documents/processors/mrzParser";
import type { Scan } from "@/types";

/**
 * Document types that must not leave the device without explicit consent:
 * identity documents and financial instruments. Cheques and bank statements
 * carry account data, so they are treated like IDs rather than silently
 * uploaded.
 */
function isSensitiveType(type: string): boolean {
  return (
    type === "passport" ||
    type === "id_card" ||
    type === "cheque" ||
    type === "bank_statement"
  );
}

/**
 * Conservative client-side guard: false negatives must not let sensitive data
 * sync by default. Used for cloud persistence and for cloud AI/translate calls.
 */
export function isSensitiveText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  if (isSensitiveType(classifyText(trimmed))) return true;
  if (parseTd3(trimmed)) return true;

  // Catch common headings even when the classifier lacks enough supporting terms.
  return /\b(passport|identity\s+card|id\s+card|national\s+id|cheque|check\s+no|pay\s+to\s+the\s+order|account\s+number|bank\s+statement)\b/i.test(
    trimmed,
  );
}

export function isSensitiveScan(scan: Scan): boolean {
  return isSensitiveText(`${scan.extractedText}\n${scan.editedText}`);
}
