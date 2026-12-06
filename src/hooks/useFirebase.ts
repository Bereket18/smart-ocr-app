import { useCallback, useState } from "react";

import { createFirestoreScanRemote } from "@/domains/scans/firestoreRemote";
import { persistScan, type PersistScanOptions } from "@/domains/scans/persist";
import { getCurrentUserId } from "../services/firebase.service";
import { useScanStore } from "../store/scanStore";
import { Scan } from "../types/index";

/** Stateless: the remote knows only paths and Firestore, no React. */
const remote = createFirestoreScanRemote();

/**
 * Every returned function is referentially stable (`useCallback` with no deps,
 * because it only touches module imports and React setters). That is what lets
 * screens put them in `useEffect` dependency arrays without re-fetching on
 * every render — an unstable function there would loop forever.
 */
export function useFirebase() {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const saveScan = useCallback(async (
    scan: Scan,
    options?: PersistScanOptions,
  ): Promise<void> => {
    try {
      setIsUploading(true);
      setError(null);
      setUploadProgress(0);

      const userId = getCurrentUserId();
      if (!userId) throw new Error("NOT_AUTHENTICATED");

      const updatedScan = await persistScan(
        remote,
        userId,
        scan,
        setUploadProgress,
        options,
      );

      const currentScans = useScanStore.getState().scans;
      const exists = currentScans.find((s) => s.id === updatedScan.id);

      if (exists) {
        useScanStore
          .getState()
          .setScans(
            currentScans.map((s) =>
              s.id === updatedScan.id ? updatedScan : s,
            ),
          );
      } else {
        useScanStore.getState().addScan(updatedScan);
      }
    } catch (err: unknown) {
      // Never report success for a failed save: callers must see the failure
      // (BUG-01). The message is kept out of logs because it can name paths.
      setError(err instanceof Error ? err.message : "SAVE_FAILED");
      throw err;
    } finally {
      setIsUploading(false);
    }
  }, []);

  const removeScan = useCallback(async (scan: Scan): Promise<void> => {
    try {
      setError(null);
      const userId = getCurrentUserId();
      if (!userId) throw new Error("NOT_AUTHENTICATED");

      await remote.deleteScan(userId, scan);
      useScanStore.getState().deleteScan(scan.id);
    } catch (err: any) {
      console.log("Delete error:", err.message);
      setError(err.message ?? "DELETE_FAILED");
    }
  }, []);

  return {
    saveScan,
    removeScan,
    isUploading,
    uploadProgress,
    error,
  };
}
