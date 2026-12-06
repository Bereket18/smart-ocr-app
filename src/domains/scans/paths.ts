/**
 * Canonical Firestore/Storage paths for a scan. Kept pure and separate so the
 * "document is stored under the scan's own id" rule is testable without
 * touching Firebase.
 */

export function scanDocPath(userId: string, scanId: string): string {
  return `users/${userId}/scans/${scanId}`;
}

export function scanImagePath(userId: string, scanId: string): string {
  return `${scanDocPath(userId, scanId)}.jpg`;
}

/** Rejects ids that would escape the user's own subtree. */
export function isSafeScanId(scanId: string): boolean {
  return scanId.length > 0 && !/[/\\]/.test(scanId);
}
