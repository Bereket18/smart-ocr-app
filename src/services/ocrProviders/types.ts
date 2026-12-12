/** The OCR engines the app can read text with. */
export type OcrProviderId = "mlkit" | "vision";

export interface OcrProviderResult {
  text: string;
  language: string;
}

export interface OcrProvider {
  readonly id: OcrProviderId;
  recognize(imageUri: string): Promise<OcrProviderResult>;
}

/**
 * Raised when the on-device engine is selected but this build does not contain
 * it (Expo Go, web, or a dev build without the native module). Callers turn this
 * into "ML_KIT_UNAVAILABLE"; it is never a fallback trigger, so a passport image
 * is not silently re-routed to the cloud.
 */
export class OcrProviderUnavailableError extends Error {
  constructor(readonly providerId: OcrProviderId) {
    super(`OCR_PROVIDER_UNAVAILABLE: ${providerId}`);
    this.name = "OcrProviderUnavailableError";
  }
}
