import { describe, expect, it } from "vitest";
import { formatBps, formatCents, formatUtcTimestamp } from "./format";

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
