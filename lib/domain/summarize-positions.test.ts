import { describe, expect, it } from "vitest";
import { summarizePositions } from "./summarize-positions";

const p = (ticker: string, costBasisCents: number) => ({ ticker, costBasisCents });

describe("summarizePositions", () => {
  it("returns zeros, an empty label and no largest position when there are no positions", () => {
    expect(summarizePositions([])).toEqual({ count: 0, tickersLabel: "", totalCostCents: 0, largest: null });
  });

  it("gives one position 100% of cost", () => {
    expect(summarizePositions([p("AAPL", 150_000)])).toEqual({
      count: 1,
      tickersLabel: "AAPL",
      totalCostCents: 150_000,
      largest: { ticker: "AAPL", shareOfCostBps: 10_000 },
    });
  });

  it("sums the cost, lists tickers by cost (highest first) and finds the largest share", () => {
    const summary = summarizePositions([p("MSFT", 20_000), p("AAPL", 60_000), p("NVDA", 20_000)]);
    expect(summary.count).toBe(3);
    expect(summary.totalCostCents).toBe(100_000);
    expect(summary.tickersLabel).toBe("AAPL, MSFT, NVDA");
    expect(summary.largest).toEqual({ ticker: "AAPL", shareOfCostBps: 6_000 });
  });

  it('lists only the first 3 tickers by cost, then "+N more"', () => {
    const summary = summarizePositions([
      p("KO", 1_000),
      p("AAPL", 5_000),
      p("MSFT", 4_000),
      p("NVDA", 3_000),
      p("PEP", 2_000),
    ]);
    expect(summary.count).toBe(5);
    expect(summary.tickersLabel).toBe("AAPL, MSFT, NVDA +2 more");
  });

  it("breaks a tie on cost by the alphabetically first ticker, whatever the input order", () => {
    const summary = summarizePositions([p("MSFT", 50_000), p("GOOG", 10_000), p("AAPL", 50_000)]);
    expect(summary.largest).toEqual({ ticker: "AAPL", shareOfCostBps: 4_545 });
    expect(summary.tickersLabel).toBe("AAPL, MSFT, GOOG");
  });

  it("rounds the share half up to whole basis points", () => {
    // 2/3 of cost is 6666.67 bps -> 6667; 1/8 is exactly 1250.
    expect(summarizePositions([p("A", 2), p("B", 1)]).largest).toEqual({ ticker: "A", shareOfCostBps: 6_667 });
    expect(summarizePositions([p("A", 1), p("B", 7)]).largest).toEqual({ ticker: "B", shareOfCostBps: 8_750 });
  });

  it("counts a zero-cost position and lists it last", () => {
    const summary = summarizePositions([p("FREE", 0), p("AAPL", 1_000)]);
    expect(summary.count).toBe(2);
    expect(summary.totalCostCents).toBe(1_000);
    expect(summary.tickersLabel).toBe("AAPL, FREE");
    expect(summary.largest).toEqual({ ticker: "AAPL", shareOfCostBps: 10_000 });
  });

  it("gives a 0% share when every position cost nothing, instead of dividing by zero", () => {
    expect(summarizePositions([p("ZZZ", 0), p("FREE", 0)]).largest).toEqual({ ticker: "FREE", shareOfCostBps: 0 });
  });

  it("stays exact for large values whose share math would overflow a JS number", () => {
    const summary = summarizePositions([p("BIG", 3_000_000_000_000_000), p("SMALL", 1_000_000_000_000_000)]);
    expect(summary.totalCostCents).toBe(4_000_000_000_000_000);
    expect(summary.largest).toEqual({ ticker: "BIG", shareOfCostBps: 7_500 });
  });

  it("throws RangeError when the total cost is beyond Number.MAX_SAFE_INTEGER", () => {
    expect(() => summarizePositions([p("A", Number.MAX_SAFE_INTEGER), p("B", 1)])).toThrow(RangeError);
  });

  it("throws RangeError for a cost that isn't a non-negative integer number of cents", () => {
    expect(() => summarizePositions([p("A", -1)])).toThrow(RangeError);
    expect(() => summarizePositions([p("A", 1.5)])).toThrow(RangeError);
  });
});
