import type { SmartDocument } from "@/core/types/document";
import type { DocumentQuery, DocumentRepository } from "@/data/repositories/documentRepository";
import { persistScan, type UploadProgress } from "@/domains/scans/persist";
import { documentToScan, scanToDocument } from "./mappers";
import type { ScanGateway } from "./scansGateway";

/**
 * Firestore is the system of record. Documents live in the existing
 * `users/{uid}/scans` collection under the scan's own id, so there is no data
 * migration — this is a typed view over what the app already writes.
 *
 * Pure with respect to Firebase: it only talks to a `ScanGateway`, which is
 * what makes it unit-testable.
 */
export class FirestoreDocumentRepository implements DocumentRepository {
  constructor(
    private readonly ownerId: string,
    private readonly gateway: ScanGateway,
  ) {}

  async list(query?: DocumentQuery): Promise<SmartDocument[]> {
    const scans = await this.gateway.listScans(this.ownerId);

    return this.filter(
      scans.map((scan) => scanToDocument(scan, this.ownerId)),
      query,
    ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async get(id: string): Promise<SmartDocument | null> {
    const documents = await this.list();
    return documents.find((document) => document.id === id) ?? null;
  }

  async save(document: SmartDocument, onProgress?: UploadProgress): Promise<SmartDocument> {
    const saved = await persistScan(
      this.gateway,
      this.ownerId,
      documentToScan(document),
      onProgress,
    );
    return scanToDocument(saved, this.ownerId);
  }

  async remove(id: string): Promise<void> {
    const document = await this.get(id);
    if (!document) return;
    await this.gateway.deleteScan(this.ownerId, documentToScan(document));
  }

  async clear(): Promise<void> {
    for (const document of await this.list()) {
      await this.remove(document.id);
    }
  }

  private filter(documents: SmartDocument[], query?: DocumentQuery): SmartDocument[] {
    if (!query) return documents;

    return documents.filter((document) => {
      if (query.ownerId && document.ownerId !== query.ownerId) return false;
      if (query.type && document.type !== query.type) return false;
      if (query.folderId && document.folderId !== query.folderId) return false;
      if (query.tag && !document.tags.includes(query.tag)) return false;

      if (query.search) {
        const needle = query.search.toLowerCase();
        const haystack = [
          document.title,
          ...document.tags,
          ...document.pages.map((page) => page.text),
          ...document.fields.map((field) => `${field.key} ${field.value}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }
}
