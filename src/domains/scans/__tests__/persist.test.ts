import { describe, expect, it, vi } from "vitest";

import type { Scan } from "@/types";
import { persistScan, type ScanRemote } from "../persist";

function scan(overrides: Partial<Scan> = {}): Scan {
  return {
    id: "scan-1",
    imageUri: "file:///photo.jpg",
    imageUrl: "",
    extractedText: "text",
    editedText: "text",
    language: "en",
    summary: null,
    translation: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    pageCount: 1,
    tags: [],
    folderId: null,
    synced: false,
    ...overrides,
  };
}

function fakeRemote() {
  const uploadImage = vi.fn(async () => "https://cdn.example/scan-1.jpg");
  const putScan = vi.fn(async () => undefined);
  const deleteScan = vi.fn(async () => undefined);
  const remote: ScanRemote = { uploadImage, putScan, deleteScan };
  return { remote, uploadImage, putScan, deleteScan };
}

describe("persistScan", () => {
  it("uploads the image, then writes the document under the scan's own id", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();
    const input = scan();

    const saved = await persistScan(remote, "uid-1", input);

    expect(uploadImage).toHaveBeenCalledWith("uid-1", "scan-1", "file:///photo.jpg");
    // The id that becomes the Firestore doc id is the scan's id, not a new one.
    expect(putScan).toHaveBeenCalledWith("uid-1", expect.objectContaining({ id: "scan-1" }), "https://cdn.example/scan-1.jpg");
    expect(saved.id).toBe("scan-1");
    expect(saved.imageUrl).toBe("https://cdn.example/scan-1.jpg");
    expect(saved.synced).toBe(true);
  });

  it("skips the upload when the scan already has a remote url", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();

    await persistScan(remote, "uid-1", scan({ imageUrl: "https://cdn.example/existing.jpg" }));

    expect(uploadImage).not.toHaveBeenCalled();
    expect(putScan).toHaveBeenCalledWith(
      "uid-1",
      expect.anything(),
      "https://cdn.example/existing.jpg",
    );
  });

  it("skips the upload when there is no local image either", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();

    await persistScan(remote, "uid-1", scan({ imageUri: "", imageUrl: "" }));

    expect(uploadImage).not.toHaveBeenCalled();
    expect(putScan).toHaveBeenCalledWith("uid-1", expect.anything(), "");
  });

  it("reports progress from 0 to 1", async () => {
    const { remote } = fakeRemote();
    const progress: number[] = [];

    await persistScan(remote, "uid-1", scan(), (value) => progress.push(value));

    expect(progress).toEqual([0, 0.8, 1]);
  });

  it("propagates upload failure so the caller can queue offline", async () => {
    const { remote, putScan } = fakeRemote();
    vi.mocked(remote.uploadImage).mockRejectedValueOnce(new Error("network down"));

    await expect(persistScan(remote, "uid-1", scan())).rejects.toThrow("network down");
    expect(putScan).not.toHaveBeenCalled();
  });

  it("propagates write failure", async () => {
    const { remote, putScan } = fakeRemote();
    putScan.mockRejectedValueOnce(new Error("permission-denied"));

    await expect(persistScan(remote, "uid-1", scan())).rejects.toThrow("permission-denied");
  });
});

describe("persistScan sensitive documents", () => {
  // Synthetic ICAO specimen, never real passport data.
  const PASSPORT_TEXT = [
    "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
    "L898902C36UTO7408122F1204159ZE184226B<<<<<10",
  ].join("\n");

  function passportScan(overrides: Partial<Scan> = {}): Scan {
    return scan({
      extractedText: PASSPORT_TEXT,
      editedText: PASSPORT_TEXT,
      ...overrides,
    });
  }

  it("keeps passport images and fields local by default", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();

    const saved = await persistScan(remote, "uid-1", passportScan());

    expect(uploadImage).not.toHaveBeenCalled();
    expect(putScan).not.toHaveBeenCalled();
    expect(saved.synced).toBe(false);
    expect(saved.imageUrl).toBe("");
    expect(saved.extractedText).toContain("L898902C3");
  });

  it("keeps an already-uploaded scan's remote url when re-saving locally", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();
    const url = "https://cdn.example/existing.jpg";

    const saved = await persistScan(
      remote,
      "uid-1",
      passportScan({ imageUrl: url }),
    );

    expect(uploadImage).not.toHaveBeenCalled();
    expect(putScan).not.toHaveBeenCalled();
    expect(saved.imageUrl).toBe(url);
  });

  it("uploads only after explicit per-save consent", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();

    const saved = await persistScan(
      remote,
      "uid-1",
      passportScan(),
      undefined,
      { allowSensitiveImageUpload: true },
    );

    expect(uploadImage).toHaveBeenCalledWith("uid-1", "scan-1", "file:///photo.jpg");
    expect(putScan).toHaveBeenCalledTimes(1);
    expect(saved.imageUrl).toBe("https://cdn.example/scan-1.jpg");
    expect(saved.synced).toBe(true);
  });

  it("treats ID-card text as sensitive too", async () => {
    const { remote, uploadImage, putScan } = fakeRemote();

    await persistScan(
      remote,
      "uid-1",
      scan({ extractedText: "NATIONAL ID CARD", editedText: "NATIONAL ID CARD" }),
    );

    expect(uploadImage).not.toHaveBeenCalled();
    expect(putScan).not.toHaveBeenCalled();
  });
});
