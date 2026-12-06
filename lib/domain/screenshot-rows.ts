import { type HoldingCandidate, type HoldingRow, type RowError, validateHoldingRows } from "./holdings-csv";

/** One holding as the model read it. Everything is a string so shares never pass through Number. */
export type ScreenshotHolding = {
  ticker: string;
  shares: string;
  totalCost: string | null;
  perShareCost: string | null;
};

const MAX_ECHO = 20;

// A ticker repeated in an error came from an image, so it is untrusted: strip control characters and cap it.
function echo(text: string): string {
  const clean = text.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  return clean.length > MAX_ECHO ? `${clean.slice(0, MAX_ECHO)}…` : clean;
}

/**
 * Only a total cost is accepted. A per-share cost is never multiplied into a total: that row
 * becomes an error for the user to fix. Row numbers are the 1-based positions in the list.
 */
export function validateScreenshotHoldings(holdings: ScreenshotHolding[]): {
  rows: HoldingRow[];
  errors: RowError[];
} {
  const candidates: HoldingCandidate[] = [];
  const errors: RowError[] = [];

  holdings.forEach((holding, i) => {
    const rowNumber = i + 1;
    if (holding.totalCost !== null) {
      candidates.push({
        rowNumber,
        ticker: holding.ticker,
        shares: holding.shares,
        costBasis: holding.totalCost,
      });
    } else if (holding.perShareCost !== null) {
      errors.push({
        rowNumber,
        message: `The screenshot shows only a per-share cost for ${echo(holding.ticker)}. Add the total cost to this row or use a CSV.`,
      });
    } else {
      errors.push({ rowNumber, message: `No cost basis found for ${echo(holding.ticker)}.` });
    }
  });

  const validated = validateHoldingRows(candidates);
  errors.push(...validated.errors);
  errors.sort((a, b) => a.rowNumber - b.rowNumber);
  return { rows: validated.rows, errors };
}
