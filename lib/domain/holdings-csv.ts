import Papa from "papaparse";
import { dollarsToCents } from "./money";
import { tickerSchema } from "./positions";

export type HoldingRow = {
  /** Spreadsheet row number: the header is row 1, data starts at row 2. */
  rowNumber: number;
  ticker: string;
  /** An exact decimal string, never a JS number. */
  quantity: string;
  costBasisCents: number;
};

export type RowError = { rowNumber: number; message: string };

export type HoldingsCsvResult =
  | { ok: true; rows: HoldingRow[]; errors: RowError[] }
  | { ok: false; error: string };

const FIELDS = {
  ticker: { label: "ticker", aliases: ["ticker", "symbol"] },
  shares: { label: "shares", aliases: ["shares", "quantity", "qty"] },
  costBasis: { label: "cost basis", aliases: ["costbasis", "costbasistotal", "totalcost"] },
} as const;

type Field = keyof typeof FIELDS;

const PER_SHARE_HEADERS = ["pershare", "avgcost", "averagecost"];
const PER_SHARE_ERROR = "Cost basis must be the total for the position, not per share.";

// Headers match ignoring case, spaces and underscores.
function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[\s_]/g, "");
}

function findColumn(headers: string[], field: Field): { index: number } | { error: string } {
  const { label, aliases } = FIELDS[field];
  const matches = headers.flatMap((header, index) =>
    (aliases as readonly string[]).includes(header) ? [index] : [],
  );
  if (matches.length === 0) return { error: `Missing a ${label} column.` };
  if (matches.length > 1) return { error: `The ${label} column appears more than one time.` };
  return { index: matches[0] };
}

export function parseHoldingsCsv(text: string): HoldingsCsvResult {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: true });
  const [header, ...data] = parsed.data;
  const headers = header.map(normalizeHeader);

  if (headers.some((name) => PER_SHARE_HEADERS.includes(name))) {
    return { ok: false, error: PER_SHARE_ERROR };
  }

  const index = {} as Record<Field, number>;
  for (const field of Object.keys(FIELDS) as Field[]) {
    const column = findColumn(headers, field);
    if ("error" in column) return { ok: false, error: column.error };
    index[field] = column.index;
  }

  const rows: HoldingRow[] = [];
  const errors: RowError[] = [];
  data.forEach((cells, i) => {
    const rowNumber = i + 2;
    const rawTicker = cells[index.ticker].trim();
    if (rawTicker === "") {
      errors.push({ rowNumber, message: "Ticker is blank." });
      return;
    }
    // BRK-B and BRK.B are one position; we store the dotted form.
    const ticker = tickerSchema.safeParse(rawTicker.replace(/-/g, "."));
    if (!ticker.success) {
      errors.push({ rowNumber, message: `"${rawTicker}" is not a valid ticker.` });
      return;
    }
    rows.push({
      rowNumber,
      ticker: ticker.data,
      quantity: cells[index.shares].trim(),
      costBasisCents: dollarsToCents(cells[index.costBasis]),
    });
  });
  return { ok: true, rows, errors };
}
