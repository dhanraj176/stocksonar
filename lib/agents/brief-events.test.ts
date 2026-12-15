import { describe, expect, it, vi } from "vitest";
import type { EdgarClient, Filing, InsiderTrade } from "@/lib/data/edgar";
import type { MarketClient, NewsItem } from "@/lib/data/market";
import { createBriefEventFetcher } from "./brief-events";

const SINCE = "2026-12-10T12:00:00.000Z";

function filing(overrides: Partial<Filing> = {}): Filing {
  return {
    id: "0000320193-26-000100",
    url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000100/a.htm",
    accessionNumber: "0000320193-26-000100",
    form: "8-K",
    filingDate: "2026-12-11",
    reportDate: null,
    acceptedAt: "2026-12-11T13:00:00.000Z",
    description: "Current report",
    ...overrides,
  };
}

function trade(overrides: Partial<InsiderTrade> = {}): InsiderTrade {
  return {
    source: filing({ id: "0000320193-26-000101", form: "4", url: "https://www.sec.gov/f4.xml" }),
    owners: [
      {
        name: "Jane Doe",
        cik: "0001111111",
        isDirector: false,
        isOfficer: true,
        isTenPercentOwner: false,
        officerTitle: "CFO",
      },
    ],
    securityTitle: "Common Stock",
    date: "2026-12-10",
    code: "S",
    acquiredOrDisposed: "D",
    shares: 100,
    priceCents: 23000,
    sharesOwnedAfter: 900,
    ...overrides,
  };
}

const news: NewsItem = {
  id: "news-1",
  url: "https://example.com/news-1",
  headline: "Apple announces something",
  summary: null,
  publisher: "Example Wire",
  publishedAt: "2026-12-11T10:00:00.000Z",
};

function clients() {
  const edgar = {
    lookupCik: vi.fn(async (ticker: string) => (ticker === "ZZZZ" ? null : "0000320193")),
    isFundTicker: vi.fn(async () => false),
    getCompanyProfile: vi.fn(),
    getRecentFilings: vi.fn(async () => [filing()]),
    getInsiderTrades: vi.fn(async () => [trade(), trade({ shares: 50 })]),
    getCompanyFacts: vi.fn(async () => null),
  } satisfies EdgarClient;
  const market = {
    getQuote: vi.fn(async (ticker: string) => ({
      ticker,
      priceCents: 9000,
      previousCloseCents: 10000,
      asOf: "2026-12-11T14:30:00.000Z",
    })),
    getCompanyNews: vi.fn(async () => [news]),
  } satisfies MarketClient;
  return { edgar, market };
}

const fetcherFor = (c: ReturnType<typeof clients>) =>
  createBriefEventFetcher({ edgar: c.edgar, market: c.market, now: () => new Date("2026-12-11T15:00:00.000Z") });

describe("createBriefEventFetcher", () => {
  it("returns only filing and insider events, and never calls the market client, when includeMarket is false", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });

    expect(c.market.getQuote).not.toHaveBeenCalled();
    expect(c.market.getCompanyNews).not.toHaveBeenCalled();
    expect(new Set(events.map((e) => e.kind))).toEqual(new Set(["filing", "insider"]));
  });

  it("returns all four kinds when includeMarket is true", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: true });

    expect(new Set(events.map((e) => e.kind))).toEqual(new Set(["filing", "insider", "price", "news"]));
    expect(c.market.getCompanyNews).toHaveBeenCalledWith("AAPL", "2026-12-10", "2026-12-11");
  });

  it("cites the fetched source on every event", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: true });

    expect(events.every((e) => e.source.id !== "" && e.source.url !== "")).toBe(true);
    expect(events.find((e) => e.kind === "filing")?.source.id).toBe("0000320193-26-000100");
    expect(events.find((e) => e.kind === "news")?.source.id).toBe("news-1");
  });

  it("makes one insider event per ticker, netting the shares across its Form 4s", async () => {
    const c = clients();
    c.edgar.getInsiderTrades.mockResolvedValueOnce([
      trade(),
      trade({ shares: 50 }),
      trade({
        source: filing({
          id: "0000320193-26-000102",
          form: "4",
          url: "https://www.sec.gov/f4b.xml",
          acceptedAt: "2026-12-11T16:00:00.000Z",
        }),
        shares: 25,
        acquiredOrDisposed: "A",
      }),
    ]);
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });
    const insider = events.filter((e) => e.kind === "insider");

    expect(insider).toHaveLength(1);
    expect(insider[0]?.summary).toContain("3 trades by 1 insider, net shares -125");
    expect(insider[0]?.source.id).toBe("0000320193-26-000102");
  });

  it("states the insider summary text", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });

    expect(events.find((e) => e.kind === "insider")?.summary).toContain("2 trades by 1 insider, net shares -150");
  });

  it("leaves Form 4s accepted at or before since out of the insider event", async () => {
    const c = clients();
    c.edgar.getInsiderTrades.mockResolvedValueOnce([
      trade({ source: filing({ id: "old", form: "4", acceptedAt: SINCE }), shares: 900 }),
      trade(),
    ]);
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });

    expect(events.find((e) => e.kind === "insider")?.summary).toContain("1 trade by 1 insider, net shares -100");
  });

  it("makes no insider event when every Form 4 is at or before since", async () => {
    const c = clients();
    c.edgar.getInsiderTrades.mockResolvedValueOnce([
      trade({ source: filing({ id: "old", form: "4", acceptedAt: SINCE }) }),
    ]);
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });

    expect(events.some((e) => e.kind === "insider")).toBe(false);
  });

  it("skips an unknown ticker without calling EDGAR for it", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["ZZZZ"], SINCE, { includeMarket: false });

    expect(events).toEqual([]);
    expect(c.edgar.getRecentFilings).not.toHaveBeenCalled();
    expect(c.edgar.getInsiderTrades).not.toHaveBeenCalled();
  });

  it("fetches per ticker", async () => {
    const c = clients();
    await fetcherFor(c)(["AAPL", "MSFT"], SINCE, { includeMarket: false });

    expect(c.edgar.lookupCik).toHaveBeenCalledTimes(2);
  });

  it("states facts only, with no buy or sell wording", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: true });

    for (const e of events.filter((e) => e.kind !== "news")) {
      expect(e.summary.toLowerCase()).not.toMatch(/\b(buy|sell)\b/);
    }
  });

  it("shows the filing description when it adds something", async () => {
    const c = clients();
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });

    expect(events.find((e) => e.kind === "filing")?.summary).toBe(
      "AAPL filed a Form 8-K on 2026-12-11 (Current report).",
    );
  });

  it("skips the filing description when it only repeats the form name", async () => {
    const c = clients();
    c.edgar.getRecentFilings.mockResolvedValueOnce([filing({ form: "10-Q", description: "10-Q" })]);
    const events = await fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false });

    expect(events.find((e) => e.kind === "filing")?.summary).toBe("AAPL filed a Form 10-Q on 2026-12-11.");
  });

  it("propagates a client error", async () => {
    const c = clients();
    c.edgar.getRecentFilings.mockRejectedValueOnce(new Error("EDGAR down"));

    await expect(fetcherFor(c)(["AAPL"], SINCE, { includeMarket: false })).rejects.toThrow("EDGAR down");
  });

  it("propagates a market client error when includeMarket is true", async () => {
    const c = clients();
    c.market.getQuote.mockRejectedValueOnce(new Error("Finnhub down"));

    await expect(fetcherFor(c)(["AAPL"], SINCE, { includeMarket: true })).rejects.toThrow("Finnhub down");
  });
});
