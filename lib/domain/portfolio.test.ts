import { describe, expect, it } from "vitest";
import {
  allocationWarnings,
  gainLoss,
  MAX_POSITION_BPS,
  MAX_SECTOR_BPS,
  quantityToMicroShares,
  summarizePortfolio,
  valuePositionCents,
} from "./portfolio";
import type { Sector } from "./sectors";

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

  it("returns a null percentage, not an error, when it does not fit a safe integer", () => {
    expect(gainLoss(Number.MAX_SAFE_INTEGER, 1)).toEqual({
      gainCents: Number.MAX_SAFE_INTEGER - 1,
      percentBps: null,
    });
    expect(gainLoss(0, 1)).toEqual({ gainCents: -1, percentBps: -10_000 });
  });

  it("rejects values that are not non-negative integers", () => {
    expect(() => gainLoss(1.5, 100)).toThrow(RangeError);
    expect(() => gainLoss(100, -1)).toThrow(RangeError);
  });
});

describe("summarizePortfolio", () => {
  const aapl = { ticker: "AAPL", quantity: "10", costBasisCents: 100_000, priceCents: 15_000 };
  const msft = { ticker: "MSFT", quantity: "0.5", costBasisCents: 10_000, priceCents: 333 };

  it("values each priced position and totals them", () => {
    const summary = summarizePortfolio([aapl, msft]);

    expect(summary.positions.map((p) => [p.ticker, p.valueCents])).toEqual([
      ["AAPL", 150_000],
      ["MSFT", 167], // 166.5 rounds half up
    ]);
    expect(summary.totals).toEqual({
      valueCents: 150_167,
      costBasisCents: 110_000,
      gainCents: 40_167,
      percentBps: 3_652, // 40167 / 110000 = 36.52%
    });
    expect(summary.unpricedTickers).toEqual([]);
  });

  it("makes the rows add up to the total", () => {
    const rows = [
      { ticker: "A", quantity: "0.5", costBasisCents: 0, priceCents: 333 },
      { ticker: "B", quantity: "0.5", costBasisCents: 0, priceCents: 333 },
      { ticker: "C", quantity: "0.5", costBasisCents: 0, priceCents: 333 },
    ];
    const summary = summarizePortfolio(rows);
    const sum = summary.positions.reduce((acc, p) => acc + (p.valueCents ?? 0), 0);

    expect(summary.totals?.valueCents).toBe(sum);
    expect(sum).toBe(501); // 3 x 167, not round(499.5)
  });

  it("gives each position its own gain or loss", () => {
    const [first] = summarizePortfolio([aapl]).positions;

    expect(first).toMatchObject({
      valueCents: 150_000,
      gainCents: 50_000,
      percentBps: 5_000,
    });
  });

  it("leaves unpriced positions out of every total and lists them", () => {
    const unpriced = { ticker: "ZZZZ", quantity: "5", costBasisCents: 99_999, priceCents: null };
    const summary = summarizePortfolio([aapl, unpriced]);

    expect(summary.unpricedTickers).toEqual(["ZZZZ"]);
    expect(summary.totals).toEqual({
      valueCents: 150_000,
      costBasisCents: 100_000, // the unpriced cost basis is NOT included
      gainCents: 50_000,
      percentBps: 5_000,
    });
    expect(summary.positions.find((p) => p.ticker === "ZZZZ")).toMatchObject({
      priceCents: null,
      valueCents: null,
      gainCents: null,
      percentBps: null,
    });
  });

  it("has no totals when nothing is priced", () => {
    const summary = summarizePortfolio([{ ...aapl, priceCents: null }]);

    expect(summary.totals).toBeNull();
    expect(summary.unpricedTickers).toEqual(["AAPL"]);
  });

  it("handles an empty portfolio", () => {
    expect(summarizePortfolio([])).toEqual({ positions: [], totals: null, unpricedTickers: [] });
  });

  it("keeps the input order", () => {
    const summary = summarizePortfolio([msft, aapl]);

    expect(summary.positions.map((p) => p.ticker)).toEqual(["MSFT", "AAPL"]);
  });
});

describe("allocationWarnings: position rule", () => {
  const holding = (ticker: string, valueCents: number | null) => ({
    ticker,
    valueCents,
    sector: null,
  });

  it("uses a 25% threshold", () => {
    expect(MAX_POSITION_BPS).toBe(2_500);
  });

  it("warns when one position is above 25% of the priced total", () => {
    const warnings = allocationWarnings([
      holding("A", 2_500),
      holding("B", 2_500),
      holding("C", 2_500),
      holding("BIG", 2_600),
    ]);

    // BIG is 2600 / 10100 = 25.74%; the others are 24.75%.
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ kind: "position", ticker: "BIG", shareBps: 2_574 });
  });

  it("warns for every position above the limit, largest first", () => {
    const warnings = allocationWarnings([holding("AAPL", 2_600), holding("MSFT", 7_400)]);
    const tickers = warnings.map((w) => (w.kind === "position" ? w.ticker : null));

    expect(tickers).toEqual(["MSFT", "AAPL"]);
  });

  it("does not warn at exactly 25%", () => {
    const warnings = allocationWarnings([
      holding("A", 2_500),
      holding("B", 2_500),
      holding("C", 2_500),
      holding("D", 2_500),
    ]);

    expect(warnings).toEqual([]);
  });

  it("warns just above 25% even when the rounded share shows 25.00%", () => {
    // 2_500_001 / 10_000_000 = 25.00001%, which rounds to 2500 bps but is strictly above.
    const warnings = allocationWarnings([
      holding("A", 2_500_001),
      holding("B", 2_499_999),
      holding("C", 2_500_000),
      holding("D", 2_500_000),
    ]);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ kind: "position", ticker: "A", shareBps: 2_500 });
  });

  it("ignores unpriced positions in both the numerator and the total", () => {
    const priced = [holding("A", 2_500), holding("B", 2_500), holding("C", 2_500), holding("D", 2_500)];
    const warnings = allocationWarnings([...priced, holding("UNPRICED", null)]);

    expect(warnings).toEqual([]); // still exactly 25% each; the unpriced one counts for nothing
  });

  it("gives no warnings when no position is priced", () => {
    expect(allocationWarnings([])).toEqual([]);
    expect(allocationWarnings([holding("A", null)])).toEqual([]);
  });

  it("does not warn for a single position worth zero", () => {
    expect(allocationWarnings([holding("A", 0)])).toEqual([]);
  });
});

describe("allocationWarnings: sector rule", () => {
  const holding = (ticker: string, valueCents: number | null, sector: Sector | null) => ({
    ticker,
    valueCents,
    sector,
  });
  const SIX_OTHER_SECTORS = [
    holding("H", 1_000, "Healthcare"),
    holding("F", 1_000, "Financials"),
    holding("E", 1_000, "Energy"),
    holding("C", 1_000, "Consumer"),
    holding("I", 1_000, "Industrials"),
    holding("U", 1_000, "Utilities"),
  ];
  const sectorWarnings = (warnings: ReturnType<typeof allocationWarnings>) =>
    warnings.filter((w) => w.kind === "sector");

  it("uses a 40% threshold", () => {
    expect(MAX_SECTOR_BPS).toBe(4_000);
  });

  it("warns when a sector is above 40% of the priced total", () => {
    const warnings = allocationWarnings([
      holding("T1", 2_100, "Technology"),
      holding("T2", 2_000, "Technology"),
      ...SIX_OTHER_SECTORS,
    ]);

    // 4100 / 10100 = 40.59%
    expect(sectorWarnings(warnings)).toEqual([
      expect.objectContaining({ kind: "sector", sector: "Technology", shareBps: 4_059 }),
    ]);
  });

  it("does not warn at exactly 40%", () => {
    const warnings = allocationWarnings([
      holding("T1", 2_000, "Technology"),
      holding("T2", 2_000, "Technology"),
      ...SIX_OTHER_SECTORS,
    ]);

    expect(warnings).toEqual([]);
  });

  it("adds up positions in the same sector", () => {
    // each position is 20%, under the position limit, but together they are 60%
    const warnings = allocationWarnings([
      holding("T1", 2_000, "Technology"),
      holding("T2", 2_000, "Technology"),
      holding("T3", 2_000, "Technology"),
      holding("H1", 2_000, "Healthcare"),
      holding("F1", 2_000, "Financials"),
    ]);

    expect(warnings.map((w) => w.kind)).toEqual(["sector"]);
    expect(warnings[0]).toMatchObject({ sector: "Technology", shareBps: 6_000 });
  });

  it("ignores unclassified positions, however many there are", () => {
    const warnings = allocationWarnings([
      ...[1, 2, 3, 4, 5].map((n) => holding(`N${n}`, 1_000, null)),
      holding("H", 1_000, "Healthcare"),
      holding("F", 1_000, "Financials"),
      holding("E", 1_000, "Energy"),
      holding("C", 1_000, "Consumer"),
      holding("I", 1_000, "Industrials"),
    ]);

    expect(warnings).toEqual([]);
  });

  it("ignores the catch-all Other sector", () => {
    const warnings = allocationWarnings([
      ...[1, 2, 3, 4, 5].map((n) => holding(`O${n}`, 1_000, "Other")),
      holding("H", 1_000, "Healthcare"),
      holding("F", 1_000, "Financials"),
      holding("E", 1_000, "Energy"),
      holding("C", 1_000, "Consumer"),
      holding("I", 1_000, "Industrials"),
    ]);

    expect(warnings).toEqual([]);
  });

  it("ignores unpriced positions", () => {
    const warnings = allocationWarnings([
      holding("T1", null, "Technology"),
      holding("T2", null, "Technology"),
      ...SIX_OTHER_SECTORS,
    ]);

    expect(warnings).toEqual([]);
  });

  it("lists position warnings before sector warnings", () => {
    const warnings = allocationWarnings([
      holding("BIG", 6_000, "Technology"),
      holding("H", 2_000, "Healthcare"),
      holding("F", 2_000, "Financials"),
    ]);

    expect(warnings.map((w) => w.kind)).toEqual(["position", "sector"]);
  });
});

describe("allocationWarnings: wording", () => {
  // Research, not advice: a warning describes the evidence and never tells anyone what to do.
  const FORBIDDEN = /\b(buy|sell|hold|should|must|recommend\w*|advi[cs]\w*|consider|trim|reduce|diversif\w*)\b/i;

  const messages = [
    ...allocationWarnings([
      { ticker: "AAPL", valueCents: 9_000, sector: "Technology" },
      { ticker: "MSFT", valueCents: 1_000, sector: "Technology" },
    ]),
    ...allocationWarnings([
      { ticker: "BRK.B", valueCents: 3_000, sector: "Financials" },
      { ticker: "JPM", valueCents: 3_000, sector: "Financials" },
      { ticker: "XOM", valueCents: 4_000, sector: "Energy" },
    ]),
  ].map((w) => w.message);

  it("covers both kinds of warning", () => {
    expect(messages.length).toBeGreaterThanOrEqual(4);
    expect(messages.some((m) => m.includes("single-position"))).toBe(true);
    expect(messages.some((m) => m.includes("single-sector"))).toBe(true);
  });

  it.each(messages)("states facts only: %s", (message) => {
    expect(message).not.toMatch(FORBIDDEN);
    expect(message).toMatch(/\d+\.\d{2}%/); // names the measured share
  });

  it("the check itself catches advice", () => {
    expect("You should sell AAPL").toMatch(FORBIDDEN);
    expect("Consider reducing exposure").toMatch(FORBIDDEN);
    expect("AAPL is 90.00% of your priced holdings").not.toMatch(FORBIDDEN);
  });
});
