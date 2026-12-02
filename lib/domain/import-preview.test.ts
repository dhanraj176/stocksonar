import { describe, expect, it } from "vitest";
import type { HoldingRow, RowError } from "./holdings-csv";
import { buildImportPreview } from "./import-preview";

const row = (rowNumber: number, ticker: string): HoldingRow => ({
  rowNumber,
  ticker,
  quantity: "1",
  costBasisCents: 100,
});

describe("buildImportPreview", () => {
  it("separates valid rows, turns unknown and unverified tickers into row errors, and marks replacements", () => {
    const rowErrors: RowError[] = [{ rowNumber: 3, message: "Shares is blank." }];

    const preview = buildImportPreview({
      rows: [row(2, "AAPL"), row(4, "ZZZZ"), row(5, "MSFT"), row(6, "FLKY")],
      rowErrors,
      statuses: { AAPL: "known", ZZZZ: "unknown", MSFT: "known", FLKY: "unverified" },
      existingTickers: ["MSFT", "TSLA"],
    });

    expect(preview.validRows).toEqual([
      { ...row(2, "AAPL"), replacesExisting: false },
      { ...row(5, "MSFT"), replacesExisting: true },
    ]);
    expect(preview.errors).toEqual([
      { rowNumber: 3, message: "Shares is blank." },
      { rowNumber: 4, message: "ZZZZ is not a ticker we could find." },
      { rowNumber: 6, message: "Could not verify FLKY, try again." },
    ]);
    expect(preview.counts).toEqual({ valid: 2, failed: 3, replacing: 1 });
  });

  it("a ticker with no status is treated as unverified, never saved", () => {
    const preview = buildImportPreview({
      rows: [row(2, "AAPL")],
      rowErrors: [],
      statuses: {},
      existingTickers: [],
    });

    expect(preview.validRows).toEqual([]);
    expect(preview.errors).toEqual([{ rowNumber: 2, message: "Could not verify AAPL, try again." }]);
  });
});
