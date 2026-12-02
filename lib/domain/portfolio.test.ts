import { describe, expect, it } from "vitest";
import { gainLoss, quantityToMicroShares, valuePositionCents } from "./portfolio";

describe("quantityToMicroShares", () => {
  it("converts whole shares", () => {
    expect(quantityToMicroShares("12")).toBe(12_000_000n);
  });

  it("converts fractional shares", () => {
    expect(quantityToMicroShares("0.5")).toBe(500_000n);
    expect(quantityToMicroShares("12.25")).toBe(12_250_000n);
  });

  it("keeps all six decimals", () => {
    expect(quantityToMicroShares("12.345678")).toBe(12_345_678n);
    expect(quantityToMicroShares("0.000001")).toBe(1n);
  });

  it("handles large quantities exactly", () => {
    expect(quantityToMicroShares("999999999999.999999")).toBe(999_999_999_999_999_999n);
  });

  it.each(["", " ", "abc", "-1", "+1", "1e3", "1,000", "1.", ".5", "1.1234567", "1.2.3"])(
    "rejects %j",
    (bad) => {
      expect(() => quantityToMicroShares(bad)).toThrow(RangeError);
    },
  );
});

describe("valuePositionCents", () => {
  it("values whole shares", () => {
    expect(valuePositionCents("10", 15_000)).toBe(150_000);
  });

  it("values fractional shares", () => {
    expect(valuePositionCents("0.4", 333)).toBe(133); // 133.2
    expect(valuePositionCents("12.345678", 17_234)).toBe(212_765); // 212_765.41...
  });

  it("rounds half up at the boundary", () => {
    expect(valuePositionCents("0.5", 333)).toBe(167); // 166.5
    expect(valuePositionCents("1.5", 101)).toBe(152); // 151.5
    expect(valuePositionCents("0.000005", 100_000)).toBe(1); // 0.5
  });

  it("rounds down just below the boundary", () => {
    expect(valuePositionCents("0.499999", 333)).toBe(166); // 166.499667
    expect(valuePositionCents("0.000004", 100_000)).toBe(0); // 0.4
  });

  it("is zero when the price is zero", () => {
    expect(valuePositionCents("10", 0)).toBe(0);
  });

  it("throws RangeError when the result is not a safe integer", () => {
    expect(() => valuePositionCents("999999999999", 99_999_999_999)).toThrow(RangeError);
  });

  it("rejects a price that is not a non-negative integer", () => {
    expect(() => valuePositionCents("1", 1.5)).toThrow(RangeError);
    expect(() => valuePositionCents("1", -1)).toThrow(RangeError);
  });

  it("rejects a bad quantity", () => {
    expect(() => valuePositionCents("abc", 100)).toThrow(RangeError);
  });
});

describe("gainLoss", () => {
  it("reports a gain in cents and basis points", () => {
    expect(gainLoss(12_000, 10_000)).toEqual({ gainCents: 2_000, percentBps: 2_000 });
  });

  it("reports a loss as negatives", () => {
    expect(gainLoss(9_000, 10_000)).toEqual({ gainCents: -1_000, percentBps: -1_000 });
  });

  it("reports break-even as zero", () => {
    expect(gainLoss(10_000, 10_000)).toEqual({ gainCents: 0, percentBps: 0 });
  });

  it("has no percentage when the cost basis is zero", () => {
    expect(gainLoss(5_000, 0)).toEqual({ gainCents: 5_000, percentBps: null });
    expect(gainLoss(0, 0)).toEqual({ gainCents: 0, percentBps: null });
  });

  it("rounds basis points half away from zero", () => {
    expect(gainLoss(4, 3).percentBps).toBe(3_333); // 3333.33
    expect(gainLoss(5, 3).percentBps).toBe(6_667); // 6666.67
    expect(gainLoss(33, 32).percentBps).toBe(313); // 312.5 exactly
    expect(gainLoss(31, 32).percentBps).toBe(-313); // -312.5 exactly
  });

  it("handles a total loss", () => {
    expect(gainLoss(0, 10_000)).toEqual({ gainCents: -10_000, percentBps: -10_000 });
  });

  it("rejects values that are not non-negative integers", () => {
    expect(() => gainLoss(1.5, 100)).toThrow(RangeError);
    expect(() => gainLoss(100, -1)).toThrow(RangeError);
  });
});
