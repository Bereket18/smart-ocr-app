import { collection, getDocs } from "firebase/firestore";
import { useCallback, useState } from "react";

import { createFirestoreScanRemote } from "@/domains/scans/firestoreRemote";
import { mergeScans } from "@/domains/scans/merge";
import { persistScan } from "@/domains/scans/persist";
import { db, getCurrentUserId } from "../services/firebase.service";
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

  const saveScan = useCallback(async (scan: Scan): Promise<void> => {
    try {
      setIsUploading(true);
      setError(null);
      setUploadProgress(0);

      const userId = getCurrentUserId();
      if (!userId) throw new Error("NOT_AUTHENTICATED");

      const updatedScan = await persistScan(remote, userId, scan, setUploadProgress);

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
    } catch (err: any) {
      console.log("Save error:", err.message);
      setError(err.message ?? "SAVE_FAILED");
    } finally {
      setIsUploading(false);
    }
  }, []);

  const fetchScans = useCallback(async (): Promise<void> => {
    try {
      setError(null);
      const userId = getCurrentUserId();
      if (!userId) return;

      const snapshot = await getDocs(collection(db, "users", userId, "scans"));

      if (snapshot.docs.length === 0) return;

      const fetchedScans: Scan[] = snapshot.docs.map((document) => {
        const data = document.data();
        let formattedDate = new Date().toISOString();
        if (data.createdAt && typeof data.createdAt.toDate === "function") {
          formattedDate = data.createdAt.toDate().toISOString();
        }
        return {
          ...(data as Scan),
          id: document.id,
          createdAt: formattedDate,
          synced: true,
        };
      });

      useScanStore
        .getState()
        .setScans(mergeScans(fetchedScans, useScanStore.getState().scans));
    } catch (err: any) {
      console.log("Fetch error:", err.message);
      setError(err.message ?? "FETCH_FAILED");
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
    fetchScans,
    removeScan,
    isUploading,
    uploadProgress,
    error,
  };
}
