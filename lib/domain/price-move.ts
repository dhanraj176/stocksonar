import type { BriefEvent } from "./brief";

/** 3%, in basis points. */
export const PRICE_MOVE_THRESHOLD_BPS = 300;

/** The fields of a market quote that matter here. Structurally the same as the data layer's Quote. */
export type PriceQuote = {
  ticker: string;
  priceCents: number;
  previousCloseCents: number;
  /** UTC ISO string. */
  asOf: string;
};

/**
 * A price event when the move from the previous close is at or above the threshold, else null.
 * All integer math: the move is compared in cents, never as a float percentage.
 */
export function priceMoveEvent(
  quote: PriceQuote,
  options: { thresholdBps: number; source: BriefEvent["source"] },
): BriefEvent | null {
  if (quote.previousCloseCents <= 0) return null;

  const diffCents = quote.priceCents - quote.previousCloseCents;
  if (Math.abs(diffCents) * 10000 < options.thresholdBps * quote.previousCloseCents) return null;

  // Whole basis points, rounded half away from zero.
  const bps = Math.sign(diffCents) * Math.round((Math.abs(diffCents) * 10000) / quote.previousCloseCents);
  return {
    ticker: quote.ticker,
    kind: "price",
    occurredAt: quote.asOf,
    summary: `${quote.ticker} moved ${percent(bps)} from the previous close (${dollars(quote.previousCloseCents)} to ${dollars(quote.priceCents)}).`,
    source: options.source,
  };
}

function percent(bps: number): string {
  const abs = Math.abs(bps);
  const whole = Math.floor(abs / 100);
  return `${bps < 0 ? "-" : "+"}${whole}.${String(abs % 100).padStart(2, "0")}%`;
}

function dollars(cents: number): string {
  return `$${Math.floor(cents / 100).toLocaleString("en-US")}.${String(cents % 100).padStart(2, "0")}`;
}
