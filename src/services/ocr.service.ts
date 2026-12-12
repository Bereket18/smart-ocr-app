import NetInfo from "@react-native-community/netinfo";

import { getOcrProviderPreference } from "@/core/config/env";

import { OCRResult } from "../types/index";
import { createMlKitProvider, isMlKitAvailable } from "./ocrProviders/mlkit";
import { selectOcrProviderId } from "./ocrProviders/select";
import {
  OcrProviderUnavailableError,
  type OcrProvider,
} from "./ocrProviders/types";
import { createVisionProvider } from "./ocrProviders/vision";

/**
 * Text recognition, on-device first.
 *
 * `auto` (the default) reads with ML Kit whenever the build contains the native
 * module, so a passport photo is processed on the phone and never uploaded.
 * Builds without it fall back to the Worker proxy - the only path that needs
 * network. Which engine runs is decided by the pure `selectOcrProviderId`, and
 * both engines are injectable so this can be tested without a device.
 */
export interface OcrDeps {
  /** Overrides the connectivity check (tests). */
  offline?: boolean;
  /** Overrides the native-module probe (tests). */
  mlkitAvailable?: boolean;
  /** Overrides the on-device engine (tests). */
  mlkit?: OcrProvider;
  /** Overrides the cloud engine (tests). */
  vision?: OcrProvider;
}

export async function recognizeText(
  imageUri: string,
  deps: OcrDeps = {},
): Promise<OCRResult> {
  const offline =
    deps.offline ?? (await NetInfo.fetch()).isConnected === false;
  const mlkitAvailable = deps.mlkitAvailable ?? isMlKitAvailable();

  const providerId = selectOcrProviderId({
    preference: getOcrProviderPreference(),
    mlkitAvailable,
  });

  // The cloud path is the only one that needs a connection; say so up front
  // instead of failing inside fetch.
  if (providerId === "vision" && offline) {
    throw new Error("NO_INTERNET_CONNECTION");
  }

  const provider =
    providerId === "mlkit"
      ? (deps.mlkit ?? createMlKitProvider())
      : (deps.vision ?? createVisionProvider());

  try {
    return await provider.recognize(imageUri);
  } catch (error) {
    if (error instanceof OcrProviderUnavailableError) {
      throw new Error("ML_KIT_UNAVAILABLE");
    }
    throw error;
  }
}
