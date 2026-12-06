import { beforeEach, describe, expect, it } from "vitest";

import { useScanStore } from "../scanStore";
import type { Scan } from "@/types";

function makeScan(overrides: Partial<Scan> = {}): Scan {
  return {
    id: "scan-1",
    imageUri: "file:///a.jpg",
    imageUrl: "",
    extractedText: "text",
    editedText: "text",
    language: "en",
    summary: null,
    translation: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    pageCount: 1,
    tags: [],
    folderId: null,
    synced: false,
    ...overrides,
  };
}

beforeEach(() => {
  useScanStore.setState({ scans: [], activeScan: null });
});

describe("scanStore.addScan (upsert)", () => {
  it("prepends a new scan", () => {
    useScanStore.getState().addScan(makeScan({ id: "a" }));
    useScanStore.getState().addScan(makeScan({ id: "b" }));

    expect(useScanStore.getState().scans.map((s) => s.id)).toEqual(["b", "a"]);
  });

  it("replaces an existing scan in place instead of duplicating it", () => {
    useScanStore.getState().addScan(makeScan({ id: "a", editedText: "old" }));
    useScanStore.getState().addScan(makeScan({ id: "b" }));
    useScanStore.getState().addScan(makeScan({ id: "a", editedText: "new" }));

    const scans = useScanStore.getState().scans;
    expect(scans).toHaveLength(2);
    expect(scans.map((s) => s.id)).toEqual(["b", "a"]);
    expect(scans.find((s) => s.id === "a")?.editedText).toBe("new");
  });

  it("does not mutate the previous array", () => {
    const before = useScanStore.getState().scans;
    useScanStore.getState().addScan(makeScan({ id: "a" }));

    expect(useScanStore.getState().scans).not.toBe(before);
    expect(before).toHaveLength(0);
  });
});

describe("scanStore.deleteScan / clearAllScans", () => {
  it("removes only the matching id", () => {
    useScanStore.setState({ scans: [makeScan({ id: "a" }), makeScan({ id: "b" })] });
    useScanStore.getState().deleteScan("a");

    expect(useScanStore.getState().scans.map((s) => s.id)).toEqual(["b"]);
  });

  it("clears the list", () => {
    useScanStore.setState({ scans: [makeScan({ id: "a" })] });
    useScanStore.getState().clearAllScans();

    expect(useScanStore.getState().scans).toEqual([]);
  });
});
