import type { EdgarClient, Filing, InsiderTrade } from "@/lib/data/edgar";
import type { MarketClient } from "@/lib/data/market";
import type { BriefEvent } from "@/lib/domain/brief";
import { summarizeInsiderTrades } from "@/lib/domain/insider-summary";
import { PRICE_MOVE_THRESHOLD_BPS, priceMoveEvent } from "@/lib/domain/price-move";

const FILING_FORMS = ["8-K", "10-K", "10-Q"];

export type BriefEventFetcher = (
  tickers: string[],
  since: string,
  options: { includeMarket: boolean },
) => Promise<BriefEvent[]>;

/**
 * Gathers brief events per ticker from the data clients. The caller decides `includeMarket` (the
 * Finnhub allowlist lives in lib/data/market-access.ts); when it is false the market client is
 * never touched. Summaries are fixed templates that state facts only. Client errors propagate.
 */
export function createBriefEventFetcher(deps: {
  edgar: EdgarClient;
  market: MarketClient;
  now?: () => Date;
}): BriefEventFetcher {
  const now = deps.now ?? (() => new Date());

  return async (tickers, since, { includeMarket }) => {
    const perTicker = await Promise.all(
      tickers.map(async (ticker) => [
        ...(await edgarEvents(deps.edgar, ticker, since)),
        ...(includeMarket ? await marketEvents(deps.market, ticker, since, now()) : []),
      ]),
    );
    return perTicker.flat();
  };
}

async function edgarEvents(edgar: EdgarClient, ticker: string, since: string): Promise<BriefEvent[]> {
  const cik = await edgar.lookupCik(ticker);
  if (cik === null) return [];

  const [filings, trades] = await Promise.all([
    edgar.getRecentFilings(cik, { forms: FILING_FORMS }),
    edgar.getInsiderTrades(cik),
  ]);
  return [...filings.map((filing) => filingEvent(ticker, filing)), ...insiderEvents(ticker, trades, since)];
}

function filingEvent(ticker: string, filing: Filing): BriefEvent {
  const repeatsForm = filing.description?.trim().toLowerCase() === filing.form.toLowerCase();
  const about = filing.description && !repeatsForm ? ` (${filing.description})` : "";
  return {
    ticker,
    kind: "filing",
    occurredAt: filing.acceptedAt,
    summary: `${ticker} filed a Form ${filing.form} on ${filing.filingDate}${about}.`,
    source: { id: filing.id, url: filing.url },
  };
}

/**
 * One insider event per ticker per brief: the net shares across every Form 4 accepted after
 * `since`, citing the newest one. Many filings never crowd out other tickers.
 */
function insiderEvents(ticker: string, trades: InsiderTrade[], since: string): BriefEvent[] {
  const sinceMs = Date.parse(since);
  const recent = trades.filter((trade) => Date.parse(trade.source.acceptedAt) > sinceMs);
  if (recent.length === 0) return [];

  const summary = summarizeInsiderTrades(recent);
  const newest = recent.reduce((a, b) =>
    Date.parse(b.source.acceptedAt) > Date.parse(a.source.acceptedAt) ? b : a,
  ).source;
  const forms = new Set(recent.map((trade) => trade.source.id)).size;
  const net = `${summary.netShares > 0 ? "+" : ""}${summary.netShares.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
  return [
    {
      ticker,
      kind: "insider",
      occurredAt: newest.acceptedAt,
      summary: `${ticker} ${count(forms, "Form 4")}, latest filed ${newest.filingDate}: ${count(summary.tradeCount, "trade")} by ${count(summary.insiderCount, "insider")}, net shares ${net}.`,
      source: { id: newest.id, url: newest.url },
    },
  ];
}

async function marketEvents(market: MarketClient, ticker: string, since: string, now: Date): Promise<BriefEvent[]> {
  const [quote, news] = await Promise.all([
    market.getQuote(ticker),
    market.getCompanyNews(ticker, since.slice(0, 10), now.toISOString().slice(0, 10)),
  ]);

  const move = quote
    ? priceMoveEvent(quote, {
        thresholdBps: PRICE_MOVE_THRESHOLD_BPS,
        source: {
          id: `finnhub-quote-${ticker}`,
          url: `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker)}`,
        },
      })
    : null;

  const newsEvents = news.map((item): BriefEvent => ({
    ticker,
    kind: "news",
    occurredAt: item.publishedAt,
    summary: `${item.publisher}: ${item.headline}`,
    source: { id: item.id, url: item.url },
  }));
  return move ? [move, ...newsEvents] : newsEvents;
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}
