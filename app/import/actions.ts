"use server";

import { z } from "zod";
import { readScreenshot } from "@/lib/agents/screenshot-reader";
import { getEdgarClient } from "@/lib/data/edgar";
import { canImportScreenshots } from "@/lib/data/screenshot-access";
import { checkTickers } from "@/lib/data/ticker-check";
import { requireUser } from "@/lib/db/current-user";
import { listMyPositions, upsertMyPositions } from "@/lib/db/positions";
import {
  MAX_CSV_BYTES,
  MAX_ROWS,
  parseHoldingsCsv,
  type HoldingRow,
  type RowError,
} from "@/lib/domain/holdings-csv";
import { buildImportPreview, type ImportPreview } from "@/lib/domain/import-preview";
import { checkImageSize, detectImageType } from "@/lib/domain/screenshot-image";
import { validateScreenshotHoldings, type ScreenshotHolding } from "@/lib/domain/screenshot-rows";

export type ImportState =
  | undefined
  | { error: string }
  | { step: "preview"; source: "csv"; csvText: string; fileName: string; preview: ImportPreview }
  | {
      step: "preview";
      source: "screenshot";
      candidates: ScreenshotHolding[];
      fileName: string;
      preview: ImportPreview;
    }
  | { step: "done"; imported: number };

const TOO_LARGE = "The file is too large: the limit is 200 KB.";
const NOT_SET_UP = "Ticker checking is not set up. Try again later.";
const NOT_ENABLED = "Screenshot import isn't enabled for your account yet. Use a CSV.";
const NO_SCREENSHOT = "Choose a screenshot.";
const WRONG_TYPE = "Use a PNG, JPEG or WebP screenshot.";
const NO_HOLDINGS = "No holdings found in that screenshot. Try a clearer one or use a CSV.";
const BAD_CANDIDATES = "Could not read the screenshot rows. Upload the screenshot again.";

// The client throws when SEC_USER_AGENT is unset. Only that is caught here:
// the error text is dropped on purpose, and other failures (like the signed-out redirect) still throw.
function tickerCheckDeps(): Parameters<typeof checkTickers>[1] | undefined {
  try {
    return { edgar: getEdgarClient() };
  } catch {
    return undefined;
  }
}

// Ticker-check validated rows and compare with what the user holds. Writes nothing.
// Shared by the CSV and screenshot paths.
async function analyzeCandidates(
  rows: HoldingRow[],
  rowErrors: RowError[],
): Promise<{ error: string } | { preview: ImportPreview }> {
  const deps = tickerCheckDeps();
  if (!deps) return { error: NOT_SET_UP };

  const [statuses, existing] = await Promise.all([
    checkTickers(
      rows.map((row) => row.ticker),
      deps,
    ),
    listMyPositions(),
  ]);

  return {
    preview: buildImportPreview({
      rows,
      rowErrors,
      statuses,
      existingTickers: existing.map((position) => position.ticker),
    }),
  };
}

async function analyzeCsv(csvText: string): Promise<{ error: string } | { preview: ImportPreview }> {
  const parsed = parseHoldingsCsv(csvText);
  if (!parsed.ok) return { error: parsed.error };
  return analyzeCandidates(parsed.rows, parsed.errors);
}

async function analyzeScreenshotRows(
  candidates: ScreenshotHolding[],
): Promise<{ error: string } | { preview: ImportPreview }> {
  const validated = validateScreenshotHoldings(candidates);
  return analyzeCandidates(validated.rows, validated.errors);
}

// The skip rule and the single atomic write, shared by both confirm actions.
async function saveValidRows(
  preview: ImportPreview,
  formData: FormData,
  source: "csv" | "screenshot",
): Promise<ImportState> {
  const failed = preview.counts.failed;
  if (failed > 0 && formData.get("skip") !== "on") {
    const rows = failed === 1 ? "1 row" : `${failed} rows`;
    const skip = failed === 1 ? "Skip 1 failed row" : `Skip ${failed} failed rows`;
    return {
      error: `${rows} failed. Tick “${skip}” to import the rest, or fix the file and upload it again.`,
    };
  }

  if (preview.validRows.length === 0) return { error: "There are no valid rows to import." };

  const rows = preview.validRows.map(({ ticker, quantity, costBasisCents }) => ({
    ticker,
    quantity,
    costBasisCents,
  }));
  const imported =
    source === "csv" ? await upsertMyPositions(rows) : await upsertMyPositions(rows, source);
  return { step: "done", imported };
}

export async function previewImport(_state: ImportState, formData: FormData): Promise<ImportState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  // Checked from File.size so an oversized upload is never read into memory.
  if (file.size > MAX_CSV_BYTES) return { error: TOO_LARGE };

  const csvText = await file.text();
  const result = await analyzeCsv(csvText);
  if ("error" in result) return { error: result.error };
  // Display only: the browser picked this name, so it is never used for any decision.
  return { step: "preview", source: "csv", csvText, fileName: file.name, preview: result.preview };
}

// Never trusts the browser: the only input is the CSV text (and the skip flag), and everything
// is parsed, validated and ticker-checked again here. Pre-validated rows are never accepted.
export async function confirmImport(_state: ImportState, formData: FormData): Promise<ImportState> {
  const csvText = formData.get("csv");
  if (typeof csvText !== "string" || csvText === "") return { error: "Choose a CSV file." };

  const result = await analyzeCsv(csvText);
  if ("error" in result) return { error: result.error };

  return saveValidRows(result.preview, formData, "csv");
}

// Order matters: sign-in first (a signed-out call never spends model credits), then the
// allowlist, then size, then the file's own bytes, then the model. The image stays in a local
// variable and is dropped on return: it is never stored, logged or sent back to the browser.
export async function previewScreenshot(
  _state: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const user = await requireUser();
  if (!canImportScreenshots(user.id)) return { error: NOT_ENABLED };

  const file = formData.get("file");
  if (!(file instanceof File)) return { error: NO_SCREENSHOT };
  const sizeError = checkImageSize(file.size);
  if (sizeError) return { error: sizeError };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectImageType(bytes);
  if (!mimeType) return { error: WRONG_TYPE };

  const read = await readScreenshot({ bytes, mimeType });
  if (!read.ok) return { error: read.error };
  if (read.holdings.length === 0) return { error: NO_HOLDINGS };

  const result = await analyzeScreenshotRows(read.holdings);
  if ("error" in result) return { error: result.error };
  // The file name is display only: the browser picked it, so it is never used for any decision.
  return {
    step: "preview",
    source: "screenshot",
    candidates: read.holdings,
    fileName: file.name,
    preview: result.preview,
  };
}

// What the browser posts back is untrusted text: the same strict shape the model answer must have,
// plus the 500 cap. Unknown fields are dropped, and the image is never sent again.
const candidatesSchema = z
  .array(
    z.object({
      ticker: z.string().max(20),
      shares: z.string().max(40),
      totalCost: z.string().max(40).nullable(),
      perShareCost: z.string().max(40).nullable(),
    }),
  )
  .max(MAX_ROWS);

// Re-validates everything from the candidates JSON (and the skip flag): rows, ticker check and
// the skip rule. It never accepts pre-validated rows and never calls the model.
export async function confirmScreenshotImport(
  _state: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const user = await requireUser();
  if (!canImportScreenshots(user.id)) return { error: NOT_ENABLED };

  const raw = formData.get("candidates");
  if (typeof raw !== "string" || raw === "") return { error: NO_SCREENSHOT };

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { error: BAD_CANDIDATES };
  }
  const parsed = candidatesSchema.safeParse(json);
  if (!parsed.success) return { error: BAD_CANDIDATES };

  const result = await analyzeScreenshotRows(parsed.data);
  if ("error" in result) return { error: result.error };

  return saveValidRows(result.preview, formData, "screenshot");
}
