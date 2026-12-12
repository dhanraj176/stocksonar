import { describe, expect, it } from "vitest";
import { factCents } from "./company-facts";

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
