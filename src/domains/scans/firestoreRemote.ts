import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";

import { db, storage } from "@/services/firebase.service";
import { scanDocPath, scanImagePath } from "./paths";
import type { ScanRemote } from "./persist";

/** The only place that knows Firestore/Storage paths for scans. */
export function createFirestoreScanRemote(): ScanRemote {
  return {
    async uploadImage(userId, scanId, imageUri) {
      const response = await fetch(imageUri);
      const blob = await response.blob();
      const imageRef = ref(storage, scanImagePath(userId, scanId));
      await uploadBytes(imageRef, blob);
      return getDownloadURL(imageRef);
    },

    async putScan(userId, scan, imageUrl) {
      await setDoc(
        doc(db, scanDocPath(userId, scan.id)),
        {
          ...scan,
          imageUrl,
          synced: true,
          createdAt: serverTimestamp(),
        },
        { merge: true },
      );
    },

    async deleteScan(userId, scan) {
      await deleteDoc(doc(db, scanDocPath(userId, scan.id)));
      if (scan.imageUrl) {
        await deleteObject(ref(storage, scanImagePath(userId, scan.id)));
      }
    },
  };
}
