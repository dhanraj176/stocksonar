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

const ALIASES = {
  ticker: ["ticker", "symbol"],
  shares: ["shares", "quantity", "qty"],
  costBasis: ["costbasis", "costbasistotal", "totalcost"],
} as const;

// Headers match ignoring case, spaces and underscores.
function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[\s_]/g, "");
}

function findColumn(headers: string[], aliases: readonly string[]): number {
  return headers.findIndex((header) => aliases.includes(header));
}

export function parseHoldingsCsv(text: string): HoldingsCsvResult {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: true });
  const [header, ...data] = parsed.data;
  const headers = header.map(normalizeHeader);
  const ticker = findColumn(headers, ALIASES.ticker);
  const shares = findColumn(headers, ALIASES.shares);
  const costBasis = findColumn(headers, ALIASES.costBasis);

  const rows = data.map((cells, index) => ({
    rowNumber: index + 2,
    ticker: cells[ticker].trim().toUpperCase(),
    quantity: cells[shares].trim(),
    costBasisCents: dollarsToCents(cells[costBasis]),
  }));
  return { ok: true, rows, errors: [] };
}
