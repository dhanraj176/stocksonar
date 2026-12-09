"use server";

import { getEdgarClient } from "@/lib/data/edgar";
import { checkTickers } from "@/lib/data/ticker-check";
import { listMyPositions, upsertMyPositions } from "@/lib/db/positions";
import { MAX_CSV_BYTES, parseHoldingsCsv } from "@/lib/domain/holdings-csv";
import { buildImportPreview, type ImportPreview } from "@/lib/domain/import-preview";

export type ImportState =
  | undefined
  | { error: string }
  | { step: "preview"; csvText: string; fileName: string; preview: ImportPreview }
  | { step: "done"; imported: number };

const TOO_LARGE = "The file is too large: the limit is 200 KB.";
const NOT_SET_UP = "Ticker checking is not set up. Try again later.";

// The client throws when SEC_USER_AGENT is unset. Only that is caught here:
// the error text is dropped on purpose, and other failures (like the signed-out redirect) still throw.
function tickerCheckDeps(): Parameters<typeof checkTickers>[1] | undefined {
  try {
    return { edgar: getEdgarClient() };
  } catch {
    return undefined;
  }
}

// Parse, ticker-check and compare with what the user holds. Writes nothing.
async function analyze(csvText: string): Promise<{ error: string } | { preview: ImportPreview }> {
  const parsed = parseHoldingsCsv(csvText);
  if (!parsed.ok) return { error: parsed.error };

  const deps = tickerCheckDeps();
  if (!deps) return { error: NOT_SET_UP };

  const [statuses, existing] = await Promise.all([
    checkTickers(
      parsed.rows.map((row) => row.ticker),
      deps,
    ),
    listMyPositions(),
  ]);

  return {
    preview: buildImportPreview({
      rows: parsed.rows,
      rowErrors: parsed.errors,
      statuses,
      existingTickers: existing.map((position) => position.ticker),
    }),
  };
}

export async function previewImport(_state: ImportState, formData: FormData): Promise<ImportState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
  // Checked from File.size so an oversized upload is never read into memory.
  if (file.size > MAX_CSV_BYTES) return { error: TOO_LARGE };

  const csvText = await file.text();
  const result = await analyze(csvText);
  if ("error" in result) return { error: result.error };
  // Display only: the browser picked this name, so it is never used for any decision.
  return { step: "preview", csvText, fileName: file.name, preview: result.preview };
}

// Never trusts the browser: the only input is the CSV text (and the skip flag), and everything
// is parsed, validated and ticker-checked again here. Pre-validated rows are never accepted.
export async function confirmImport(_state: ImportState, formData: FormData): Promise<ImportState> {
  const csvText = formData.get("csv");
  if (typeof csvText !== "string" || csvText === "") return { error: "Choose a CSV file." };

  const result = await analyze(csvText);
  if ("error" in result) return { error: result.error };

  const failed = result.preview.counts.failed;
  if (failed > 0 && formData.get("skip") !== "on") {
    const rows = failed === 1 ? "1 row" : `${failed} rows`;
    const skip = failed === 1 ? "Skip 1 failed row" : `Skip ${failed} failed rows`;
    return {
      error: `${rows} failed. Tick “${skip}” to import the rest, or fix the file and upload it again.`,
    };
  }

  if (result.preview.validRows.length === 0) return { error: "There are no valid rows to import." };

  const imported = await upsertMyPositions(
    result.preview.validRows.map(({ ticker, quantity, costBasisCents }) => ({
      ticker,
      quantity,
      costBasisCents,
    })),
  );
  return { step: "done", imported };
}
