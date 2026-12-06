import type { Scan } from "@/types";

/** The slice of AsyncStorage we need — lets tests use a plain Map. */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export const PENDING_KEY = "smartocr_pending_scans";

/** Never trust stored JSON: corrupt or non-array values degrade to an empty queue. */
export function parsePending(raw: string | null): Scan[] {
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Scan =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Scan).id === "string" &&
        (item as Scan).id.length > 0,
    );
  } catch {
    return [];
  }
}

/** One entry per scan id; the newest version replaces the older one. */
export function upsertPending(pending: readonly Scan[], scan: Scan): Scan[] {
  return [...pending.filter((item) => item.id !== scan.id), scan];
}

export function removePending(pending: readonly Scan[], id: string): Scan[] {
  return pending.filter((item) => item.id !== id);
}

export async function readPending(store: KeyValueStore): Promise<Scan[]> {
  return parsePending(await store.getItem(PENDING_KEY));
}

export async function writePending(
  store: KeyValueStore,
  pending: readonly Scan[],
): Promise<void> {
  await store.setItem(PENDING_KEY, JSON.stringify(pending));
}

/** Queue a scan for later sync, replacing any earlier copy of the same id. */
export async function enqueuePending(store: KeyValueStore, scan: Scan): Promise<Scan[]> {
  const next = upsertPending(await readPending(store), scan);
  await writePending(store, next);
  return next;
}
