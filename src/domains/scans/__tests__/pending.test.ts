import { describe, expect, it, vi } from "vitest";

import type { Scan } from "@/types";
import {
  enqueuePending,
  PENDING_KEY,
  parsePending,
  readPending,
  removePending,
  upsertPending,
  writePending,
  type KeyValueStore,
} from "../pending";
import { persistScan, type ScanRemote } from "../persist";

function scan(id: string, overrides: Partial<Scan> = {}): Scan {
  return {
    id,
    imageUri: "file:///photo.jpg",
    imageUrl: "",
    extractedText: id,
    editedText: id,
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

class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
}

describe("parsePending", () => {
  it("treats missing, corrupt and non-array values as an empty queue", () => {
    expect(parsePending(null)).toEqual([]);
    expect(parsePending("")).toEqual([]);
    expect(parsePending("not json")).toEqual([]);
    expect(parsePending('{"a":1}')).toEqual([]);
  });

  it("drops entries without a usable id", () => {
    const raw = JSON.stringify([{ id: "a" }, { nope: true }, { id: "" }, null, "x"]);

    expect(parsePending(raw).map((s) => s.id)).toEqual(["a"]);
  });

  it("keeps valid entries intact", () => {
    const raw = JSON.stringify([scan("a", { editedText: "hello" })]);

    expect(parsePending(raw)[0]?.editedText).toBe("hello");
  });
});

describe("upsertPending / removePending", () => {
  it("keeps one entry per id and puts the newest last", () => {
    const result = upsertPending(upsertPending([], scan("a")), scan("a", { editedText: "v2" }));

    expect(result).toHaveLength(1);
    expect(result[0]?.editedText).toBe("v2");
  });

  it("removes by id and leaves the rest untouched", () => {
    const queue = [scan("a"), scan("b")];

    expect(removePending(queue, "a").map((s) => s.id)).toEqual(["b"]);
    expect(removePending(queue, "missing")).toHaveLength(2);
  });
});

describe("queue persistence", () => {
  it("round-trips through the store under a stable key", async () => {
    const store = new MemoryStore();

    await writePending(store, [scan("a")]);

    expect(await store.getItem(PENDING_KEY)).toContain('"id":"a"');
    expect((await readPending(store)).map((s) => s.id)).toEqual(["a"]);
  });

  it("enqueuePending replaces an existing draft instead of duplicating it", async () => {
    const store = new MemoryStore();

    await enqueuePending(store, scan("a", { editedText: "first" }));
    const after = await enqueuePending(store, scan("a", { editedText: "second" }));

    expect(after).toHaveLength(1);
    expect(after[0]?.editedText).toBe("second");
    expect((await readPending(store))[0]?.editedText).toBe("second");
  });
});

describe("offline queue sync (drain algorithm)", () => {
  it("syncs every queued scan and empties the queue on success", async () => {
    const store = new MemoryStore();
    await enqueuePending(store, scan("a"));
    await enqueuePending(store, scan("b"));

    const putScan = vi.fn(async () => undefined);
    const remote: ScanRemote = {
      uploadImage: vi.fn(async () => "https://cdn/x.jpg"),
      putScan,
      deleteScan: vi.fn(async () => undefined),
    };

    let pending = await readPending(store);
    for (const item of pending) {
      await persistScan(remote, "uid-1", item);
      pending = removePending(pending, item.id);
    }
    await writePending(store, pending);

    expect(putScan).toHaveBeenCalledTimes(2);
    expect(await readPending(store)).toEqual([]);
  });

  it("keeps only the scans that still fail", async () => {
    const store = new MemoryStore();
    await enqueuePending(store, scan("ok"));
    await enqueuePending(store, scan("bad"));

    const remote: ScanRemote = {
      uploadImage: vi.fn(async () => "https://cdn/x.jpg"),
      putScan: vi.fn(async (_userId: string, item: Scan) => {
        if (item.id === "bad") throw new Error("network down");
      }),
      deleteScan: vi.fn(async () => undefined),
    };

    let pending = await readPending(store);
    for (const item of pending) {
      try {
        await persistScan(remote, "uid-1", item);
        pending = removePending(pending, item.id);
      } catch {
        // stays queued
      }
    }
    await writePending(store, pending);

    expect((await readPending(store)).map((s) => s.id)).toEqual(["bad"]);
  });
});
