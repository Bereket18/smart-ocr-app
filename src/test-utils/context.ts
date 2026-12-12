import type { AppConfig } from "@/core/config/env";
import { createLogger } from "@/core/logger";
import type { ProcessorContext } from "@/core/pipeline/types";

/** Minimal config stub — tests never reach Firebase or the network. */
export const testConfig: AppConfig = {
  apiBaseUrl: null,
  useApiProxy: false,
  firebase: {
    apiKey: "test-key",
    authDomain: "test.firebaseapp.com",
    projectId: "test-project",
    storageBucket: "test.appspot.com",
    messagingSenderId: "000000000000",
    appId: "test-app-id",
  },
  ocrProvider: "auto",
  flags: {
    cheque: true,
    mrz: true,
    diploma: true,
    deadlines: true,
    forgery: false,
    accessibility: false,
  },
};

export function testContext(): ProcessorContext {
  return { config: testConfig, log: createLogger("test") };
}
