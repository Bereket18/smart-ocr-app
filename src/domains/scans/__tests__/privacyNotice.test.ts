import { describe, expect, it } from "vitest";

import { PRIVACY_NOTICE_KEY, shouldShowNotice } from "../privacyNotice";

describe("first-run privacy notice", () => {
  it("shows until the user has accepted", () => {
    expect(shouldShowNotice(null)).toBe(true);
    expect(shouldShowNotice("seen")).toBe(false);
    expect(shouldShowNotice("something-else")).toBe(true);
  });

  it("has a versioned storage key", () => {
    expect(PRIVACY_NOTICE_KEY).toMatch(/^smartocr\..+\.v\d+$/);
  });
});
