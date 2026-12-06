import type { EdgarClient } from "./edgar";

import type { TickerStatus } from "@/lib/domain/import-preview";

export type { TickerStatus };

export type TickerCheckDeps = {
  edgar: Pick<EdgarClient, "lookupCik" | "isFundTicker">;
};

/**
 * EDGAR's company list first, then its funds/ETFs list. Known if either finds the ticker, unknown
 * if both answered "no", unverified if a lookup failed and nothing hit. Each distinct ticker is
 * looked up once per source. Tickers are passed through as given: the client normalises BRK.B.
 */
export async function checkTickers(
  tickers: string[],
  deps: TickerCheckDeps,
): Promise<Record<string, TickerStatus>> {
  const result: Record<string, TickerStatus> = {};

  for (const ticker of new Set(tickers)) {
    let allAnswered = true;
    try {
      if (await deps.edgar.lookupCik(ticker)) {
        result[ticker] = "known";
        continue;
      }
    } catch {
      allAnswered = false;
    }

    try {
      if (await deps.edgar.isFundTicker(ticker)) {
        result[ticker] = "known";
        continue;
      }
    } catch {
      allAnswered = false;
    }

    result[ticker] = allAnswered ? "unknown" : "unverified";
  }
  return result;
}
