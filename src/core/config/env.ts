/**
 * Typed environment + feature flags.
 *
 * IMPORTANT: Expo only inlines `process.env.EXPO_PUBLIC_*` when the property is
 * accessed *literally* (dot notation). Using `process.env[name]` with a variable
 * will be `undefined` at runtime. Keep every read as a literal below.
 */

import { AppError } from "../errors";

export interface FeatureFlags {
  cheque: boolean;
  mrz: boolean;
  diploma: boolean;
  deadlines: boolean;
  forgery: boolean;
  accessibility: boolean;
}

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

/** Which OCR engine the app should read images with. */
export type OcrProviderPreference = "auto" | "mlkit" | "vision";

export interface AppConfig {
  /** Base URL of the Cloudflare Worker. Null until the proxy is deployed. */
  apiBaseUrl: string | null;
  /** True when billable calls should go through the proxy instead of direct. */
  useApiProxy: boolean;
  firebase: FirebaseConfig;
  /** Preferred OCR engine for this build. */
  ocrProvider: OcrProviderPreference;
  flags: FeatureFlags;
}

// Literal reads only — see file header.
const RAW = {
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL,
  firebaseApiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  firebaseAuthDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  firebaseProjectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  firebaseStorageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  firebaseMessagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  firebaseAppId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  ocrProvider: process.env.EXPO_PUBLIC_OCR_PROVIDER,
  flagCheque: process.env.EXPO_PUBLIC_FLAG_CHEQUE,
  flagMrz: process.env.EXPO_PUBLIC_FLAG_MRZ,
  flagDiploma: process.env.EXPO_PUBLIC_FLAG_DIPLOMA,
  flagDeadlines: process.env.EXPO_PUBLIC_FLAG_DEADLINES,
  flagForgery: process.env.EXPO_PUBLIC_FLAG_FORGERY,
  flagAccessibility: process.env.EXPO_PUBLIC_FLAG_ACCESSIBILITY,
} as const;

function requireValue(name: string, value: string | undefined): string {
  if (!value || value.length === 0) {
    throw new AppError("CONFIG_MISSING", `Missing required env variable: ${name}`);
  }
  return value;
}

function asFlag(value: string | undefined): boolean {
  if (!value) return false;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

/** Only "mlkit" and "vision" are explicit; anything else means "auto". */
export function parseOcrProviderPreference(
  value: string | undefined,
): OcrProviderPreference {
  const normalized = value?.trim().toLowerCase();
  return normalized === "mlkit" || normalized === "vision"
    ? normalized
    : "auto";
}

/**
 * Preferred OCR engine for this build, read on its own so callers do not need
 * the (Firebase-validating) `getAppConfig`.
 */
export function getOcrProviderPreference(): OcrProviderPreference {
  return parseOcrProviderPreference(RAW.ocrProvider);
}

let cached: AppConfig | null = null;

export function getAppConfig(): AppConfig {
  if (cached) return cached;

  const apiBaseUrl = RAW.apiBaseUrl ? RAW.apiBaseUrl.replace(/\/+$/, "") : null;

  cached = {
    apiBaseUrl,
    useApiProxy: apiBaseUrl !== null,
    firebase: {
      apiKey: requireValue("EXPO_PUBLIC_FIREBASE_API_KEY", RAW.firebaseApiKey),
      authDomain: requireValue("EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN", RAW.firebaseAuthDomain),
      projectId: requireValue("EXPO_PUBLIC_FIREBASE_PROJECT_ID", RAW.firebaseProjectId),
      storageBucket: requireValue(
        "EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET",
        RAW.firebaseStorageBucket,
      ),
      messagingSenderId: requireValue(
        "EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
        RAW.firebaseMessagingSenderId,
      ),
      appId: requireValue("EXPO_PUBLIC_FIREBASE_APP_ID", RAW.firebaseAppId),
    },
    ocrProvider: parseOcrProviderPreference(RAW.ocrProvider),
    flags: {
      cheque: asFlag(RAW.flagCheque),
      mrz: asFlag(RAW.flagMrz),
      diploma: asFlag(RAW.flagDiploma),
      deadlines: asFlag(RAW.flagDeadlines),
      forgery: asFlag(RAW.flagForgery),
      accessibility: asFlag(RAW.flagAccessibility),
    },
  };

  return cached;
}

/** Test/reset helper. */
export function resetAppConfigCache(): void {
  cached = null;
}
