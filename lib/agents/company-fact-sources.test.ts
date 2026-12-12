import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEdgarClient } from "@/lib/data/edgar";
import { AAPL_COMPANY_FACTS_URL, fakeFetch, forbidGlobalFetch, readFixture } from "@/lib/data/fixtures/edgar/fixtures";
import { selectFilingFacts, type FilingFacts } from "@/lib/domain/company-facts";
import { companyFactSources } from "./company-fact-sources";

beforeEach(forbidGlobalFetch);
afterEach(() => vi.unstubAllGlobals());

/** AAPL's filings as the app builds them: the saved response, through the EDGAR client and the selection. */
async function aaplFilings(): Promise<FilingFacts[]> {
  const fetch = fakeFetch({ [AAPL_COMPANY_FACTS_URL]: readFixture("companyfacts-aapl.json") });
  const client = createEdgarClient({ userAgent: "StockSonar test@example.com", fetch, sleep: async () => {} });
  return selectFilingFacts((await client.getCompanyFacts("0000320193")) ?? {});
}

function filing(overrides: Partial<FilingFacts> = {}): FilingFacts {
  return {
    accessionNumber: "0000000001-26-000001",
    form: "10-K",
    filed: "2026-02-20",
    kind: "annual",
    period: { start: "2025-01-01", end: "2025-12-31" },
    priorPeriod: { start: "2024-01-01", end: "2024-12-31" },
    metrics: [],
    margins: [],
    ...overrides,
  };
}

describe("companyFactSources", () => {
  it("gives one source per filing, cited by accession, linked to the filing index", async () => {
    const sources = companyFactSources("0000320193", await aaplFilings());

    expect(sources.map(({ id, url, title }) => ({ id, url, title }))).toEqual([
      {
        id: "edgar-facts:0000320193-26-000026",
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/0000320193-26-000026-index.htm",
        title: "Financial data from the 10-K filed 2026-11-03",
      },
      {
        id: "edgar-facts:0000320193-26-000020",
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000020/0000320193-26-000020-index.htm",
        title: "Financial data from the 10-Q filed 2026-07-31",
      },
      {
        id: "edgar-facts:0000320193-26-000013",
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000013/0000320193-26-000013-index.htm",
        title: "Financial data from the 10-Q filed 2026-05-01",
      },
      {
        id: "edgar-facts:0000320193-26-000006",
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000006/0000320193-26-000006-index.htm",
        title: "Financial data from the 10-Q filed 2026-01-30",
      },
      {
        id: "edgar-facts:0000320193-25-000073",
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019325000073/0000320193-25-000073-index.htm",
        title: "Financial data from the 10-Q filed 2025-08-01",
      },
    ]);
  });

  it("writes the 10-K's two fiscal years as lines of code-computed numbers", async () => {
    const [annual] = companyFactSources("0000320193", await aaplFilings());

    expect(annual.content).toBe(
      [
        "10-K filed 2026-11-03, accession 0000320193-26-000026. Fiscal year ended 2026-09-26 vs fiscal year ended 2025-09-27.",
        "Revenue: $478,834,000,000.00 vs $416,161,000,000.00, +15.06%.",
        "Gross profit: $233,602,000,000.00 vs $195,201,000,000.00, +19.67%.",
        "Operating income: $158,063,000,000.00 vs $133,050,000,000.00, +18.80%.",
        "Net income: $132,175,000,000.00 vs $112,010,000,000.00, +18.00%.",
        "Diluted EPS: $8.98 vs $7.46, +20.38%.",
        "Operating cash flow: $145,097,000,000.00 vs $111,482,000,000.00, +30.15%.",
        "Cash and cash equivalents: $36,305,000,000.00 at 2026-09-26 vs $35,934,000,000.00 at 2025-09-27, +1.03%.",
        "Long-term debt (noncurrent): $68,208,000,000.00 at 2026-09-26 vs $78,328,000,000.00 at 2025-09-27, -12.92%.",
        "Margins: gross 48.79% vs 46.91%; operating 33.01% vs 31.97%; net 27.60% vs 26.92%.",
      ].join("\n"),
    );
  });

  it("writes a 10-Q's quarter against the same quarter a year earlier", async () => {
    const [, quarter] = companyFactSources("0000320193", await aaplFilings());

    expect(quarter.content).toBe(
      [
        "10-Q filed 2026-07-31, accession 0000320193-26-000020. Quarter ended 2026-06-27 vs quarter ended 2025-06-28.",
        "Revenue: $109,417,000,000.00 vs $94,036,000,000.00, +16.36%.",
        "Gross profit: $54,770,000,000.00 vs $43,718,000,000.00, +25.28%.",
        "Operating income: $35,695,000,000.00 vs $28,202,000,000.00, +26.57%.",
        "Net income: $29,789,000,000.00 vs $23,434,000,000.00, +27.12%.",
        "Diluted EPS: $2.02 vs $1.57, +28.66%.",
        "Cash and cash equivalents: $39,544,000,000.00 at 2026-06-27 vs $35,934,000,000.00 at 2025-09-27, +10.05%.",
        "Long-term debt (noncurrent): $71,340,000,000.00 at 2026-06-27 vs $78,328,000,000.00 at 2025-09-27, -8.92%.",
        "Margins: gross 50.06% vs 46.49%; operating 32.62% vs 29.99%; net 27.23% vs 24.92%.",
      ].join("\n"),
    );
  });

  it("leaves out what it doesn't have: a prior period, a growth figure, a prior margin", () => {
    const [source] = companyFactSources(
      "1067983",
      [
        filing({
          priorPeriod: null,
          metrics: [
            { metric: "revenue", concept: "Revenues", current: { end: "2025-12-31", cents: 10_000 }, prior: null, growthBps: null },
            {
              metric: "netIncome",
              concept: "NetIncomeLoss",
              current: { end: "2025-12-31", cents: 2_500 },
              prior: { end: "2024-12-31", cents: -1_000 },
              growthBps: null,
            },
            { metric: "cash", concept: "CashAndCashEquivalentsAtCarryingValue", current: { end: "2025-12-31", cents: 700 }, prior: null, growthBps: null },
            {
              metric: "longTermDebt",
              concept: "LongTermDebt",
              current: { end: "2025-12-31", cents: 900 },
              prior: { end: "2024-12-31", cents: 900 },
              growthBps: 0,
            },
          ],
          margins: [{ margin: "net", currentBps: 2_500, priorBps: null }],
        }),
      ],
    );

    expect(source.content).toBe(
      [
        "10-K filed 2026-02-20, accession 0000000001-26-000001. Fiscal year ended 2025-12-31.",
        "Revenue: $100.00.",
        "Net income: $25.00 vs -$10.00.",
        "Cash and cash equivalents: $7.00 at 2025-12-31.",
        "Long-term debt (total): $9.00 at 2025-12-31 vs $9.00 at 2024-12-31, 0.00%.",
        "Margins: net 25.00%.",
      ].join("\n"),
    );
    expect(source.url).toBe("https://www.sec.gov/Archives/edgar/data/1067983/000000000126000001/0000000001-26-000001-index.htm");
  });

  it("gives no sources for no filings", () => {
    expect(companyFactSources("0000320193", [])).toEqual([]);
  });
});
