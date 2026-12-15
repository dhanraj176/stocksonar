import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONCEPT_UNITS,
  FACT_CONCEPTS,
  classifyPeriod,
  factCents,
  growthBps,
  isYearAgo,
  marginBps,
  selectFilingFacts,
  type CompanyFacts,
  type Fact,
} from "./company-facts";

/** Test-only: a saved company facts response in the shape the EDGAR client returns. */
function fixtureFacts(name: string): CompanyFacts {
  type RawFact = { start?: string; end: string; val: number; accn: string; form: string; filed: string; frame?: string };
  const raw = JSON.parse(readFileSync(new URL(`../data/fixtures/edgar/${name}`, import.meta.url), "utf8")) as {
    facts: { "us-gaap": Record<string, { units: Record<string, RawFact[]> }> };
  };
  const facts: CompanyFacts = {};
  for (const concept of FACT_CONCEPTS) {
    const list = raw.facts["us-gaap"][concept]?.units[CONCEPT_UNITS[concept]];
    if (!list) continue;
    facts[concept] = list.map((f) => ({
      start: f.start ?? null,
      end: f.end,
      val: f.val,
      accn: f.accn,
      form: f.form,
      filed: f.filed,
      frame: f.frame ?? null,
    }));
  }
  return facts;
}

const AAPL_10K = "0000320193-26-000026";

function fact(overrides: Partial<Fact> = {}): Fact {
  return {
    start: "2025-01-01",
    end: "2025-12-31",
    val: 1_000,
    accn: "0000000001-26-000001",
    form: "10-K",
    filed: "2026-02-20",
    frame: null,
    ...overrides,
  };
}

function annualOf(facts: CompanyFacts) {
  return selectFilingFacts(facts).filter((filing) => filing.kind === "annual");
}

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

describe("selectFilingFacts: the annual filing", () => {
  const [annual] = annualOf(fixtureFacts("companyfacts-aapl.json"));

  it("takes the latest 10-K and its two latest fiscal years", () => {
    expect(annual).toMatchObject({
      accessionNumber: AAPL_10K,
      form: "10-K",
      filed: "2026-11-03",
      kind: "annual",
      period: { start: "2025-09-28", end: "2026-09-26" },
      priorPeriod: { start: "2024-09-29", end: "2025-09-27" },
    });
  });

  it("gives every metric for both years in cents, with the growth computed in code", () => {
    expect(annual.metrics).toEqual([
      {
        metric: "revenue",
        concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
        current: { end: "2026-09-26", cents: 47_883_400_000_000 },
        prior: { end: "2025-09-27", cents: 41_616_100_000_000 },
        growthBps: 1_506,
      },
      {
        metric: "grossProfit",
        concept: "GrossProfit",
        current: { end: "2026-09-26", cents: 23_360_200_000_000 },
        prior: { end: "2025-09-27", cents: 19_520_100_000_000 },
        growthBps: 1_967,
      },
      {
        metric: "operatingIncome",
        concept: "OperatingIncomeLoss",
        current: { end: "2026-09-26", cents: 15_806_300_000_000 },
        prior: { end: "2025-09-27", cents: 13_305_000_000_000 },
        growthBps: 1_880,
      },
      {
        metric: "netIncome",
        concept: "NetIncomeLoss",
        current: { end: "2026-09-26", cents: 13_217_500_000_000 },
        prior: { end: "2025-09-27", cents: 11_201_000_000_000 },
        growthBps: 1_800,
      },
      {
        metric: "dilutedEps",
        concept: "EarningsPerShareDiluted",
        current: { end: "2026-09-26", cents: 898 },
        prior: { end: "2025-09-27", cents: 746 },
        growthBps: 2_038,
      },
      {
        metric: "operatingCashFlow",
        concept: "NetCashProvidedByUsedInOperatingActivities",
        current: { end: "2026-09-26", cents: 14_509_700_000_000 },
        prior: { end: "2025-09-27", cents: 11_148_200_000_000 },
        growthBps: 3_015,
      },
      {
        metric: "cash",
        concept: "CashAndCashEquivalentsAtCarryingValue",
        current: { end: "2026-09-26", cents: 3_630_500_000_000 },
        prior: { end: "2025-09-27", cents: 3_593_400_000_000 },
        growthBps: 103,
      },
      {
        metric: "longTermDebt",
        concept: "LongTermDebtNoncurrent",
        current: { end: "2026-09-26", cents: 6_820_800_000_000 },
        prior: { end: "2025-09-27", cents: 7_832_800_000_000 },
        growthBps: -1_292,
      },
    ]);
  });

  it("computes gross, operating and net margin over revenue for both years", () => {
    expect(annual.margins).toEqual([
      { margin: "gross", currentBps: 4_879, priorBps: 4_691 },
      { margin: "operating", currentBps: 3_301, priorBps: 3_197 },
      { margin: "net", currentBps: 2_760, priorBps: 2_692 },
    ]);
  });

  it("uses only the chosen filing's facts, never a value another filing reported for the same period", () => {
    const facts = fixtureFacts("companyfacts-aapl.json");
    const revenue = facts.RevenueFromContractWithCustomerExcludingAssessedTax ?? [];
    // An older 10-K reported fiscal 2025 too, with a different value here; the 10-Q's later filing date doesn't matter.
    revenue.push(fact({ start: "2024-09-29", end: "2025-09-27", val: 1, accn: "0000320193-25-000079", filed: "2025-10-31" }));
    revenue.push(fact({ start: "2024-09-29", end: "2025-09-27", val: 2, accn: "0000320193-26-000099", form: "10-Q", filed: "2026-12-01" }));

    const [chosen] = annualOf(facts);

    expect(chosen.accessionNumber).toBe(AAPL_10K);
    expect(chosen.metrics[0].prior).toEqual({ end: "2025-09-27", cents: 41_616_100_000_000 });
  });

  it("keeps one fact per concept and period in a filing: the framed one, else the latest filed", () => {
    const base = { accn: "0000000001-26-000001" };
    const framed = annualOf({
      NetIncomeLoss: [fact({ ...base, val: 5, filed: "2026-03-01" }), fact({ ...base, val: 7, frame: "CY2025", filed: "2026-02-20" })],
    });
    const unframed = annualOf({
      NetIncomeLoss: [fact({ ...base, val: 5, filed: "2026-02-20" }), fact({ ...base, val: 9, filed: "2026-03-01" })],
    });

    expect(framed[0].metrics[0].current.cents).toBe(700);
    expect(unframed[0].metrics[0].current.cents).toBe(900);
  });

  it("ignores amendments and other forms", () => {
    const original = fact({ val: 10 });
    const annuals = annualOf({
      NetIncomeLoss: [
        original,
        fact({ val: 20, accn: "0000000001-26-000002", form: "10-K/A", filed: "2026-05-01" }),
        fact({ val: 30, accn: "0000000001-26-000003", form: "8-K", filed: "2026-06-01" }),
      ],
    });

    expect(annuals).toHaveLength(1);
    expect(annuals[0]).toMatchObject({ accessionNumber: original.accn, metrics: [{ current: { cents: 1_000 } }] });
  });

  it("picks the revenue concept per filing, in order: Revenues, contract revenue, SalesRevenueNet", () => {
    const [berkshire] = annualOf(fixtureFacts("companyfacts-brk-b.json"));
    expect(berkshire.metrics[0]).toMatchObject({
      metric: "revenue",
      concept: "Revenues",
      current: { end: "2025-12-31", cents: 37_144_400_000_000 },
      prior: { end: "2024-12-31", cents: 37_143_300_000_000 },
    });

    const [older] = annualOf({ SalesRevenueNet: [fact({ val: 500 })] });
    expect(older.metrics[0]).toMatchObject({ metric: "revenue", concept: "SalesRevenueNet", current: { cents: 50_000 } });
  });

  it("leaves the prior year and its growth out when the filing has no year-ago period", () => {
    const [annual] = annualOf({ NetIncomeLoss: [fact({ val: 10 }), fact({ start: "2023-01-01", end: "2023-12-31", val: 8 })] });

    expect(annual.priorPeriod).toBeNull();
    expect(annual.metrics[0]).toMatchObject({ prior: null, growthBps: null });
  });
});

describe("selectFilingFacts: the quarterly filings", () => {
  const filings = selectFilingFacts(fixtureFacts("companyfacts-aapl.json"));
  const quarters = filings.filter((filing) => filing.kind === "quarter");

  it("comes after the annual filing: the latest 4 10-Qs, newest first", () => {
    expect(filings.map((filing) => filing.kind)).toEqual(["annual", "quarter", "quarter", "quarter", "quarter"]);
    expect(quarters.map(({ accessionNumber, form, filed }) => ({ accessionNumber, form, filed }))).toEqual([
      { accessionNumber: "0000320193-26-000020", form: "10-Q", filed: "2026-07-31" },
      { accessionNumber: "0000320193-26-000013", form: "10-Q", filed: "2026-05-01" },
      { accessionNumber: "0000320193-26-000006", form: "10-Q", filed: "2026-01-30" },
      { accessionNumber: "0000320193-25-000073", form: "10-Q", filed: "2025-08-01" },
    ]);
  });

  it("compares each 10-Q's own quarter with the same quarter a year earlier, from that filing", () => {
    expect(quarters.map(({ period, priorPeriod }) => ({ period, priorPeriod }))).toEqual([
      { period: { start: "2026-03-29", end: "2026-06-27" }, priorPeriod: { start: "2025-03-30", end: "2025-06-28" } },
      { period: { start: "2025-12-28", end: "2026-03-28" }, priorPeriod: { start: "2024-12-29", end: "2025-03-29" } },
      { period: { start: "2025-09-28", end: "2025-12-27" }, priorPeriod: { start: "2024-09-29", end: "2024-12-28" } },
      { period: { start: "2025-03-30", end: "2025-06-28" }, priorPeriod: { start: "2024-03-31", end: "2024-06-29" } },
    ]);
  });

  it("gives the quarter's metrics, and balances at the quarter end against the filing's comparative date", () => {
    expect(quarters[0].metrics).toEqual([
      {
        metric: "revenue",
        concept: "RevenueFromContractWithCustomerExcludingAssessedTax",
        current: { end: "2026-06-27", cents: 10_941_700_000_000 },
        prior: { end: "2025-06-28", cents: 9_403_600_000_000 },
        growthBps: 1_636,
      },
      {
        metric: "grossProfit",
        concept: "GrossProfit",
        current: { end: "2026-06-27", cents: 5_477_000_000_000 },
        prior: { end: "2025-06-28", cents: 4_371_800_000_000 },
        growthBps: 2_528,
      },
      {
        metric: "operatingIncome",
        concept: "OperatingIncomeLoss",
        current: { end: "2026-06-27", cents: 3_569_500_000_000 },
        prior: { end: "2025-06-28", cents: 2_820_200_000_000 },
        growthBps: 2_657,
      },
      {
        metric: "netIncome",
        concept: "NetIncomeLoss",
        current: { end: "2026-06-27", cents: 2_978_900_000_000 },
        prior: { end: "2025-06-28", cents: 2_343_400_000_000 },
        growthBps: 2_712,
      },
      {
        metric: "dilutedEps",
        concept: "EarningsPerShareDiluted",
        current: { end: "2026-06-27", cents: 202 },
        prior: { end: "2025-06-28", cents: 157 },
        growthBps: 2_866,
      },
      {
        metric: "cash",
        concept: "CashAndCashEquivalentsAtCarryingValue",
        current: { end: "2026-06-27", cents: 3_954_400_000_000 },
        prior: { end: "2025-09-27", cents: 3_593_400_000_000 },
        growthBps: 1_005,
      },
      {
        metric: "longTermDebt",
        concept: "LongTermDebtNoncurrent",
        current: { end: "2026-06-27", cents: 7_134_000_000_000 },
        prior: { end: "2025-09-27", cents: 7_832_800_000_000 },
        growthBps: -892,
      },
    ]);
    expect(quarters[0].margins).toEqual([
      { margin: "gross", currentBps: 5_006, priorBps: 4_649 },
      { margin: "operating", currentBps: 3_262, priorBps: 2_999 },
      { margin: "net", currentBps: 2_723, priorBps: 2_492 },
    ]);
  });

  it("ignores year-to-date values, so a 10-Q with only year-to-date cash flow has no cash-flow metric", () => {
    expect(quarters[0].metrics.map((comparison) => comparison.metric)).not.toContain("operatingCashFlow");
  });

  it("never derives a fiscal fourth quarter from the 10-K", () => {
    expect(quarters.map((filing) => filing.period.end)).not.toContain("2026-09-26");
    expect(quarters.map((filing) => filing.period.end)).not.toContain("2025-09-27");
  });

  it("skips a 10-Q with no quarter-length period and takes the next one", () => {
    const quarter = (accn: string, filed: string, start: string, end: string) =>
      fact({ accn, filed, start, end, form: "10-Q", val: 3 });
    const picked = selectFilingFacts({
      NetIncomeLoss: [
        fact({ accn: "0000000001-26-000009", filed: "2026-08-01", start: "2026-01-01", end: "2026-06-30", form: "10-Q" }),
        quarter("0000000001-26-000008", "2026-05-01", "2026-01-01", "2026-03-31"),
      ],
    });

    expect(picked.map((filing) => filing.accessionNumber)).toEqual(["0000000001-26-000008"]);
  });
});

describe("selectFilingFacts: missing and unusable data", () => {
  it("gives fewer metrics when concepts are missing, and only the margins it can compute", () => {
    const [annual] = annualOf(fixtureFacts("companyfacts-brk-b.json"));

    expect(annual.metrics.map((comparison) => comparison.metric)).toEqual(["revenue", "netIncome", "operatingCashFlow"]);
    expect(annual.metrics[1]).toMatchObject({ growthBps: -2_475 });
    expect(annual.margins).toEqual([{ margin: "net", currentBps: 1_803, priorBps: 2_396 }]);
  });

  it("gives nothing for a company with no us-gaap facts (IFRS filers, funds)", () => {
    expect(selectFilingFacts({})).toEqual([]);
    expect(selectFilingFacts({ NetIncomeLoss: [] })).toEqual([]);
  });

  it("leaves out a value it can't convert exactly, without throwing", () => {
    const [annual] = annualOf({ Revenues: [fact({ val: 1e21 })], NetIncomeLoss: [fact({ val: 25 })] });

    expect(annual.metrics.map((comparison) => comparison.metric)).toEqual(["netIncome"]);
    expect(annual.margins).toEqual([]);
  });

  it("gives no growth after a loss, and keeps a negative margin", () => {
    const [annual] = annualOf({
      Revenues: [fact({ val: 200 }), fact({ start: "2024-01-01", end: "2024-12-31", val: 100 })],
      NetIncomeLoss: [fact({ val: -50 }), fact({ start: "2024-01-01", end: "2024-12-31", val: -10 })],
    });

    expect(annual.metrics[1]).toMatchObject({ metric: "netIncome", growthBps: null });
    expect(annual.margins).toEqual([{ margin: "net", currentBps: -2_500, priorBps: -1_000 }]);
  });

  it("gives no margins when revenue is zero", () => {
    const [annual] = annualOf({ Revenues: [fact({ val: 0 })], GrossProfit: [fact({ val: 5 })] });

    expect(annual.margins).toEqual([]);
  });
});
