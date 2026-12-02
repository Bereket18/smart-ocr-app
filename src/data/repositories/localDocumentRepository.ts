import AsyncStorage from "@react-native-async-storage/async-storage";

import { AppError } from "@/core/errors";
import type { SmartDocument } from "@/core/types/document";
import type { DocumentQuery, DocumentRepository } from "./documentRepository";

const DEFAULT_STORAGE_KEY = "smartocr.documents.v1";

function matchesSearch(doc: SmartDocument, needle: string): boolean {
  if (doc.title.toLowerCase().includes(needle)) return true;
  if (doc.tags.some((tag) => tag.toLowerCase().includes(needle))) return true;
  if (doc.pages.some((page) => page.text.toLowerCase().includes(needle))) return true;
  return doc.fields.some(
    (field) =>
      field.key.toLowerCase().includes(needle) ||
      field.value.toLowerCase().includes(needle),
  );
}

/**
 * AsyncStorage-backed implementation. Good enough for offline drafts and for
 * developing the pipeline before Firestore is wired in Milestone 1.
 */
export class LocalDocumentRepository implements DocumentRepository {
  constructor(private readonly storageKey: string = DEFAULT_STORAGE_KEY) {}

  private async readAll(): Promise<SmartDocument[]> {
    try {
      const raw = await AsyncStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed as SmartDocument[];
    } catch (error) {
      throw AppError.from(error, "STORAGE");
    }
  }

  private async writeAll(documents: SmartDocument[]): Promise<void> {
    try {
      await AsyncStorage.setItem(this.storageKey, JSON.stringify(documents));
    } catch (error) {
      throw AppError.from(error, "STORAGE");
    }
  }

  async list(query: DocumentQuery = {}): Promise<SmartDocument[]> {
    let documents = await this.readAll();

    const { ownerId, type, tag, folderId, search, limit } = query;
    if (ownerId) documents = documents.filter((doc) => doc.ownerId === ownerId);
    if (type) documents = documents.filter((doc) => doc.type === type);
    if (tag) documents = documents.filter((doc) => doc.tags.includes(tag));
    if (folderId) documents = documents.filter((doc) => doc.folderId === folderId);

    const needle = search?.trim().toLowerCase();
    if (needle) documents = documents.filter((doc) => matchesSearch(doc, needle));

    const sorted = [...documents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return typeof limit === "number" ? sorted.slice(0, Math.max(0, limit)) : sorted;
  }

  async get(id: string): Promise<SmartDocument | null> {
    const documents = await this.readAll();
    return documents.find((doc) => doc.id === id) ?? null;
  }

  async save(document: SmartDocument): Promise<SmartDocument> {
    const documents = await this.readAll();
    const next: SmartDocument = { ...document, updatedAt: new Date().toISOString() };

    const index = documents.findIndex((doc) => doc.id === next.id);
    if (index >= 0) {
      documents[index] = next;
    } else {
      documents.push(next);
    }

    await this.writeAll(documents);
    return next;
  }

  async remove(id: string): Promise<void> {
    const documents = await this.readAll();
    await this.writeAll(documents.filter((doc) => doc.id !== id));
  }

  async clear(ownerId?: string): Promise<void> {
    if (!ownerId) {
      await this.writeAll([]);
      return;
    }
    const documents = await this.readAll();
    await this.writeAll(documents.filter((doc) => doc.ownerId !== ownerId));
  }
}
