import type { ScanRemote } from "@/domains/scans/persist";
import type { Scan } from "@/types";

/**
 * Everything the document repository needs from the backend. Writes come from
 * `ScanRemote`; we add the read side so tests can inject a fake with no
 * Firebase and no network.
 */
export interface ScanGateway extends ScanRemote {
  listScans(userId: string): Promise<Scan[]>;
}
