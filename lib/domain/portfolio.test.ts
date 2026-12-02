import { describe, expect, it } from "vitest";
import { quantityToMicroShares } from "./portfolio";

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
