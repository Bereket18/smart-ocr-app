import { describe, expect, it } from "vitest";

import type { Scan } from "@/types";
import { mergeScans } from "../merge";

function scan(id: string, createdAt: string, overrides: Partial<Scan> = {}): Scan {
  return {
    id,
    imageUri: "",
    imageUrl: "",
    extractedText: id,
    editedText: id,
    language: "en",
    summary: null,
    translation: null,
    createdAt,
    pageCount: 1,
    tags: [],
    folderId: null,
    synced: true,
    ...overrides,
  };
}

describe("mergeScans", () => {
  it("lets the remote copy win when an id exists on both sides", () => {
    const remote = [scan("a", "2026-12-01T10:00:00.000Z", { editedText: "remote" })];
    const local = [scan("a", "2026-12-01T10:00:00.000Z", { editedText: "local" })];

    const merged = mergeScans(remote, local);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.editedText).toBe("remote");
  });

  it("keeps local-only scans (offline drafts)", () => {
    const merged = mergeScans(
      [scan("remote", "2026-12-01T10:00:00.000Z")],
      [scan("draft", "2026-12-02T10:00:00.000Z")],
    );

    expect(merged.map((s) => s.id).sort()).toEqual(["draft", "remote"]);
  });

  it("sorts newest first", () => {
    const merged = mergeScans(
      [scan("old", "2026-01-01T00:00:00.000Z"), scan("new", "2026-12-01T00:00:00.000Z")],
      [scan("mid", "2026-06-01T00:00:00.000Z")],
    );

    expect(merged.map((s) => s.id)).toEqual(["new", "mid", "old"]);
  });

  it("handles either side being empty", () => {
    expect(mergeScans([], [])).toEqual([]);
    expect(mergeScans([scan("r", "2026-01-01T00:00:00.000Z")], [])).toHaveLength(1);
    expect(mergeScans([], [scan("l", "2026-01-01T00:00:00.000Z")])).toHaveLength(1);
  });

  it("does not mutate its inputs", () => {
    const remote = [scan("a", "2026-01-01T00:00:00.000Z")];
    const local = [scan("b", "2026-01-01T00:00:00.000Z")];

    mergeScans(remote, local);

    expect(remote).toHaveLength(1);
    expect(local).toHaveLength(1);
  });
});
