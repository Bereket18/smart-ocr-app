import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const PROJECT_ID = "demo-smart-ocr";
const FIRESTORE_HOST = "127.0.0.1";
const FIRESTORE_PORT = 8080;
const STORAGE_HOST = "127.0.0.1";
const STORAGE_PORT = 9199;

const HERE = dirname(fileURLToPath(import.meta.url));

function readRules(name: string): string {
  return readFileSync(join(HERE, "..", name), "utf8");
}

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readRules("firestore.rules"),
      host: FIRESTORE_HOST,
      port: FIRESTORE_PORT,
    },
    storage: {
      rules: readRules("storage.rules"),
      host: STORAGE_HOST,
      port: STORAGE_PORT,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.clearStorage();
});

describe("firestore.rules", () => {
  it("denies signed-out reads and writes", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, "users/A/scans/1"), { text: "x" }));
    await assertFails(getDoc(doc(db, "users/A/scans/1")));
  });

  it("lets an owner read and write their own subtree", async () => {
    const db = testEnv.authenticatedContext("A").firestore();
    await assertSucceeds(setDoc(doc(db, "users/A/scans/1"), { text: "mine" }));
    await assertSucceeds(getDoc(doc(db, "users/A/scans/1")));
  });

  it("stops user B from reading or writing user A's scans", async () => {
    const dbA = testEnv.authenticatedContext("A").firestore();
    await assertSucceeds(setDoc(doc(dbA, "users/A/scans/1"), { text: "secret" }));

    const dbB = testEnv.authenticatedContext("B").firestore();
    await assertFails(getDoc(doc(dbB, "users/A/scans/1")));
    await assertFails(setDoc(doc(dbB, "users/A/scans/1"), { text: "hijack" }));
    await assertSucceeds(getDoc(doc(dbB, "users/B/scans/1")));
  });
});

describe("storage.rules", () => {
  it("denies signed-out storage access", async () => {
    const storage = testEnv.unauthenticatedContext().storage();
    await assertFails(
      uploadBytes(ref(storage, "users/A/scans/1.jpg"), new Uint8Array([1, 2, 3])),
    );
  });

  it("lets an owner upload and read an image", async () => {
    const storage = testEnv.authenticatedContext("A").storage();
    const image = ref(storage, "users/A/scans/1.jpg");

    await assertSucceeds(
      uploadBytes(image, new Uint8Array([1, 2, 3]), { contentType: "image/jpeg" }),
    );
    await assertSucceeds(getBytes(image));
  });

  it("stops user B from reading or writing user A's image", async () => {
    const storageA = testEnv.authenticatedContext("A").storage();
    await assertSucceeds(
      uploadBytes(ref(storageA, "users/A/scans/1.jpg"), new Uint8Array([1]), {
        contentType: "image/jpeg",
      }),
    );

    const storageB = testEnv.authenticatedContext("B").storage();
    await assertFails(getBytes(ref(storageB, "users/A/scans/1.jpg")));
    await assertFails(
      uploadBytes(ref(storageB, "users/A/scans/1.jpg"), new Uint8Array([1]), {
        contentType: "image/jpeg",
      }),
    );
  });

  it("rejects non-image content types", async () => {
    const storage = testEnv.authenticatedContext("A").storage();
    await assertFails(
      uploadBytes(ref(storage, "users/A/scans/bad.txt"), new Uint8Array([1]), {
        contentType: "text/plain",
      }),
    );
  });

  it("rejects images over the 5 MB cap", async () => {
    const storage = testEnv.authenticatedContext("A").storage();
    const oversized = new Uint8Array(5 * 1024 * 1024 + 1);
    await assertFails(
      uploadBytes(ref(storage, "users/A/scans/big.jpg"), oversized, {
        contentType: "image/jpeg",
      }),
    );
  });
});
