import { describe, expect, it, vi } from "vitest";

import {
  createMlKitProvider,
  isMlKitAvailable,
  type MlKitTextRecognition,
} from "../mlkit";
import { cleanOcrText, languageFromBlocks } from "../text";
import { OcrProviderUnavailableError } from "../types";

function module(
  recognize: MlKitTextRecognition["recognize"],
): MlKitTextRecognition {
  return { recognize };
}

describe("cleanOcrText", () => {
  it("joins hard line breaks inside a sentence", () => {
    expect(cleanOcrText("hello\nworld")).toBe("hello world");
  });

  it("removes hyphens used to break words across lines", () => {
    expect(cleanOcrText("docu-\nment")).toBe("document");
  });

  it("trims surrounding whitespace", () => {
    expect(cleanOcrText("\n  invoice  \n")).toBe("invoice");
  });
});

describe("languageFromBlocks", () => {
  it("takes the first language a block reports", () => {
    expect(
      languageFromBlocks([
        { recognizedLanguages: [{ languageCode: "EN" }] },
        { recognizedLanguages: [{ languageCode: "fr" }] },
      ]),
    ).toBe("EN");
  });

  it("skips blocks with no language and falls back to und", () => {
    expect(languageFromBlocks([{}, { recognizedLanguages: [] }])).toBe("und");
    expect(languageFromBlocks(undefined)).toBe("und");
  });
});

describe("createMlKitProvider", () => {
  it("cleans the on-device result and reports its language", async () => {
    const provider = createMlKitProvider({
      load: () =>
        module(
          vi.fn(async () => ({
            text: "P<UTOERIKSSON<<ANNA<MARIA\nL898902C36UTO7408122F3001019ZE184226B",
            blocks: [{ recognizedLanguages: [{ languageCode: "en" }] }],
          })),
        ),
    });

    const result = await provider.recognize("file:///passport.jpg");

    expect(provider.id).toBe("mlkit");
    expect(result.language).toBe("en");
    expect(result.text).toContain("P<UTOERIKSSON");
  });

  it("passes the image straight to the native module", async () => {
    const recognize = vi.fn(async () => ({ text: "page", blocks: [] }));
    const provider = createMlKitProvider({ load: () => module(recognize) });

    await provider.recognize("file:///page.jpg");

    expect(recognize).toHaveBeenCalledWith("file:///page.jpg");
  });

  it("reports NO_TEXT_DETECTED for an empty reading", async () => {
    const provider = createMlKitProvider({
      load: () => module(async () => ({ text: "   \n", blocks: [] })),
    });

    await expect(provider.recognize("file:///blank.jpg")).rejects.toThrow(
      "NO_TEXT_DETECTED",
    );
  });

  it("reports the engine as unavailable when the module is missing", async () => {
    const provider = createMlKitProvider({ load: () => null });

    await expect(provider.recognize("file:///passport.jpg")).rejects.toBeInstanceOf(
      OcrProviderUnavailableError,
    );
  });

  it("turns a native LINKING_ERROR into 'unavailable', never a raw crash", async () => {
    const provider = createMlKitProvider({
      load: () =>
        module(async () => {
          throw new Error("The package '@react-native-ml-kit/text-recognition' doesn't seem to be linked.");
        }),
    });

    await expect(provider.recognize("file:///passport.jpg")).rejects.toBeInstanceOf(
      OcrProviderUnavailableError,
    );
  });
});

describe("isMlKitAvailable", () => {
  it("is false outside a build that bundles the native module", () => {
    // Node (vitest) has no Metro loader and no NativeModules.TextRecognition.
    expect(isMlKitAvailable()).toBe(false);
  });
});
