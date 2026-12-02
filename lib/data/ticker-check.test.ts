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

describe("checkTickers: Finnhub fallback", () => {
  it("an EDGAR miss with a quote is known; a null quote is unknown", async () => {
    const { deps, getQuote } = setup({
      quote: async (ticker) => (ticker === "ADRX" ? { ticker, priceCents: 100 } : null),
    });

    await expect(checkTickers(["ADRX", "NOPE"], deps)).resolves.toEqual({
      ADRX: "known",
      NOPE: "unknown",
    });
    expect(getQuote).toHaveBeenCalledTimes(2);
  });

  it("only the EDGAR misses go to Finnhub", async () => {
    const { deps, getQuote } = setup({
      edgar: async (ticker) => (ticker === "AAPL" ? "0000320193" : null),
    });

    await checkTickers(["AAPL", "NOPE"], deps);
    expect(getQuote.mock.calls).toEqual([["NOPE"]]);
  });
});

describe("checkTickers: failures", () => {
  it("a Finnhub error makes that ticker unverified without failing the others", async () => {
    const { deps } = setup({
      quote: async (ticker) => {
        if (ticker === "FLAKY") throw new Error("429");
        return ticker === "GOOD" ? { ticker } : null;
      },
    });

    await expect(checkTickers(["FLAKY", "GOOD", "NOPE"], deps)).resolves.toEqual({
      FLAKY: "unverified",
      GOOD: "known",
      NOPE: "unknown",
    });
  });
});

describe("checkTickers: EDGAR failures", () => {
  it("an EDGAR error falls through to Finnhub; a quote still means known", async () => {
    const { deps, getQuote } = setup({
      edgar: async () => {
        throw new Error("SEC down");
      },
      quote: async (ticker) => ({ ticker }),
    });

    await expect(checkTickers(["AAPL"], deps)).resolves.toEqual({ AAPL: "known" });
    expect(getQuote).toHaveBeenCalledWith("AAPL");
  });

  it("with EDGAR down, a null quote is unverified, not unknown (EDGAR never answered)", async () => {
    const { deps } = setup({
      edgar: async () => {
        throw new Error("SEC down");
      },
    });

    await expect(checkTickers(["NOPE"], deps)).resolves.toEqual({ NOPE: "unverified" });
  });

  it("with both down, the ticker is unverified", async () => {
    const { deps } = setup({
      edgar: async () => {
        throw new Error("SEC down");
      },
      quote: async () => {
        throw new Error("429");
      },
    });

    await expect(checkTickers(["AAPL"], deps)).resolves.toEqual({ AAPL: "unverified" });
  });
});

describe("checkTickers: de-duplication and the Finnhub cap", () => {
  it("looks each distinct ticker up once", async () => {
    const { deps, lookupCik, getQuote } = setup({});

    const result = await checkTickers(["AAA", "BBB", "AAA", "BBB", "AAA"], deps);

    expect(Object.keys(result)).toEqual(["AAA", "BBB"]);
    expect(lookupCik).toHaveBeenCalledTimes(2);
    expect(getQuote).toHaveBeenCalledTimes(2);
  });

  it("makes at most 25 Finnhub calls; later misses are unverified", async () => {
    const tickers = Array.from({ length: 30 }, (_, i) => `T${i}`);
    const { deps, getQuote } = setup({ quote: async (ticker) => ({ ticker }) });

    const result = await checkTickers(tickers, deps);

    expect(getQuote).toHaveBeenCalledTimes(25);
    expect(tickers.slice(0, 25).every((ticker) => result[ticker] === "known")).toBe(true);
    expect(tickers.slice(25).every((ticker) => result[ticker] === "unverified")).toBe(true);
  });

  it("EDGAR hits do not use up the Finnhub budget", async () => {
    const tickers = Array.from({ length: 40 }, (_, i) => `T${i}`);
    const { deps, getQuote } = setup({
      edgar: async (ticker) => (Number(ticker.slice(1)) < 20 ? "0000000001" : null),
      quote: async (ticker) => ({ ticker }),
    });

    const result = await checkTickers(tickers, deps);

    expect(getQuote).toHaveBeenCalledTimes(20);
    expect(Object.values(result).every((status) => status === "known")).toBe(true);
  });
});
