import { proxyPost } from "../apiProxy";
import { cleanOcrText } from "./text";
import type { OcrProvider, OcrProviderResult } from "./types";

/**
 * Cloud fallback: Google Vision through the API proxy (the Worker holds the
 * key and verifies the Firebase ID token). This is the only OCR path that
 * needs network, and the only one that sends the image off the device.
 */
async function imageToBase64(uri: string): Promise<string> {
  const response = await fetch(uri);
  const blob = await response.blob();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** `post` is injectable so the provider can be tested without a Worker. */
export function createVisionProvider(post: typeof proxyPost = proxyPost): OcrProvider {
  return {
    id: "vision",
    async recognize(imageUri: string): Promise<OcrProviderResult> {
      const base64 = await imageToBase64(imageUri);

      const response = await post("/vision", {
        requests: [
          {
            image: { content: base64 },
            features: [{ type: "DOCUMENT_TEXT_DETECTION", maxResults: 1 }],
          },
        ],
      });

      if (!response.ok) {
        throw new Error(`VISION_ERROR: ${response.status}`);
      }

      const data = await response.json();
      const annotation = data.responses?.[0]?.fullTextAnnotation;

      if (!annotation || !annotation.text) {
        throw new Error("NO_TEXT_DETECTED");
      }

      const language =
        annotation.pages?.[0]?.property?.detectedLanguages?.[0]?.languageCode ??
        "und";

      return { text: cleanOcrText(annotation.text), language };
    },
  };
}
