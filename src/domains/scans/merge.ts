import type { Scan } from "@/types";

/**
 * Remote is the system of record: for an id that exists in both, the remote
 * copy wins. Local-only scans (offline drafts) are kept. Sorted newest first.
 *
 * NOTE: this intentionally preserves today's behaviour, including the known
 * ghost problem (BUG-05) where a scan deleted remotely but present locally
 * survives until a full reload. Pinned here so a future fix is a deliberate
 * change with a failing test, not an accident.
 */
export function mergeScans(remote: readonly Scan[], local: readonly Scan[]): Scan[] {
  const byId = new Map<string, Scan>();

  for (const scan of remote) byId.set(scan.id, scan);
  for (const scan of local) {
    if (!byId.has(scan.id)) byId.set(scan.id, scan);
  }

  return [...byId.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}
