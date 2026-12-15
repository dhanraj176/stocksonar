import type { EdgarClient } from "./edgar";

import type { TickerStatus } from "@/lib/domain/import-preview";

export type { TickerStatus };

export type TickerCheckDeps = {
  edgar: Pick<EdgarClient, "lookupCik" | "isFundTicker">;
};

/**
 * EDGAR's company list first, then its funds/ETFs list. Known if either finds the ticker, unknown
 * if both answered "no", unverified if a lookup failed and nothing hit. Each distinct ticker is
 * looked up once per source. After a source fails once in a check it is not tried again in that
 * check (each retry would re-download the whole SEC list), so the rest are unverified unless the
 * other source finds them. Tickers are passed through as given: the client normalises BRK.B.
 */
export async function checkTickers(tickers: string[], deps: TickerCheckDeps): Promise<Record<string, TickerStatus>> {
  const result: Record<string, TickerStatus> = {};
  let companiesDown = false;
  let fundsDown = false;

  for (const ticker of new Set(tickers)) {
    let allAnswered = true;
    if (companiesDown) {
      allAnswered = false;
    } else {
      try {
        if (await deps.edgar.lookupCik(ticker)) {
          result[ticker] = "known";
          continue;
        }
      } catch {
        companiesDown = true;
        allAnswered = false;
      }
    }

    if (fundsDown) {
      allAnswered = false;
    } else {
      try {
        if (await deps.edgar.isFundTicker(ticker)) {
          result[ticker] = "known";
          continue;
        }
      } catch {
        fundsDown = true;
        allAnswered = false;
      }
    }

    result[ticker] = allAnswered ? "unknown" : "unverified";
  }
  return result;
}
