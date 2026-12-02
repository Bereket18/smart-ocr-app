import type { Processor } from "@/core/pipeline/types";
import type { DocumentType, SmartDocument } from "@/core/types/document";

interface Signal {
  type: DocumentType;
  weight: number;
  terms: string[];
}

const SIGNALS: Signal[] = [
  { type: "cheque", weight: 3, terms: ["cheque", "check no", "pay to the order", "micr"] },
  { type: "invoice", weight: 2, terms: ["invoice", "bill to", "tax invoice", "vat"] },
  { type: "receipt", weight: 2, terms: ["receipt", "cash", "change", "subtotal"] },
  { type: "passport", weight: 3, terms: ["passport", "p<", "mrz", "nationality"] },
  { type: "id_card", weight: 2, terms: ["id card", "identity", "date of birth", "id no"] },
  { type: "diploma", weight: 3, terms: ["diploma", "degree", "certificate", "university", "graduated"] },
  { type: "lease", weight: 2, terms: ["lease", "tenancy", "landlord", "tenant"] },
  { type: "contract", weight: 2, terms: ["agreement", "contract", "hereby", "party of the first part"] },
  {
    type: "bank_statement",
    weight: 2,
    terms: ["statement", "account number", "balance", "debit", "credit"],
  },
  { type: "form", weight: 1, terms: ["application", "please fill", "form no"] },
];

/** Score term hits; need at least weight 2 (one strong or two weak) to classify. */
export function classifyText(text: string): DocumentType {
  const haystack = text.toLowerCase();
  let best: DocumentType = "unknown";
  let bestScore = 0;

  for (const signal of SIGNALS) {
    let hits = 0;
    for (const term of signal.terms) {
      if (haystack.includes(term)) hits += 1;
    }
    const score = hits * signal.weight;
    if (score > bestScore) {
      bestScore = score;
      best = signal.type;
    }
  }

  return bestScore >= 2 ? best : "unknown";
}

/** Guesses document type from OCR text. Never overrides an explicit type. */
export const classifyProcessor: Processor = {
  id: "classifier",
  order: 20,
  supports: (document) => document.type === "unknown" && document.pages.some((p) => p.text.trim().length > 0),
  async run(document: SmartDocument): Promise<SmartDocument> {
    const text = document.pages.map((page) => page.text).join("\n");
    const type = classifyText(text);
    if (type === "unknown") return document;
    return { ...document, type, updatedAt: new Date().toISOString() };
  },
};
