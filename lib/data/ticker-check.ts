import type { EdgarClient } from "./edgar";
import type { MarketClient } from "./market";

export type TickerStatus = "known" | "unknown" | "unverified";

export type TickerCheckDeps = {
  edgar: Pick<EdgarClient, "lookupCik">;
  market: Pick<MarketClient, "getQuote">;
};

export async function checkTickers(
  tickers: string[],
  deps: TickerCheckDeps,
): Promise<Record<string, TickerStatus>> {
  const result: Record<string, TickerStatus> = {};
  for (const ticker of tickers) {
    let edgarAnswered = true;
    try {
      if (await deps.edgar.lookupCik(ticker)) {
        result[ticker] = "known";
        continue;
      }
    } catch {
      edgarAnswered = false;
    }

    try {
      const quote = await deps.market.getQuote(ticker);
      // A null quote only proves "unknown" if EDGAR also answered.
      result[ticker] = quote ? "known" : edgarAnswered ? "unknown" : "unverified";
    } catch {
      result[ticker] = "unverified";
    }
  }
  return result;
}
