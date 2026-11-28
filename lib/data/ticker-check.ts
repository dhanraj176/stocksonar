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
    if (await deps.edgar.lookupCik(ticker)) {
      result[ticker] = "known";
      continue;
    }
    try {
      result[ticker] = (await deps.market.getQuote(ticker)) ? "known" : "unknown";
    } catch {
      result[ticker] = "unverified";
    }
  }
  return result;
}
