import type { Scan } from "@/types";

/**
 * Remote persistence boundary for scans. The Firestore/Storage implementation
 * lives in `firestoreRemote.ts`; tests and the offline queue inject a fake.
 */
export interface ScanRemote {
  uploadImage(userId: string, scanId: string, imageUri: string): Promise<string>;
  /** Writes the scan under its own id (doc `/users/{uid}/scans/{scan.id}`). */
  putScan(userId: string, scan: Scan, imageUrl: string): Promise<void>;
  deleteScan(userId: string, scan: Scan): Promise<void>;
}

export type UploadProgress = (value: number) => void;

/**
 * Upload the image (only when there is no remote URL yet), write the document
 * under the scan's id, and return the locally-consistent copy.
 */
export async function persistScan(
  remote: ScanRemote,
  userId: string,
  scan: Scan,
  onProgress?: UploadProgress,
): Promise<Scan> {
  let imageUrl = scan.imageUrl;

  onProgress?.(0);

  if (!imageUrl && scan.imageUri) {
    imageUrl = await remote.uploadImage(userId, scan.id, scan.imageUri);
    onProgress?.(0.8);
  }

  await remote.putScan(userId, scan, imageUrl ?? "");
  onProgress?.(1);

  return {
    ...scan,
    imageUrl: imageUrl ?? "",
    synced: true,
    createdAt: new Date().toISOString(),
  };
}
