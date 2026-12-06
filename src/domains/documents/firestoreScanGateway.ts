import { collection, getDocs } from "firebase/firestore";

import { createFirestoreScanRemote } from "@/domains/scans/firestoreRemote";
import { db } from "@/services/firebase.service";
import type { Scan } from "@/types";
import type { ScanGateway } from "./scansGateway";

/** Firestore returns a Timestamp; normalise to the ISO string `Scan` expects. */
function toScan(id: string, data: Record<string, unknown>): Scan {
  let createdAt = new Date().toISOString();
  const raw = data.createdAt;

  if (raw && typeof (raw as { toDate?: unknown }).toDate === "function") {
    createdAt = (raw as { toDate: () => Date }).toDate().toISOString();
  } else if (typeof raw === "string") {
    createdAt = raw;
  }

  return { ...(data as unknown as Scan), id, createdAt, synced: true };
}

/** The only Firebase-aware piece of the document repository. */
export function createFirestoreScanGateway(): ScanGateway {
  return {
    ...createFirestoreScanRemote(),
    async listScans(userId) {
      const snapshot = await getDocs(collection(db, "users", userId, "scans"));
      return snapshot.docs.map((entry) => toScan(entry.id, entry.data()));
    },
  };
}
