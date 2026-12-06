import { DOCUMENT_SCHEMA_VERSION, type SmartDocument } from "@/core/types/document";
import type { Scan } from "@/types/index";

function deriveTitle(text: string): string {
  const line = text
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  return line ? line.slice(0, 60) : "Untitled document";
}

/**
 * Legacy `Scan` (flat) -> new `SmartDocument` (pages/fields/audit).
 * Used during the strangler migration so old history keeps working.
 */
export function scanToDocument(scan: Scan, ownerId: string): SmartDocument {
  const text = scan.editedText || scan.extractedText;
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: scan.id,
    ownerId,
    type: "unknown",
    title: deriveTitle(text),
    pages:
      scan.imageUri || text
        ? [
            {
              index: 0,
              imageUri: scan.imageUri,
              remoteUrl: scan.imageUrl || null,
              // `text` is the live text; raw OCR survives in `originalText`
              // so a round-trip through the domain model cannot revert edits.
              text,
              originalText: scan.extractedText || text,
              language: scan.language,
            },
          ]
        : [],
    pageCount: scan.pageCount,
    fields: [],
    tags: scan.tags,
    folderId: scan.folderId,
    status: scan.synced ? "ready" : "draft",
    summary: scan.summary,
    translation: scan.translation
      ? { language: "und", text: scan.translation, createdAt: scan.createdAt }
      : null,
    expiresAt: null,
    createdAt: scan.createdAt,
    updatedAt: scan.createdAt,
    synced: scan.synced,
    audit: [{ at: scan.createdAt, action: "created", actor: ownerId }],
  };
}

/** New `SmartDocument` -> legacy `Scan`, for screens not yet migrated. */
export function documentToScan(document: SmartDocument): Scan {
  const first = document.pages[0];
  return {
    id: document.id,
    imageUri: first?.imageUri ?? "",
    imageUrl: first?.remoteUrl ?? "",
    extractedText: first?.originalText ?? first?.text ?? "",
    editedText: document.pages.map((page) => page.text).join("\n\n") || (first?.text ?? ""),
    language: first?.language ?? "und",
    summary: document.summary,
    translation: document.translation?.text ?? null,
    createdAt: document.createdAt,
    pageCount: document.pageCount ?? Math.max(1, document.pages.length),
    tags: document.tags,
    folderId: document.folderId,
    synced: document.synced,
  };
}
