import type { Scan } from "@/types";
import { isSensitiveScan } from "./privacy";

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

export interface PersistScanOptions {
  /** Explicit, per-save consent to upload a sensitive document image. */
  allowSensitiveImageUpload?: boolean;
}

/**
 * Upload the image (only when there is no remote URL yet), write the document
 * under the scan's id, and return the locally-consistent copy. Passport/ID
 * scans remain local unless the caller passes explicit per-save consent.
 */
export async function persistScan(
  remote: ScanRemote,
  userId: string,
  scan: Scan,
  onProgress?: UploadProgress,
  options: PersistScanOptions = {},
): Promise<Scan> {
  const sensitive = isSensitiveScan(scan);
  let imageUrl = scan.imageUrl;

  onProgress?.(0);

  // By default, sensitive scans are not persisted remotely at all: their OCR
  // text, extracted fields (embedded in editedText), and image stay local.
  // An existing remote URL is left untouched rather than dropped.
  if (sensitive && !options.allowSensitiveImageUpload) {
    onProgress?.(1);
    return scan;
  }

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
