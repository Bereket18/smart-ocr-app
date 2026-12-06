import { useCallback, useState } from "react";

import { mergeScans } from "@/domains/scans/merge";
import { getCurrentUserId } from "@/services/firebase.service";
import { useScanStore } from "@/store/scanStore";
import { FirestoreDocumentRepository } from "./documentRepositoryImpl";
import { createFirestoreScanGateway } from "./firestoreScanGateway";
import { documentToScan } from "./mappers";

/** Built once: the gateway is stateless (paths + Firestore only). */
const gateway = createFirestoreScanGateway();

/**
 * The single read path into the document library.
 *
 * Firestore is the system of record; `scanStore.scans` is a projection of it.
 * This hook is the only place that *replaces* that projection, which is what
 * keeps "one source of truth" true while legacy screens still render `Scan`.
 */
export function useDocumentLibrary() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    const userId = getCurrentUserId();
    if (!userId) return;

    setLoading(true);
    setError(null);

    try {
      const repository = new FirestoreDocumentRepository(userId, gateway);
      const documents = await repository.list();

      useScanStore
        .getState()
        .setScans(
          mergeScans(documents.map(documentToScan), useScanStore.getState().scans),
        );
    } catch (err: any) {
      console.log("Library error:", err.message);
      setError(err.message ?? "LIBRARY_FAILED");
    } finally {
      setLoading(false);
    }
  }, []);

  return { refresh, loading, error };
}
