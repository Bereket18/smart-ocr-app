import type { OcrProviderPreference } from "@/core/config/env";

import type { OcrProviderId } from "./types";

/**
 * Chooses which engine reads the image. Pure and explicit:
 *
 *  - "mlkit"  - on-device only (fails loudly when the build lacks it)
 *  - "vision" - cloud only, through the Worker proxy
 *  - "auto"   - on-device whenever this build has it, else the cloud
 *
 * "auto" prefers ML Kit so that, by default, a passport image is read on the
 * phone and never uploaded.
 */
export function selectOcrProviderId(input: {
  preference: OcrProviderPreference;
  mlkitAvailable: boolean;
}): OcrProviderId {
  if (input.preference === "mlkit") return "mlkit";
  if (input.preference === "vision") return "vision";
  return input.mlkitAvailable ? "mlkit" : "vision";
}
