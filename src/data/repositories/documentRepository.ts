import type { DocumentType, SmartDocument } from "@/core/types/document";

export interface DocumentQuery {
  ownerId?: string;
  type?: DocumentType;
  tag?: string;
  folderId?: string;
  /** Case-insensitive substring over title, page text, fields and tags. */
  search?: string;
  limit?: number;
}

/**
 * Storage boundary. UI and domains depend on this interface only, so the
 * implementation (local cache, Firestore, offline-first) can be swapped.
 */
export interface DocumentRepository {
  list(query?: DocumentQuery): Promise<SmartDocument[]>;
  get(id: string): Promise<SmartDocument | null>;
  save(document: SmartDocument): Promise<SmartDocument>;
  remove(id: string): Promise<void>;
  clear(ownerId?: string): Promise<void>;
}
