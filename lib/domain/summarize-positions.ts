export type CostPosition = { ticker: string; costBasisCents: number };

export type PositionsSummary = {
  count: number;
  /** The first 3 tickers by cost, then " +N more": "AAPL, MSFT, NVDA +2 more". Empty with no positions. */
  tickersLabel: string;
  totalCostCents: number;
  /** The position with the highest cost (ties go to the alphabetically first ticker), or null with none. */
  largest: { ticker: string; shareOfCostBps: number } | null;
};

const LISTED_TICKERS = 3;

// Highest cost first; a tie goes to the alphabetically first ticker.
function byCostThenTicker(a: CostPosition, b: CostPosition): number {
  if (a.costBasisCents !== b.costBasisCents) return b.costBasisCents - a.costBasisCents;
  return a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0;
}

/**
 * The dashboard's summary row, at cost: how many positions, which ones, the total cost and the
 * largest position's share of it in basis points (rounded half up). Integer cents throughout; the
 * share uses BigInt so large amounts stay exact. Throws RangeError for a cost that isn't a
 * non-negative integer, or a total beyond Number.MAX_SAFE_INTEGER.
 */
export function summarizePositions(positions: readonly CostPosition[]): PositionsSummary {
  for (const { ticker, costBasisCents } of positions) {
    if (!Number.isSafeInteger(costBasisCents) || costBasisCents < 0) {
      throw new RangeError(`Cost basis of ${ticker} must be a non-negative integer number of cents: ${costBasisCents}`);
    }
  }

  const sorted = [...positions].sort(byCostThenTicker);
  const total = sorted.reduce((sum, p) => sum + BigInt(p.costBasisCents), 0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Total cost too large");
  }

  const listed = sorted
    .slice(0, LISTED_TICKERS)
    .map((p) => p.ticker)
    .join(", ");
  const more = sorted.length - LISTED_TICKERS;
  const top = sorted[0];

  return {
    count: sorted.length,
    tickersLabel: more > 0 ? `${listed} +${more} more` : listed,
    totalCostCents: Number(total),
    largest: top
      ? {
          ticker: top.ticker,
          shareOfCostBps: total === 0n ? 0 : Number((BigInt(top.costBasisCents) * 20_000n + total) / (2n * total)),
        }
      : null,
  };
}
