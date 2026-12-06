import { describe, expect, it } from "vitest";

import type { Scan } from "@/types";
import { documentToScan, scanToDocument } from "../mappers";

const base: Scan = {
  id: "scan-1",
  imageUri: "file:///a.jpg",
  imageUrl: "https://cdn/a.jpg",
  extractedText: "raw ocr text",
  editedText: "user corrected text",
  language: "en",
  summary: "a summary",
  translation: "translated",
  createdAt: "2026-11-01T10:00:00.000Z",
  pageCount: 3,
  tags: ["bank", "2026"],
  folderId: "folder-1",
  synced: true,
};

describe("scan <-> document mapping", () => {
  it("survives a round trip without losing user edits", () => {
    const document = scanToDocument(base, "uid-1");
    const back = documentToScan(document);

    expect(back.editedText).toBe("user corrected text");
    expect(back.extractedText).toBe("raw ocr text");
  });

  it("preserves the fields History renders", () => {
    const back = documentToScan(scanToDocument(base, "uid-1"));

    expect(back.id).toBe(base.id);
    expect(back.imageUri).toBe(base.imageUri);
    expect(back.imageUrl).toBe(base.imageUrl);
    expect(back.language).toBe(base.language);
    expect(back.summary).toBe(base.summary);
    expect(back.translation).toBe(base.translation);
    expect(back.createdAt).toBe(base.createdAt);
    expect(back.pageCount).toBe(3);
    expect(back.tags).toEqual(base.tags);
    expect(back.folderId).toBe(base.folderId);
    expect(back.synced).toBe(true);
  });

  it("keeps the document scoped to its owner", () => {
    const document = scanToDocument(base, "uid-1");
    expect(document.ownerId).toBe("uid-1");
  });

  it("marks unsynced scans as drafts", () => {
    const document = scanToDocument({ ...base, synced: false }, "uid-1");
    expect(document.status).toBe("draft");
  });

  it("handles a scan with no image and no text", () => {
    const empty = scanToDocument(
      { ...base, imageUri: "", imageUrl: "", extractedText: "", editedText: "" },
      "uid-1",
    );

    expect(empty.pages).toEqual([]);
    expect(documentToScan(empty).editedText).toBe("");
    expect(documentToScan(empty).extractedText).toBe("");
  });
});
