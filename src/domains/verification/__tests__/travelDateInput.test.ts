import { describe, expect, it } from "vitest";

import { parseTravelDateInput } from "../travelDateInput";

describe("parseTravelDateInput", () => {
  it("treats empty input as no override", () => {
    expect(parseTravelDateInput("")).toEqual({ ok: true, value: null });
    expect(parseTravelDateInput("   ")).toEqual({ ok: true, value: null });
  });

  it("accepts ISO dates", () => {
    expect(parseTravelDateInput("2026-12-20")).toEqual({ ok: true, value: "2026-12-20" });
  });

  it("accepts the dd/mm/yyyy style common in Ethiopia", () => {
    expect(parseTravelDateInput("20/12/2026")).toEqual({ ok: true, value: "2026-12-20" });
  });

  it("rejects unparseable dates", () => {
    expect(parseTravelDateInput("next friday")).toEqual({ ok: false });
    expect(parseTravelDateInput("2026-13-40")).toEqual({ ok: false });
  });
});