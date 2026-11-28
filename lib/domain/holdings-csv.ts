import Papa from "papaparse";
import { dollarsToCents } from "./money";

export type HoldingRow = {
  /** Spreadsheet row number: the header is row 1, data starts at row 2. */
  rowNumber: number;
  ticker: string;
  /** An exact decimal string, never a JS number. */
  quantity: string;
  costBasisCents: number;
};

export type HoldingsCsvResult = {
  ok: true;
  rows: HoldingRow[];
  errors: never[];
};

export function parseHoldingsCsv(text: string): HoldingsCsvResult {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: true });
  const [, ...data] = parsed.data;
  const rows = data.map((cells, index) => ({
    rowNumber: index + 2,
    ticker: cells[0].trim().toUpperCase(),
    quantity: cells[1].trim(),
    costBasisCents: dollarsToCents(cells[2]),
  }));
  return { ok: true, rows, errors: [] };
}
