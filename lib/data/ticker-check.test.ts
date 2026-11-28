import { describe, expect, it, vi } from "vitest";
import type { EdgarClient } from "./edgar";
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
