import { describe, expect, it } from "vitest";

import { extractDeadline, parseDateToken } from "../deadlineParser";

/** Fixed clock so the "is this upcoming?" logic is deterministic. */
const NOW = new Date("2026-12-02T00:00:00Z");

describe("parseDateToken", () => {
  it.each([
    ["2026-12-31", "2026-12-31"],
    ["2026/1/5", "2026-01-05"],
    ["31/12/2026", "2026-12-31"],
    ["12/31/2026", "2026-12-31"],
    ["05-06-27", "2027-06-05"],
    ["Dec 31, 2026", "2026-12-31"],
    ["31 December 2026", "2026-12-31"],
  ])("parses %s", (input, expected) => {
    expect(parseDateToken(input)).toBe(expected);
  });

  it.each(["2026-02-31", "not a date", "", "13/13/2026", "2026-13-01"])(
    "rejects %s",
    (input) => {
      expect(parseDateToken(input)).toBeNull();
    },
  );
});

describe("extractDeadline", () => {
  it.each([
    ["Invoice due date: 2026-01-15", "2026-01-15"],
    ["Valid until 31/12/2026", "2026-12-31"],
    ["Expires Dec 31, 2026", "2026-12-31"],
    ["Renew by 05/06/2027", "2027-06-05"],
    ["Expiry: 12/31/2026", "2026-12-31"],
    ["expired on 01/01/2020", "2020-01-01"],
    ["Deadline: 31 December 2027", "2027-12-31"],
  ])("reads the deadline in %s", (text, expected) => {
    expect(extractDeadline(text, NOW)).toBe(expected);
  });

  it("ignores dates that are not attached to a deadline keyword", () => {
    expect(extractDeadline("Meeting on 12/12/2026", NOW)).toBeNull();
    expect(extractDeadline("Issued 01/01/2026", NOW)).toBeNull();
  });

  it("prefers the earliest upcoming deadline when several are present", () => {
    const text = "issued 01/01/2026, due date 01/02/2027, expiry 01/03/2027";
    expect(extractDeadline(text, NOW)).toBe("2027-02-01");
  });

  it("falls back to the most recent past deadline when nothing is upcoming", () => {
    const text = "expired 01/01/2020, expiry 01/06/2021";
    expect(extractDeadline(text, NOW)).toBe("2021-06-01");
  });

  it("returns null for empty or deadline-free text", () => {
    expect(extractDeadline("", NOW)).toBeNull();
    expect(extractDeadline("no dates here at all", NOW)).toBeNull();
  });
});
