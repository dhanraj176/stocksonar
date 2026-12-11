import Papa from "papaparse";
import { dollarsToCents } from "./money";
import { quantitySchema, tickerSchema } from "./positions";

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

// Shares stay a string end to end and never pass through Number.
function validateShares(raw: string): { quantity: string } | { message: string } {
  if (raw === "") return { message: "Shares is blank." };
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    return { message: "Shares must be a plain positive number like 10.5." };
  }
  if ((raw.split(".")[1] ?? "").length > 6) {
    return { message: "Shares can have at most 6 decimal places." };
  }
  if (!/[1-9]/.test(raw)) return { message: "Shares must be greater than zero." };
  const parsed = quantitySchema.safeParse(raw);
  if (!parsed.success) return { message: "Shares must be a plain positive number like 10.5." };
  return { quantity: parsed.data };
}

// A plain decimal total in dollars; "$1,234.56" is rejected rather than guessed at.
function validateCostBasis(raw: string): { cents: number } | { message: string } {
  if (raw === "") return { message: "Cost basis is blank." };
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    return { message: "Cost basis must be a plain number like 1234.56 (no $ or commas)." };
  }
  try {
    return { cents: dollarsToCents(raw) };
  } catch {
    return { message: "Cost basis is too large." };
  }
}

export const MAX_CSV_BYTES = 200 * 1024;
export const MAX_ROWS = 500;

const MAX_ECHO = 20;

// Cell text repeated in an error is untrusted: strip control characters and cap the length.
function echo(cell: string): string {
  const clean = cell.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
  return clean.length > MAX_ECHO ? `${clean.slice(0, MAX_ECHO)}…` : clean;
}

const isBlank =(cells: string[]) => cells.every((cell) => cell.trim() === "");

/** One unvalidated row of text, whether it came from a CSV or a screenshot. */
export type HoldingCandidate = {
  rowNumber: number;
  ticker: string;
  shares: string;
  costBasis: string;
};

/** The ticker, shares, cost basis and duplicate rules shared by every import source. */
export function validateHoldingRows(candidates: HoldingCandidate[]): {
  rows: HoldingRow[];
  errors: RowError[];
} {
  const rows: HoldingRow[] = [];
  const errors: RowError[] = [];
  const firstRowByTicker = new Map<string, number>();
  for (const candidate of candidates) {
    const { rowNumber } = candidate;
    const rawTicker = candidate.ticker.trim();
    if (rawTicker === "") {
      errors.push({ rowNumber, message: "Ticker is blank." });
      continue;
    }
    // BRK-B and BRK.B are one position; we store the dotted form.
    const ticker = tickerSchema.safeParse(rawTicker.replace(/-/g, "."));
    if (!ticker.success) {
      errors.push({ rowNumber, message: `"${echo(rawTicker)}" is not a valid ticker.` });
      continue;
    }
    const shares = validateShares(candidate.shares.trim());
    if ("message" in shares) {
      errors.push({ rowNumber, message: shares.message });
      continue;
    }
    const cost = validateCostBasis(candidate.costBasis.trim());
    if ("message" in cost) {
      errors.push({ rowNumber, message: cost.message });
      continue;
    }
    const first = firstRowByTicker.get(ticker.data);
    if (first !== undefined) {
      errors.push({ rowNumber, message: `${ticker.data} already appears on row ${first}.` });
      continue;
    }
    firstRowByTicker.set(ticker.data, rowNumber);
    rows.push({
      rowNumber,
      ticker: ticker.data,
      quantity: shares.quantity,
      costBasisCents: cost.cents,
    });
  }
  return { rows, errors };
}

export function parseHoldingsCsv(text: string): HoldingsCsvResult {
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    return { ok: false, error: "The file is too large: the limit is 200 KB." };
  }

  // The header plus MAX_ROWS + 1 data lines: enough to tell "too many" without parsing the rest.
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { preview: MAX_ROWS + 2 });
  const [header, ...data] = parsed.data;
  const dataRows = data.filter((cells) => !isBlank(cells)).length;
  if (dataRows === 0) return { ok: false, error: "The file has no data rows." };
  if (dataRows > MAX_ROWS) {
    return { ok: false, error: `Too many rows: the limit is ${MAX_ROWS} positions per file.` };
  }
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

  const errors: RowError[] = [];
  const candidates: HoldingCandidate[] = [];
  data.forEach((cells, i) => {
    const rowNumber = i + 2;
    // Blank lines are ignored but still count towards the row number.
    if (isBlank(cells)) return;
    if (cells.length !== headers.length) {
      errors.push({
        rowNumber,
        message: `Expected ${headers.length} columns but found ${cells.length}.`,
      });
      return;
    }
    candidates.push({
      rowNumber,
      ticker: cells[index.ticker],
      shares: cells[index.shares],
      costBasis: cells[index.costBasis],
    });
  });
  const validated = validateHoldingRows(candidates);
  // Column-count errors and validation errors are merged back into row order.
  errors.push(...validated.errors);
  errors.sort((a, b) => a.rowNumber - b.rowNumber);
  return { ok: true, rows: validated.rows, errors };
}
