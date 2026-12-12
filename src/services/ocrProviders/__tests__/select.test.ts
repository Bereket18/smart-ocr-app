import { describe, expect, it } from "vitest";

import { selectOcrProviderId } from "../select";

describe("selectOcrProviderId", () => {
  it("auto prefers on-device OCR when the build has it", () => {
    expect(
      selectOcrProviderId({ preference: "auto", mlkitAvailable: true }),
    ).toBe("mlkit");
  });

  it("auto falls back to the cloud only without the native module", () => {
    expect(
      selectOcrProviderId({ preference: "auto", mlkitAvailable: false }),
    ).toBe("vision");
  });

  it("honours an explicit choice even when the other engine is present", () => {
    expect(
      selectOcrProviderId({ preference: "mlkit", mlkitAvailable: false }),
    ).toBe("mlkit");
    expect(
      selectOcrProviderId({ preference: "vision", mlkitAvailable: true }),
    ).toBe("vision");
  });
});
