/**
 * The extensible document model. One shape serves every domain; specific
 * extractions live in `fields[]` and per-type handlers, not new interfaces.
 */

export const DOCUMENT_SCHEMA_VERSION = 1;

export type DocumentType =
  | "unknown"
  | "invoice"
  | "receipt"
  | "cheque"
  | "passport"
  | "id_card"
  | "diploma"
  | "lease"
  | "contract"
  | "bank_statement"
  | "boarding_pass"
  | "form";

export type DocumentStatus = "draft" | "processing" | "ready" | "failed";

/** Normalised 0..1 coordinates so overlays scale to any screen size. */
export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FieldSource = "ocr" | "llm" | "regex" | "user";

export interface ExtractedField {
  key: string;
  value: string;
  /** 0..1; 1 = user-confirmed. */
  confidence: number;
  source: FieldSource;
  pageIndex?: number;
  boundingBox?: BoundingBox;
}

export interface DocumentPage {
  index: number;
  imageUri: string;
  remoteUrl: string | null;
  /** Current text — i.e. after user edits. */
  text: string;
  /** Raw OCR output, kept so edits are reversible and never lost. */
  originalText?: string;
  language: string;
  width?: number;
  height?: number;
}

export interface TranslationRecord {
  language: string;
  text: string;
  createdAt: string;
}

export interface DocumentAuditEntry {
  at: string;
  action:
    | "created"
    | "edited"
    | "summarized"
    | "translated"
    | "signed"
    | "verified"
    | "exported"
    | "deleted";
  actor: string;
  note?: string;
}

export interface SmartDocument {
  schemaVersion: number;
  id: string;
  ownerId: string;
  type: DocumentType;
  title: string;
  pages: DocumentPage[];
  fields: ExtractedField[];
  tags: string[];
  folderId: string | null;
  status: DocumentStatus;
  summary: string | null;
  translation: TranslationRecord | null;
  /** Derived deadline/expiry (ISO), used for reminders. */
  expiresAt: string | null;
  /**
   * Legacy compatibility: mirrors `Scan.pageCount` while History still renders
   * scans. Remove once every screen reads documents directly.
   */
  pageCount?: number;
  createdAt: string;
  updatedAt: string;
  synced: boolean;
  audit: DocumentAuditEntry[];
}

function generateLocalId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyDocument(params: {
  ownerId: string;
  title?: string;
  type?: DocumentType;
}): SmartDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: generateLocalId(),
    ownerId: params.ownerId,
    type: params.type ?? "unknown",
    title: params.title ?? "Untitled document",
    pages: [],
    fields: [],
    tags: [],
    folderId: null,
    status: "draft",
    summary: null,
    translation: null,
    expiresAt: null,
    createdAt: now,
    updatedAt: now,
    synced: false,
    audit: [{ at: now, action: "created", actor: params.ownerId }],
  };
}

export function appendAudit(
  doc: SmartDocument,
  action: DocumentAuditEntry["action"],
  actor: string,
  note?: string,
): SmartDocument {
  return {
    ...doc,
    updatedAt: new Date().toISOString(),
    audit: [
      ...doc.audit,
      { at: new Date().toISOString(), action, actor, ...(note ? { note } : {}) },
    ],
  };
}
