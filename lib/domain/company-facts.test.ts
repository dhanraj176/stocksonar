import { describe, expect, it } from "vitest";
import { classifyPeriod, factCents, growthBps, isYearAgo, marginBps } from "./company-facts";

describe("factCents", () => {
  it("converts whole dollars to cents", () => {
    expect(factCents(365_817_000_000)).toBe(36_581_700_000_000);
    expect(factCents(0)).toBe(0);
  });

  it("keeps the sign of losses and outflows", () => {
    expect(factCents(-1_200_000_000)).toBe(-120_000_000_000);
    expect(factCents(-0.5)).toBe(-50);
  });

  it("converts up to two decimals through the digits, not by multiplying", () => {
    expect(factCents(6.08)).toBe(608);
    expect(factCents(1.1)).toBe(110);
    // 0.29 * 100 is 28.999999999999996 in floating point.
    expect(factCents(0.29)).toBe(29);
  });

  it("never returns negative zero", () => {
    expect(Object.is(factCents(-0), 0)).toBe(true);
  });

  it("fails closed with null for more than two decimals", () => {
    expect(factCents(1.234)).toBeNull();
  });

  it("fails closed with null for values that aren't plain finite numbers", () => {
    expect(factCents(Number.NaN)).toBeNull();
    expect(factCents(Number.POSITIVE_INFINITY)).toBeNull();
    // String(1e21) is "1e+21".
    expect(factCents(1e21)).toBeNull();
  });

  it("fails closed with null when the cents would pass Number.MAX_SAFE_INTEGER", () => {
    expect(factCents(90_071_992_547_409)).toBe(9_007_199_254_740_900);
    expect(factCents(90_071_992_547_410)).toBeNull();
    expect(factCents(-90_071_992_547_410)).toBeNull();
  });
});

describe("growthBps", () => {
  it("gives the change versus a positive prior value in basis points", () => {
    // AAPL revenue, fiscal 2026 vs 2025, in cents: +15.0598...% rounds to 1506.
    expect(growthBps(47_883_400_000_000, 41_616_100_000_000)).toBe(1_506);
    expect(growthBps(120_000_000_000, 240_000_000_000)).toBe(-5_000);
    expect(growthBps(5, 5)).toBe(0);
  });

  it("is exact past 2^53 / 10000, where float math would lose digits", () => {
    expect(growthBps(9_007_199_254_740_991, 9_007_199_254_740_990)).toBe(0);
    expect(growthBps(9_007_199_254_740_991, 4_503_599_627_370_496)).toBe(10_000);
  });

  it("rounds half away from zero, so a fall rounds like a rise of the same size", () => {
    expect(growthBps(20_001, 20_000)).toBe(1);
    expect(growthBps(19_999, 20_000)).toBe(-1);
    expect(growthBps(40_001, 40_000)).toBe(0);
  });

  it("gives a fall to a loss as a percentage of the positive prior value", () => {
    expect(growthBps(-120_000_000_000, 240_000_000_000)).toBe(-15_000);
  });

  it("is null when the prior value is zero or negative, where a percentage means nothing", () => {
    expect(growthBps(100, 0)).toBeNull();
    expect(growthBps(100, -50)).toBeNull();
  });

  it("is null instead of an unsafe number", () => {
    expect(growthBps(Number.MAX_SAFE_INTEGER, 1)).toBeNull();
  });
});

describe("marginBps", () => {
  it("gives a part of revenue in basis points", () => {
    expect(marginBps(4_371_800_000_000, 9_403_600_000_000)).toBe(4_649);
    expect(marginBps(0, 9_403_600_000_000)).toBe(0);
  });

  it("keeps a negative margin negative, rounded half away from zero", () => {
    expect(marginBps(-120_000_000_000, 8_577_700_000_000)).toBe(-140);
    expect(marginBps(-1, 20_000)).toBe(-1);
    expect(marginBps(1, 20_000)).toBe(1);
  });

  it("is exact for revenue past 2^53 / 10000", () => {
    expect(marginBps(4_503_599_627_370_496, 9_007_199_254_740_991)).toBe(5_000);
  });

  it("is null when revenue is zero or negative", () => {
    expect(marginBps(100, 0)).toBeNull();
    expect(marginBps(100, -100)).toBeNull();
  });
});

describe("classifyPeriod", () => {
  it("calls a 52- or 53-week fiscal year annual", () => {
    expect(classifyPeriod("2024-09-29", "2025-09-27")).toBe("annual"); // 363 days
    expect(classifyPeriod("2022-09-25", "2023-09-30")).toBe("annual"); // 370 days
    expect(classifyPeriod("2025-01-01", "2025-12-31")).toBe("annual");
  });

  it("calls a 13- or 14-week quarter a quarter", () => {
    expect(classifyPeriod("2025-03-30", "2025-06-28")).toBe("quarter"); // 90 days
    expect(classifyPeriod("2025-01-01", "2025-03-31")).toBe("quarter"); // 89 days
    expect(classifyPeriod("2022-09-25", "2022-12-31")).toBe("quarter"); // 97 days
  });

  it("calls a value with no start an instant", () => {
    expect(classifyPeriod(null, "2026-06-27")).toBe("instant");
  });

  it("ignores year-to-date periods in a 10-Q", () => {
    expect(classifyPeriod("2024-09-29", "2025-03-29")).toBeNull(); // 6 months
    expect(classifyPeriod("2024-09-29", "2025-06-28")).toBeNull(); // 9 months
  });

  it("keeps annual to 350-380 days and quarters to 80-100 days, inclusive", () => {
    expect(classifyPeriod("2025-01-01", "2025-12-17")).toBe("annual"); // 350
    expect(classifyPeriod("2025-01-01", "2025-12-16")).toBeNull(); // 349
    expect(classifyPeriod("2025-01-01", "2026-01-16")).toBe("annual"); // 380
    expect(classifyPeriod("2025-01-01", "2026-01-17")).toBeNull(); // 381
    expect(classifyPeriod("2025-01-01", "2025-03-22")).toBe("quarter"); // 80
    expect(classifyPeriod("2025-01-01", "2025-03-21")).toBeNull(); // 79
    expect(classifyPeriod("2025-01-01", "2025-04-11")).toBe("quarter"); // 100
    expect(classifyPeriod("2025-01-01", "2025-04-12")).toBeNull(); // 101
  });

  it("is null for an end before the start or a date that isn't a calendar date", () => {
    expect(classifyPeriod("2025-06-28", "2025-03-30")).toBeNull();
    expect(classifyPeriod("2025-02-30", "2025-05-30")).toBeNull();
    expect(classifyPeriod(null, "June 2026")).toBeNull();
  });
});

describe("isYearAgo", () => {
  it("matches period ends 350 to 380 days apart, inclusive", () => {
    expect(isYearAgo("2026-06-27", "2025-06-28")).toBe(true); // 364
    expect(isYearAgo("2023-09-30", "2022-09-24")).toBe(true); // 371
    expect(isYearAgo("2025-12-17", "2025-01-01")).toBe(true); // 350
    expect(isYearAgo("2025-12-16", "2025-01-01")).toBe(false); // 349
    expect(isYearAgo("2026-01-16", "2025-01-01")).toBe(true); // 380
    expect(isYearAgo("2026-01-17", "2025-01-01")).toBe(false); // 381
  });

  it("is false for a later or same-year date, or a date that isn't a calendar date", () => {
    expect(isYearAgo("2025-06-28", "2026-06-27")).toBe(false);
    expect(isYearAgo("2026-06-27", "2025-09-27")).toBe(false);
    expect(isYearAgo("2026-06-27", "2025-13-01")).toBe(false);
  });
});
