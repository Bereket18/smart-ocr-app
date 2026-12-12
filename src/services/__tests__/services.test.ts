import NetInfo from "@react-native-community/netinfo";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { proxyPost } from "../apiProxy";
import { recognizeText } from "../ocr.service";
import {
  OcrProviderUnavailableError,
  type OcrProvider,
} from "../ocrProviders/types";
import { summarizeText } from "../summarize.service";
import { translateText } from "../translate.service";

// vi.mock calls are hoisted above the imports by Vitest.
vi.mock("../apiProxy", () => ({ proxyPost: vi.fn() }));
vi.mock("@react-native-community/netinfo", () => ({
  default: { fetch: vi.fn() },
}));

const proxyMock = vi.mocked(proxyPost);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  proxyMock.mockReset();
  vi.mocked(NetInfo.fetch).mockResolvedValue({ isConnected: true } as never);
  // Minimal browser primitives used by ocr.service's base64 step.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, blob: async () => ({}) })),
  );
  vi.stubGlobal(
    "FileReader",
    class {
      result: string | null = "data:image/jpeg;base64,QUJD";
      onloadend: (() => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      readAsDataURL() {
        this.onloadend?.();
      }
    },
  );
});

describe("recognizeText (via proxy)", () => {
  it("sends the image to /vision and parses the annotation", async () => {
    proxyMock.mockResolvedValue(
      jsonResponse({
        responses: [
          {
            fullTextAnnotation: {
              text: "hello\nworld",
              pages: [
                { property: { detectedLanguages: [{ languageCode: "en" }] } },
              ],
            },
          },
        ],
      }),
    );

    const result = await recognizeText("file:///scan.jpg");

    expect(proxyMock).toHaveBeenCalledTimes(1);
    const [route, body] = proxyMock.mock.calls[0] as [string, any];
    expect(route).toBe("/vision");
    expect(body.requests[0].image.content).toBe("QUJD");
    expect(result).toEqual({ text: "hello world", language: "en" });
  });

  it("surfaces a provider error status", async () => {
    proxyMock.mockResolvedValue(jsonResponse({}, 403));
    await expect(recognizeText("file:///scan.jpg")).rejects.toThrow("VISION_ERROR: 403");
  });

  it("surfaces empty OCR output", async () => {
    proxyMock.mockResolvedValue(jsonResponse({ responses: [] }));
    await expect(recognizeText("file:///scan.jpg")).rejects.toThrow("NO_TEXT_DETECTED");
  });

  it("does not call the proxy when offline", async () => {
    vi.mocked(NetInfo.fetch).mockResolvedValue({ isConnected: false } as never);
    await expect(recognizeText("file:///scan.jpg")).rejects.toThrow("NO_INTERNET_CONNECTION");
    expect(proxyMock).not.toHaveBeenCalled();
  });
});

describe("recognizeText provider routing", () => {
  function fake(
    id: "mlkit" | "vision",
    behavior: () => Promise<{ text: string; language: string }>,
  ): OcrProvider {
    return { id, recognize: vi.fn(behavior) };
  }

  it("reads on-device (no upload) when this build has ML Kit", async () => {
    const mlkit = fake("mlkit", async () => ({ text: "on-device", language: "en" }));
    const vision = fake("vision", async () => ({ text: "cloud", language: "en" }));

    const result = await recognizeText("file:///passport.jpg", {
      offline: false,
      mlkitAvailable: true,
      mlkit,
      vision,
    });

    expect(result.text).toBe("on-device");
    expect(vision.recognize).not.toHaveBeenCalled();
    expect(proxyMock).not.toHaveBeenCalled();
  });

  it("uses the cloud engine only when ML Kit is absent", async () => {
    const vision = fake("vision", async () => ({ text: "cloud", language: "fr" }));

    const result = await recognizeText("file:///page.jpg", {
      offline: false,
      mlkitAvailable: false,
      vision,
    });

    expect(result).toEqual({ text: "cloud", language: "fr" });
    expect(vision.recognize).toHaveBeenCalledWith("file:///page.jpg");
  });

  it("reports ML_KIT_UNAVAILABLE instead of uploading the image", async () => {
    const mlkit = fake("mlkit", async () => {
      throw new OcrProviderUnavailableError("mlkit");
    });
    const vision = fake("vision", async () => ({ text: "cloud", language: "en" }));

    await expect(
      recognizeText("file:///passport.jpg", {
        offline: false,
        mlkitAvailable: true,
        mlkit,
        vision,
      }),
    ).rejects.toThrow("ML_KIT_UNAVAILABLE");

    expect(vision.recognize).not.toHaveBeenCalled();
  });

  it("never re-routes a failed on-device read to the cloud", async () => {
    const mlkit = fake("mlkit", async () => {
      throw new Error("OCR_FAILED");
    });
    const vision = fake("vision", async () => ({ text: "cloud", language: "en" }));

    await expect(
      recognizeText("file:///passport.jpg", {
        offline: false,
        mlkitAvailable: true,
        mlkit,
        vision,
      }),
    ).rejects.toThrow("OCR_FAILED");

    expect(vision.recognize).not.toHaveBeenCalled();
  });
});

describe("summarizeText (via proxy)", () => {
  it("posts the text and returns the model content", async () => {
    proxyMock.mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: "• one" } }] }),
    );

    const summary = await summarizeText("document body");

    expect(proxyMock).toHaveBeenCalledWith("/summarize", { text: "document body" });
    expect(summary).toBe("• one");
  });

  it("surfaces a provider error status", async () => {
    proxyMock.mockResolvedValue(jsonResponse({}, 500));
    await expect(summarizeText("x")).rejects.toThrow("GROQ_ERROR: 500");
  });

  it("handles a missing summary", async () => {
    proxyMock.mockResolvedValue(jsonResponse({ choices: [] }));
    await expect(summarizeText("x")).rejects.toThrow("NO_SUMMARY_RETURNED");
  });
});

describe("translateText (via proxy)", () => {
  it("posts the text and target language, then returns the translation", async () => {
    proxyMock.mockResolvedValue(
      jsonResponse({ data: { translations: [{ translatedText: "bonjour" }] } }),
    );

    const translation = await translateText("hello", "fr");

    expect(proxyMock).toHaveBeenCalledWith("/translate", {
      q: "hello",
      target: "fr",
      format: "text",
    });
    expect(translation).toBe("bonjour");
  });

  it("surfaces a provider error status", async () => {
    proxyMock.mockResolvedValue(jsonResponse({}, 400));
    await expect(translateText("hello", "fr")).rejects.toThrow("TRANSLATE_ERROR: 400");
  });
});
