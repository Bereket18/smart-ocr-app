import NetInfo from "@react-native-community/netinfo";

import { OCRResult } from "../types/index";
import { proxyPost } from "./apiProxy";

/**
 * OCR now runs through the API proxy (Cloudflare Worker), which holds the
 * Vision key and verifies the Firebase ID token. There is no client-side key.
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

async function recognizeWithProxy(imageUri: string): Promise<OCRResult> {
  const base64 = await imageToBase64(imageUri);

  const response = await proxyPost("/vision", {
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

  const pages = annotation.pages ?? [];
  const language =
    pages[0]?.property?.detectedLanguages?.[0]?.languageCode ?? "und";

  const cleanedText = annotation.text
    .replace(/([a-z,])\n([a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])-\n([a-zA-Z])/g, "$1$2")
    .trim();

  return {
    text: cleanedText,
    language,
  };
}

async function recognizeWithMLKit(imageUri: string): Promise<OCRResult> {
  throw new Error("ML_KIT_UNAVAILABLE");
}

export async function recognizeText(imageUri: string): Promise<OCRResult> {
  const network = await NetInfo.fetch();
  const isOffline = network.isConnected === false;

  if (isOffline) {
    try {
      return await recognizeWithMLKit(imageUri);
    } catch {
      throw new Error("NO_INTERNET_CONNECTION");
    }
  }

  return await recognizeWithProxy(imageUri);
}
