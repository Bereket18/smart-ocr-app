import { describe, expect, it } from "vitest";

import {
  getOcrProviderPreference,
  parseOcrProviderPreference,
} from "../env";

describe("parseOcrProviderPreference", () => {
  it("accepts the two explicit engines, case and space insensitive", () => {
    expect(parseOcrProviderPreference("mlkit")).toBe("mlkit");
    expect(parseOcrProviderPreference(" MLKIT ")).toBe("mlkit");
    expect(parseOcrProviderPreference("Vision")).toBe("vision");
  });

  it("defaults to auto for unset or unknown values", () => {
    expect(parseOcrProviderPreference(undefined)).toBe("auto");
    expect(parseOcrProviderPreference("")).toBe("auto");
    expect(parseOcrProviderPreference("google-vision")).toBe("auto");
  });
});

describe("getOcrProviderPreference", () => {
  it("defaults to auto in a build with no override set", () => {
    // EXPO_PUBLIC_OCR_PROVIDER is only read literally by Expo; in plain Node
    // the test run has no value, which must mean "auto".
    expect(getOcrProviderPreference()).toBe("auto");
  });
});
