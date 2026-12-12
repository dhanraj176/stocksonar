import { describe, expect, it } from "vitest";
import { factCents, growthBps, marginBps } from "./company-facts";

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
