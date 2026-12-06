import { describe, expect, it } from "vitest";

import { isSafeScanId, scanDocPath, scanImagePath } from "../paths";

describe("scan paths", () => {
  it("stores each scan under its own id", () => {
    expect(scanDocPath("uid-1", "scan-abc")).toBe("users/uid-1/scans/scan-abc");
  });

  it("keeps the image beside the document", () => {
    expect(scanImagePath("uid-1", "scan-abc")).toBe("users/uid-1/scans/scan-abc.jpg");
  });

  it("scopes everything to the signed-in user", () => {
    expect(scanDocPath("uid-1", "x")).not.toBe(scanDocPath("uid-2", "x"));
  });

  it("rejects ids that would escape the user subtree", () => {
    expect(isSafeScanId("scan-abc")).toBe(true);
    expect(isSafeScanId("../uid-2/scans/x")).toBe(false);
    expect(isSafeScanId("a/b")).toBe(false);
    expect(isSafeScanId("")).toBe(false);
  });
});
