import type { HoldingRow, RowError } from "./holdings-csv";

export type TickerStatus = "known" | "unknown" | "unverified";

export type PreviewRow = HoldingRow & { replacesExisting: boolean };

export type ImportPreview = {
  validRows: PreviewRow[];
  /** Parse errors and ticker-check failures together, in row order. */
  errors: RowError[];
  counts: { valid: number; failed: number; replacing: number };
};

export type ImportPreviewInput = {
  rows: HoldingRow[];
  rowErrors: RowError[];
  statuses: Record<string, TickerStatus>;
  /** Tickers the user already holds. */
  existingTickers: string[];
};

export function buildImportPreview(input: ImportPreviewInput): ImportPreview {
  const existing = new Set(input.existingTickers);
  const validRows: PreviewRow[] = [];
  const errors: RowError[] = [...input.rowErrors];

  for (const row of input.rows) {
    const status = input.statuses[row.ticker] ?? "unverified";
    if (status === "known") {
      validRows.push({ ...row, replacesExisting: existing.has(row.ticker) });
    } else if (status === "unknown") {
      errors.push({ rowNumber: row.rowNumber, message: `${row.ticker} is not a ticker we could find.` });
    } else {
      errors.push({ rowNumber: row.rowNumber, message: `Could not verify ${row.ticker}, try again.` });
    }
  }

  errors.sort((a, b) => a.rowNumber - b.rowNumber);
  return {
    validRows,
    errors,
    counts: {
      valid: validRows.length,
      failed: errors.length,
      replacing: validRows.filter((row) => row.replacesExisting).length,
    },
  };
}
