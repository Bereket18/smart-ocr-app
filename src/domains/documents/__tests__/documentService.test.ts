import { describe, expect, it } from "vitest";

import type { SmartDocument } from "@/core/types/document";
import type {
  DocumentQuery,
  DocumentRepository,
} from "@/data/repositories/documentRepository";
import { testContext } from "@/test-utils/context";

import { DocumentService } from "../documentService";

/** In-memory repository so the service is tested without AsyncStorage/Firestore. */
class InMemoryRepository implements DocumentRepository {
  private readonly store = new Map<string, SmartDocument>();

  async list(query?: DocumentQuery): Promise<SmartDocument[]> {
    const items = [...this.store.values()];
    return query?.ownerId ? items.filter((doc) => doc.ownerId === query.ownerId) : items;
  }

  async get(id: string): Promise<SmartDocument | null> {
    return this.store.get(id) ?? null;
  }

  async save(document: SmartDocument): Promise<SmartDocument> {
    this.store.set(document.id, document);
    return document;
  }

  async remove(id: string): Promise<void> {
    this.store.delete(id);
  }

  async clear(): Promise<void> {
    this.store.clear();
  }
}

function makeService() {
  const repository = new InMemoryRepository();
  return { repository, service: new DocumentService(repository, testContext()) };
}

describe("DocumentService.ingest", () => {
  it("classifies, extracts the deadline and persists in one pass", async () => {
    const { repository, service } = makeService();

    const result = await service.ingest({
      ownerId: "user-1",
      text: "TAX INVOICE\nBill To: Acme Ltd\nDue date 2099-01-15",
    });

    expect(result.failed).toEqual([]);
    // MRZ opts out after the classifier identifies an invoice; boarding-pass runs
    // (any text) but finds no barcode. deadline-extractor then wins its match.
    expect(result.applied).toEqual([
      "classifier",
      "boarding-pass",
      "deadline-extractor",
    ]);
    expect(result.document.type).toBe("invoice");
    expect(result.document.expiresAt).toBe("2099-01-15");
    expect(result.document.status).toBe("ready");

    const stored = await repository.get(result.document.id);
    expect(stored).not.toBeNull();
    expect(stored?.expiresAt).toBe("2099-01-15");
    expect(stored?.ownerId).toBe("user-1");
  });

  it("keeps unknown documents usable instead of failing", async () => {
    const { service } = makeService();

    const result = await service.ingest({ ownerId: "user-2", text: "random words only" });

    expect(result.document.type).toBe("unknown");
    expect(result.document.expiresAt).toBeNull();
    expect(result.document.status).toBe("ready");
    expect(result.failed).toEqual([]);
  });

  it("stores the OCR text and image uri on the first page", async () => {
    const { service } = makeService();

    const result = await service.ingest({
      ownerId: "user-3",
      text: "RECEIPT total 10",
      imageUri: "file:///scan.jpg",
      language: "en",
    });

    expect(result.document.pages).toHaveLength(1);
    expect(result.document.pages[0]?.text).toBe("RECEIPT total 10");
    expect(result.document.pages[0]?.imageUri).toBe("file:///scan.jpg");
    expect(result.document.pages[0]?.language).toBe("en");
  });

  it("scopes stored documents to their owner", async () => {
    const { repository, service } = makeService();

    await service.ingest({ ownerId: "a", text: "TAX INVOICE" });
    await service.ingest({ ownerId: "b", text: "RECEIPT" });

    expect(await repository.list({ ownerId: "a" })).toHaveLength(1);
    expect(await repository.list({ ownerId: "b" })).toHaveLength(1);
    expect(await repository.list()).toHaveLength(2);
  });
});
