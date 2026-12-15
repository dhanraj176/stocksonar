import { describe, expect, it } from "vitest";
import { formatBps, formatCents, formatCompactCents, formatShares, formatUtcTimestamp, formatWholePercent } from "./format";

describe("formatCents", () => {
  it("formats whole dollars with two decimals", () => {
    expect(formatCents(500)).toBe("$5.00");
  });

  it("adds thousands separators", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(100000000)).toBe("$1,000,000.00");
  });

  it("pads cents", () => {
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(105)).toBe("$1.05");
  });

  it("formats zero", () => {
    expect(formatCents(0)).toBe("$0.00");
  });

  it("formats negatives with a leading minus", () => {
    expect(formatCents(-123456)).toBe("-$1,234.56");
  });

  it("shows an explicit plus when signed", () => {
    expect(formatCents(1230, { signed: true })).toBe("+$12.30");
    expect(formatCents(-1230, { signed: true })).toBe("-$12.30");
    expect(formatCents(0, { signed: true })).toBe("$0.00");
  });
});

describe("formatBps", () => {
  it("formats basis points as a percentage with two decimals", () => {
    expect(formatBps(1234)).toBe("12.34%");
    expect(formatBps(5)).toBe("0.05%");
    expect(formatBps(10000)).toBe("100.00%");
  });

  it("formats negatives", () => {
    expect(formatBps(-1234)).toBe("-12.34%");
  });

  it("formats zero without a sign", () => {
    expect(formatBps(0)).toBe("0.00%");
    expect(formatBps(0, { signed: true })).toBe("0.00%");
  });

  it("shows an explicit plus when signed", () => {
    expect(formatBps(1234, { signed: true })).toBe("+12.34%");
    expect(formatBps(-1234, { signed: true })).toBe("-12.34%");
  });
});

describe("formatWholePercent", () => {
  it("formats basis points as a whole percent", () => {
    expect(formatWholePercent(6000)).toBe("60%");
    expect(formatWholePercent(10000)).toBe("100%");
    expect(formatWholePercent(0)).toBe("0%");
  });

  it("rounds half up", () => {
    expect(formatWholePercent(4549)).toBe("45%");
    expect(formatWholePercent(4550)).toBe("46%");
    expect(formatWholePercent(49)).toBe("0%");
    expect(formatWholePercent(50)).toBe("1%");
  });

  it("throws RangeError for anything but a non-negative integer", () => {
    expect(() => formatWholePercent(12.5)).toThrow(RangeError);
    expect(() => formatWholePercent(-100)).toThrow(RangeError);
  });
});

describe("formatUtcTimestamp", () => {
  it("formats a UTC ISO string to the minute", () => {
    expect(formatUtcTimestamp("2026-12-02T14:31:00.000Z")).toBe("2026-12-02 14:31 UTC");
  });

  it("converts an offset to UTC", () => {
    expect(formatUtcTimestamp("2026-12-02T09:31:45-05:00")).toBe("2026-12-02 14:31 UTC");
  });

  it("truncates seconds rather than rounding", () => {
    expect(formatUtcTimestamp("2026-12-02T14:31:59Z")).toBe("2026-12-02 14:31 UTC");
  });

  it("throws RangeError for something that is not a date", () => {
    expect(() => formatUtcTimestamp("yesterday")).toThrow(RangeError);
  });
});

describe("formatShares", () => {
  it("trims trailing zeros and the dot", () => {
    expect(formatShares("10.000000")).toBe("10");
    expect(formatShares("2.500000")).toBe("2.5");
    expect(formatShares("12.345678")).toBe("12.345678");
    expect(formatShares("0.100000")).toBe("0.1");
  });

  it("leaves whole numbers alone, including ones ending in zero", () => {
    expect(formatShares("10")).toBe("10");
    expect(formatShares("100")).toBe("100");
    expect(formatShares("100.0")).toBe("100");
  });

  it("keeps a leading zero before the dot", () => {
    expect(formatShares("0.000001")).toBe("0.000001");
  });

  it("rejects anything that is not a plain decimal string", () => {
    for (const bad of ["", "abc", "-1", "1e3", "1,000", ".5", "1."]) {
      expect(() => formatShares(bad)).toThrow(RangeError);
    }
  });
});

describe("formatCompactCents", () => {
  it("shows $1 billion or more in billions, to the cent of a billion", () => {
    expect(formatCompactCents(47_883_400_000_000)).toBe("$478.83 billion");
    expect(formatCompactCents(150_000_000_000)).toBe("$1.50 billion");
  });

  it("shows $1 million up to $1 billion in millions", () => {
    expect(formatCompactCents(45_025_000_000)).toBe("$450.25 million");
    expect(formatCompactCents(99_999_400_000)).toBe("$999.99 million");
  });

  it("drops .00 on round amounts", () => {
    expect(formatCompactCents(500_000_000_000)).toBe("$5 billion");
    expect(formatCompactCents(100_000_000)).toBe("$1 million");
  });

  it("rounds half up on the digits, with integer math only", () => {
    // $132.175 billion and $35.695 billion sit exactly on the half.
    expect(formatCompactCents(13_217_500_000_000)).toBe("$132.18 billion");
    expect(formatCompactCents(3_569_500_000_000)).toBe("$35.70 billion");
    expect(formatCompactCents(3_593_400_000_000)).toBe("$35.93 billion");
  });

  it("moves to billions when millions would round up to 1,000", () => {
    expect(formatCompactCents(99_999_500_000)).toBe("$1 billion");
    expect(formatCompactCents(99_999_999_999)).toBe("$1 billion");
  });

  it("groups thousands of billions and handles the largest safe amount", () => {
    expect(formatCompactCents(123_456_000_000_000)).toBe("$1,234.56 billion");
    expect(formatCompactCents(Number.MAX_SAFE_INTEGER)).toBe("$90,071.99 billion");
  });

  it("keeps the sign, rounding a negative amount like a positive one", () => {
    expect(formatCompactCents(-120_000_000_000)).toBe("-$1.20 billion");
    expect(formatCompactCents(-45_025_000_000)).toBe("-$450.25 million");
    expect(formatCompactCents(-13_217_500_000_000)).toBe("-$132.18 billion");
  });

  it("formats amounts under $1 million exactly, like formatCents", () => {
    expect(formatCompactCents(99_999_999)).toBe("$999,999.99");
    expect(formatCompactCents(898)).toBe("$8.98");
    expect(formatCompactCents(-50)).toBe("-$0.50");
    expect(formatCompactCents(0)).toBe("$0.00");
  });

  it("throws RangeError for anything but integer cents", () => {
    expect(() => formatCompactCents(1.5)).toThrow(RangeError);
    expect(() => formatCompactCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
});
