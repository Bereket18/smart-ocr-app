import { describe, expect, it } from "vitest";

import { BCBP_MANDATORY_LENGTH, julianToIso, parseBcbp } from "../bcbp";

interface BuilderOverrides {
  format?: string;
  legs?: string;
  surname?: string;
  given?: string;
  eticket?: string;
  pnr?: string;
  from?: string;
  to?: string;
  carrier?: string;
  flight?: string;
  julian?: string;
  compartment?: string;
  seat?: string;
  sequence?: string;
  status?: string;
}

/** Builds a synthetic 60-char M1 boarding pass (specimen data only). */
function buildBcbp(overrides: BuilderOverrides = {}): string {
  const o = {
    format: "M",
    legs: "1",
    surname: "ERIKSSON",
    given: "ANNA MARIA",
    eticket: "E",
    pnr: "ABC123",
    from: "ADD",
    to: "LON",
    carrier: "ET",
    flight: "00712",
    julian: "341",
    compartment: "Y",
    seat: "012A",
    sequence: "00001",
    status: "1",
    ...overrides,
  };

  const name = `${o.surname}/${o.given}`.padEnd(20, " ").slice(0, 20);
  const value =
    o.format.slice(0, 1) +
    o.legs.slice(0, 1) +
    name +
    o.eticket.slice(0, 1) +
    o.pnr.padEnd(7, " ").slice(0, 7) +
    o.from.slice(0, 3) +
    o.to.slice(0, 3) +
    o.carrier.padEnd(3, " ").slice(0, 3) +
    o.flight.padStart(5, "0").slice(0, 5) +
    o.julian.slice(0, 3) +
    o.compartment.slice(0, 1) +
    o.seat.padEnd(4, " ").slice(0, 4) +
    o.sequence.padStart(5, "0").slice(0, 5) +
    o.status.slice(0, 1) +
    "00";

  return value.padEnd(BCBP_MANDATORY_LENGTH, " ").slice(0, BCBP_MANDATORY_LENGTH);
}

const NOW = new Date("2026-12-07T12:00:00Z");

describe("parseBcbp", () => {
  it("parses the mandatory part of a specimen boarding pass", () => {
    const payload = buildBcbp();
    expect(payload).toHaveLength(60);

    const bp = parseBcbp(payload, NOW);

    expect(bp).not.toBeNull();
    expect(bp?.passengerName).toBe("ERIKSSON/ANNA MARIA");
    expect(bp?.surname).toBe("ERIKSSON");
    expect(bp?.givenNames).toBe("ANNA MARIA");
    expect(bp?.from).toBe("ADD");
    expect(bp?.to).toBe("LON");
    expect(bp?.carrier).toBe("ET");
    expect(bp?.flightNumber).toBe("00712");
    expect(bp?.julianDate).toBe("341");
    expect(bp?.seat).toBe("012A");
    expect(bp?.sequence).toBe("00001");
    expect(bp?.pnr).toBe("ABC123");
  });

  it("ignores the trailing conditional part", () => {
    const bp = parseBcbp(`${buildBcbp()}XXCONDITIONAL`, NOW);
    expect(bp?.surname).toBe("ERIKSSON");
  });

  it("rejects payloads shorter than 60 characters", () => {
    expect(parseBcbp("M1ERIKSSON/ANN", NOW)).toBeNull();
  });

  it("rejects a payload that is not a boarding pass format code", () => {
    const payload = `X${buildBcbp().slice(1)}`;
    expect(parseBcbp(payload, NOW)).toBeNull();
  });

  it("rejects a name without the surname/given separator", () => {
    const payload = buildBcbp();
    const noSlash = `${payload.slice(0, 2)}${"NOSLASHERIKSSONANN".slice(0, 20)}${payload.slice(22)}`;
    expect(parseBcbp(noSlash, NOW)).toBeNull();
  });
});

describe("julianToIso", () => {
  it("resolves day-of-year to the year closest to now", () => {
    expect(julianToIso("341", NOW)).toBe("2026-12-07");
    expect(julianToIso("045", NOW)).toBe("2027-02-14");
  });

  it("rejects day 366 in a window with no leap year", () => {
    expect(julianToIso("366", NOW)).toBeNull();
  });

  it("rejects malformed day-of-year values", () => {
    expect(julianToIso("000", NOW)).toBeNull();
    expect(julianToIso("abc", NOW)).toBeNull();
  });
});
