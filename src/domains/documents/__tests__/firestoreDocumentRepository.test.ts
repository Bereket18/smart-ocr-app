import { describe, expect, it } from "vitest";

import type { Scan } from "@/types";
import { FirestoreDocumentRepository } from "../documentRepositoryImpl"
import type { ScanGateway } from "../scansGateway";
import { scanToDocument } from "../mappers";

function scan(id: string, overrides: Partial<Scan> = {}): Scan {
  return {
    id,
    imageUri: "",
    imageUrl: `https://cdn/${id}.jpg`,
    extractedText: `text of ${id}`,
    editedText: `text of ${id}`,
    language: "en",
    summary: null,
    translation: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    pageCount: 1,
    tags: [],
    folderId: null,
    synced: true,
    ...overrides,
  };
}

class FakeGateway implements ScanGateway {
  readonly scans = new Map<string, Scan>();
  readonly deleted: string[] = [];

  constructor(initial: Scan[] = []) {
    for (const item of initial) this.scans.set(item.id, item);
  }

  async listScans(): Promise<Scan[]> {
    return [...this.scans.values()];
  }

  async uploadImage(_userId: string, scanId: string): Promise<string> {
    return `https://cdn/${scanId}.jpg`;
  }

  async putScan(_userId: string, item: Scan, imageUrl: string): Promise<void> {
    this.scans.set(item.id, { ...item, imageUrl, synced: true });
  }

  async deleteScan(_userId: string, item: Scan): Promise<void> {
    this.scans.delete(item.id);
    this.deleted.push(item.id);
  }
}

describe("FirestoreDocumentRepository", () => {
  it("returns documents newest first", async () => {
    const gateway = new FakeGateway([
      scan("old", { createdAt: "2026-01-01T00:00:00.000Z" }),
      scan("new", { createdAt: "2026-12-01T00:00:00.000Z" }),
    ]);
    const repository = new FirestoreDocumentRepository("uid-1", gateway);

    const documents = await repository.list();

    expect(documents.map((d) => d.id)).toEqual(["new", "old"]);
    expect(documents[0]?.ownerId).toBe("uid-1");
  });

  it("filters by search, tag and folder", async () => {
    const gateway = new FakeGateway([
      scan("a", { editedText: "invoice for rent", tags: ["home"], folderId: "f1" }),
      scan("b", { editedText: "passport copy", tags: ["id"], folderId: "f2" }),
    ]);
    const repository = new FirestoreDocumentRepository("uid-1", gateway);

    expect((await repository.list({ search: "RENT" })).map((d) => d.id)).toEqual(["a"]);
    expect((await repository.list({ tag: "id" })).map((d) => d.id)).toEqual(["b"]);
    expect((await repository.list({ folderId: "f1" })).map((d) => d.id)).toEqual(["a"]);
  });

  it("saves a document under its own id", async () => {
    const gateway = new FakeGateway();
    const repository = new FirestoreDocumentRepository("uid-1", gateway);
    const document = scanToDocument(scan("scan-42"), "uid-1");

    const saved = await repository.save(document);

    expect(saved.id).toBe("scan-42");
    expect(gateway.scans.get("scan-42")).toBeDefined();
    expect(gateway.scans.get("scan-42")?.synced).toBe(true);
  });

  it("removes an existing document and is a no-op for a missing one", async () => {
    const gateway = new FakeGateway([scan("a")]);
    const repository = new FirestoreDocumentRepository("uid-1", gateway);

    await repository.remove("a");
    await repository.remove("missing");

    expect(gateway.deleted).toEqual(["a"]);
    expect(gateway.scans.size).toBe(0);
  });

  it("gets a document by id", async () => {
    const gateway = new FakeGateway([scan("a")]);
    const repository = new FirestoreDocumentRepository("uid-1", gateway);

    expect((await repository.get("a"))?.id).toBe("a");
    expect(await repository.get("nope")).toBeNull();
  });
});
