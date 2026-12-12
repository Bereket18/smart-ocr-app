import { cleanOcrText, languageFromBlocks } from "./text";
import {
  OcrProviderUnavailableError,
  type OcrProvider,
  type OcrProviderResult,
} from "./types";

/**
 * On-device OCR: Google ML Kit text recognition (@react-native-ml-kit). The
 * image never leaves the phone, which is why this is the preferred engine for
 * passports and IDs.
 *
 * ML Kit ships Latin/Chinese/Devanagari/Japanese/Korean models only - Ge'ez
 * (Amharic) is not covered, so that text still needs the Vision fallback.
 */

/** The slice of the ML Kit package this app uses. */
export interface MlKitTextRecognition {
  recognize(
    imageUri: string,
    script?: string,
  ): Promise<{
    text: string;
    blocks?: { recognizedLanguages?: { languageCode: string }[] }[];
  }>;
}

/**
 * True only when the native module is really part of the running binary.
 *
 * `require` here is Metro's loader: it is absent under Node (vitest) and returns
 * no `TextRecognition` on web or in Expo Go, so those correctly report "no
 * on-device OCR". Keeping it dynamic means this file has no static React Native
 * dependency and stays unit-testable.
 */
export function isMlKitAvailable(): boolean {
  try {
    // Literal so Metro can resolve it; eslint-disable because the indirection is
    // deliberate - a static import would pull React Native into Node test runs.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nativeModules = require("react-native")?.NativeModules;
    return Boolean(nativeModules?.TextRecognition);
  } catch {
    return false;
  }
}

/** Loads the JS wrapper for the native module, or null when it is not bundled. */
export function loadMlKitModule(): MlKitTextRecognition | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const imported = require("@react-native-ml-kit/text-recognition");
    return (imported?.default ?? imported ?? null) as MlKitTextRecognition | null;
  } catch {
    return null;
  }
}

export interface MlKitProviderDeps {
  /** Overrides the module loader (tests, or a custom build). */
  load?: () => MlKitTextRecognition | null;
}

export function createMlKitProvider(deps: MlKitProviderDeps = {}): OcrProvider {
  const load = deps.load ?? loadMlKitModule;

  return {
    id: "mlkit",
    async recognize(imageUri: string): Promise<OcrProviderResult> {
      const module = load();
      if (!module) throw new OcrProviderUnavailableError("mlkit");

      let text: string;
      let language: string;

      try {
        const result = await module.recognize(imageUri);
        text = cleanOcrText(result?.text ?? "");
        language = languageFromBlocks(result?.blocks);
      } catch (error) {
        if (error instanceof Error && error.message === "NO_TEXT_DETECTED") {
          throw error;
        }
        // A broken native link throws a LINKING_ERROR string; report the honest
        // "engine unavailable" instead, and never retry in the cloud.
        throw new OcrProviderUnavailableError("mlkit");
      }

      if (!text) throw new Error("NO_TEXT_DETECTED");

      return { text, language };
    },
  };
}
