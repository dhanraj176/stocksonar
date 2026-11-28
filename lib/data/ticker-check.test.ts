import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TICKERS_URL, fakeFetch, forbidGlobalFetch, readFixture } from "./fixtures/edgar/fixtures";
import { createEdgarClient, type EdgarClient } from "./edgar";
import type { MarketClient } from "./market";
import { checkTickers } from "./ticker-check";

function setup(options: {
  edgar?: (ticker: string) => Promise<string | null>;
  quote?: (ticker: string) => Promise<unknown>;
}) {
  const lookupCik = vi.fn(options.edgar ?? (async () => null));
  const getQuote = vi.fn(options.quote ?? (async () => null));
  const deps = {
    edgar: { lookupCik } as Pick<EdgarClient, "lookupCik">,
    market: { getQuote } as unknown as Pick<MarketClient, "getQuote">,
  };
  return { deps, lookupCik, getQuote };
}

describe("checkTickers", () => {
  it("an EDGAR hit means known, and Finnhub is not called", async () => {
    const { deps, lookupCik, getQuote } = setup({ edgar: async () => "0000320193" });

    await expect(checkTickers(["AAPL"], deps)).resolves.toEqual({ AAPL: "known" });
    expect(lookupCik).toHaveBeenCalledWith("AAPL");
    expect(getQuote).not.toHaveBeenCalled();
  });
});

describe("checkTickers with the real EDGAR client", () => {
  beforeEach(forbidGlobalFetch);
  afterEach(() => vi.unstubAllGlobals());

  it("BRK.B, our stored form, is known via EDGAR (which lists BRK-B) with no Finnhub call", async () => {
    const edgar = createEdgarClient({
      userAgent: "StockSonar test@example.com",
      fetch: fakeFetch({ [TICKERS_URL]: readFixture("company-tickers.json") }),
      sleep: async () => {},
    });
    const getQuote = vi.fn();
    const market = { getQuote } as unknown as Pick<MarketClient, "getQuote">;

    await expect(checkTickers(["BRK.B"], { edgar, market })).resolves.toEqual({ "BRK.B": "known" });
    expect(getQuote).not.toHaveBeenCalled();
  });
});
