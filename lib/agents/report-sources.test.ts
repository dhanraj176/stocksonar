import { describe, expect, it, vi } from "vitest";
import type { EdgarClient, Filing, InsiderTrade } from "@/lib/data/edgar";
import { EdgarError } from "@/lib/data/edgar-error";
import { createReportSourceFetcher } from "./report-sources";

const tenK: Filing = {
  id: "edgar:0000320193-26-000026",
  url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm",
  accessionNumber: "0000320193-26-000026",
  form: "10-K",
  filingDate: "2026-11-03",
  reportDate: "2026-09-26",
  acceptedAt: "2026-11-03T20:31:07.000Z",
  description: "Annual report",
};

const eightK: Filing = {
  ...tenK,
  id: "edgar:0000320193-26-000030",
  url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000030/aapl-8k.htm",
  accessionNumber: "0000320193-26-000030",
  form: "8-K",
  filingDate: "2026-11-20",
  reportDate: null,
  acceptedAt: "2026-11-20T21:00:00.000Z",
  description: null,
};

const form4: Filing = {
  ...tenK,
  id: "edgar:0001140361-26-045775",
  url: "https://www.sec.gov/Archives/edgar/data/320193/000114036126045775/xslF345X06/form4.xml",
  accessionNumber: "0001140361-26-045775",
  form: "4",
  filingDate: "2026-10-03",
  reportDate: "2026-10-01",
  description: null,
};

const trade: InsiderTrade = {
  source: form4,
  owners: [{ name: "Jane Doe", cik: "0001234567", isDirector: false, isOfficer: true, isTenPercentOwner: false, officerTitle: "CFO" }],
  securityTitle: "Common Stock",
  date: "2026-10-01",
  code: "S",
  acquiredOrDisposed: "D",
  shares: 1000,
  priceCents: 25_000,
  sharesOwnedAfter: 50_000,
};

function fakeEdgar(overrides: Partial<EdgarClient> = {}) {
  return {
    lookupCik: vi.fn<EdgarClient["lookupCik"]>().mockResolvedValue("0000320193"),
    isFundTicker: vi.fn<EdgarClient["isFundTicker"]>().mockResolvedValue(false),
    getCompanyProfile: vi.fn<EdgarClient["getCompanyProfile"]>(),
    getRecentFilings: vi.fn<EdgarClient["getRecentFilings"]>().mockResolvedValue([tenK, eightK]),
    getInsiderTrades: vi.fn<EdgarClient["getInsiderTrades"]>().mockResolvedValue([trade]),
    getCompanyFacts: vi.fn<EdgarClient["getCompanyFacts"]>().mockResolvedValue(null),
    ...overrides,
  };
}

describe("createReportSourceFetcher", () => {
  it("returns no sources for an unknown ticker and makes no further calls", async () => {
    const edgar = fakeEdgar({ lookupCik: vi.fn<EdgarClient["lookupCik"]>().mockResolvedValue(null) });

    await expect(createReportSourceFetcher({ edgar })("ZZZZZZ")).resolves.toEqual([]);

    expect(edgar.getRecentFilings).not.toHaveBeenCalled();
    expect(edgar.getInsiderTrades).not.toHaveBeenCalled();
    expect(edgar.getCompanyFacts).not.toHaveBeenCalled();
  });

  it("asks for the newest 5 10-K, 10-Q and 8-K filings and the newest 5 Form 4s", async () => {
    const edgar = fakeEdgar();

    await createReportSourceFetcher({ edgar })("AAPL");

    expect(edgar.lookupCik).toHaveBeenCalledWith("AAPL");
    expect(edgar.getRecentFilings).toHaveBeenCalledWith("0000320193", { forms: ["10-K", "10-Q", "8-K"], limit: 5 });
    expect(edgar.getInsiderTrades).toHaveBeenCalledWith("0000320193", { limit: 5 });
    expect(edgar.getCompanyFacts).toHaveBeenCalledWith("0000320193");
  });

  it("puts the company facts sources between the filings and the Form 4s", async () => {
    const netIncome = {
      start: "2025-09-28",
      end: "2026-09-26",
      val: 132_175_000_000,
      accn: "0000320193-26-000026",
      form: "10-K",
      filed: "2026-11-03",
      frame: "CY2026",
    };
    const edgar = fakeEdgar({ getCompanyFacts: vi.fn<EdgarClient["getCompanyFacts"]>().mockResolvedValue({ NetIncomeLoss: [netIncome] }) });

    const sources = await createReportSourceFetcher({ edgar })("AAPL");

    expect(sources.map((source) => source.id)).toEqual([tenK.id, eightK.id, "edgar-facts:0000320193-26-000026", form4.id]);
    expect(sources[2]).toEqual({
      id: "edgar-facts:0000320193-26-000026",
      url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/0000320193-26-000026-index.htm",
      title: "Financial data from the 10-K filed 2026-11-03",
      content:
        "10-K filed 2026-11-03, accession 0000320193-26-000026. Fiscal year ended 2026-09-26.\nNet income: $132.18 billion.",
    });
  });

  it("adds no company facts sources when the SEC has none (null) or none are usable", async () => {
    for (const facts of [null, {}]) {
      const edgar = fakeEdgar({ getCompanyFacts: vi.fn<EdgarClient["getCompanyFacts"]>().mockResolvedValue(facts) });
      const sources = await createReportSourceFetcher({ edgar })("AAPL");
      expect(sources.map((source) => source.id)).toEqual([tenK.id, eightK.id, form4.id]);
    }
  });

  it("logs one server warning with the reason when a report gets no company facts sources", async () => {
    const cases = [
      { facts: null, reason: "no-company-facts" },
      { facts: {}, reason: "no-usable-facts" },
    ] as const;
    for (const { facts, reason } of cases) {
      const log = vi.fn<(line: string) => void>();
      const edgar = fakeEdgar({ getCompanyFacts: vi.fn<EdgarClient["getCompanyFacts"]>().mockResolvedValue(facts) });

      await createReportSourceFetcher({ edgar, log })("AAPL");

      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.parse(log.mock.calls[0][0])).toEqual({ event: "company-facts-missing", ticker: "AAPL", cik: "0000320193", reason });
    }
  });

  it("logs nothing when the report has company facts sources", async () => {
    const netIncome = {
      start: "2025-09-28",
      end: "2026-09-26",
      val: 132_175_000_000,
      accn: "0000320193-26-000026",
      form: "10-K",
      filed: "2026-11-03",
      frame: "CY2026",
    };
    const log = vi.fn<(line: string) => void>();
    const edgar = fakeEdgar({ getCompanyFacts: vi.fn<EdgarClient["getCompanyFacts"]>().mockResolvedValue({ NetIncomeLoss: [netIncome] }) });

    await createReportSourceFetcher({ edgar, log })("AAPL");

    expect(log).not.toHaveBeenCalled();
  });

  it("maps filings to metadata sources, then adds one source per Form 4", async () => {
    const sources = await createReportSourceFetcher({ edgar: fakeEdgar() })("AAPL");

    expect(sources).toEqual([
      {
        id: tenK.id,
        url: tenK.url,
        title: "10-K filed 2026-11-03",
        content: "Form 10-K, filed 2026-11-03, accepted 2026-11-03T20:31:07.000Z.\nPeriod of report: 2026-09-26.\nDescription: Annual report.",
      },
      {
        id: eightK.id,
        url: eightK.url,
        title: "8-K filed 2026-11-20",
        content: "Form 8-K, filed 2026-11-20, accepted 2026-11-20T21:00:00.000Z.",
      },
      { id: form4.id, url: form4.url, title: "Form 4 filed 2026-10-03", content: expect.stringContaining("1 trade by 1 insider (Jane Doe, CFO)") },
    ]);
  });

  it.each([
    ["lookupCik", { lookupCik: vi.fn<EdgarClient["lookupCik"]>() }],
    ["getRecentFilings", { getRecentFilings: vi.fn<EdgarClient["getRecentFilings"]>() }],
    ["getInsiderTrades", { getInsiderTrades: vi.fn<EdgarClient["getInsiderTrades"]>() }],
    ["getCompanyFacts", { getCompanyFacts: vi.fn<EdgarClient["getCompanyFacts"]>() }],
  ] as const)("passes an EDGAR error from %s through unchanged", async (_label, override) => {
    const failure = new EdgarError("http", "EDGAR is down", { status: 503 });
    const [method] = Object.values(override);
    method.mockRejectedValue(failure);

    await expect(createReportSourceFetcher({ edgar: fakeEdgar(override) })("AAPL")).rejects.toBe(failure);
  });
});
