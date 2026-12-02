import type { EdgarClient } from "./edgar";
import type { MarketClient } from "./market";

import type { TickerStatus } from "@/lib/domain/import-preview";

export type { TickerStatus };

export type TickerCheckDeps = {
  edgar: Pick<EdgarClient, "lookupCik">;
  market: Pick<MarketClient, "getQuote">;
};

/** Finnhub's free tier allows 60 calls a minute; misses beyond this are "unverified". */
export const MAX_FINNHUB_LOOKUPS = 25;

/**
 * EDGAR first, then Finnhub for the misses. Known if either finds the ticker, unknown if both
 * answered "no", unverified if a lookup failed or the Finnhub cap was reached. Each distinct
 * ticker is looked up once. Tickers are passed through as given: lookupCik normalises BRK.B.
 */
export async function checkTickers(
  tickers: string[],
  deps: TickerCheckDeps,
): Promise<Record<string, TickerStatus>> {
  const result: Record<string, TickerStatus> = {};
  let finnhubCalls = 0;

  for (const ticker of new Set(tickers)) {
    let edgarAnswered = true;
    try {
      if (await deps.edgar.lookupCik(ticker)) {
        result[ticker] = "known";
        continue;
      }
    } catch {
      edgarAnswered = false;
    }

    if (finnhubCalls >= MAX_FINNHUB_LOOKUPS) {
      result[ticker] = "unverified";
      continue;
    }
    finnhubCalls++;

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
