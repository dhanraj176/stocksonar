import "server-only";
import { z } from "zod";
import {
  positionInputSchema,
  positionRowSchema,
  tickerSchema,
  type PositionInput,
  type PositionRow,
} from "@/lib/domain/positions";
import { requireUser } from "./current-user";
import { createServerSupabase } from "./server";

// quantity is numeric(18,6); ::text keeps it an exact decimal string.
const COLUMNS =
  "id, user_id, ticker, quantity::text, cost_basis_cents, source, created_at, updated_at";

// The signed-in user's positions, read through RLS (and filtered by user_id too).
export async function listMyPositions(): Promise<PositionRow[]> {
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("positions")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .order("ticker");

  if (error) throw new Error("Could not load your positions.", { cause: error });
  return (data ?? []).map((row) => positionRowSchema.parse(row));
}

// Inserts the position, or replaces the user's existing row for that ticker.
export async function upsertMyPosition(input: PositionInput): Promise<PositionRow> {
  const parsed = positionInputSchema.parse(input);
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("positions")
    .upsert(
      {
        user_id: user.id,
        ticker: parsed.ticker,
        quantity: parsed.quantity,
        cost_basis_cents: parsed.costBasisCents,
        source: parsed.source,
      },
      { onConflict: "user_id,ticker" },
    )
    .select(COLUMNS)
    .single();

  if (error) throw new Error("Could not save your position.", { cause: error });
  return positionRowSchema.parse(data);
}

export const MAX_IMPORT_ROWS = 500;

const importRowsSchema = z
  .array(positionInputSchema.omit({ source: true }))
  .min(1)
  .max(MAX_IMPORT_ROWS)
  .refine((rows) => new Set(rows.map((row) => row.ticker)).size === rows.length, {
    message: "Duplicate ticker in one import",
  });

// Saves an import (CSV or screenshot) as ONE upsert, so it is all or nothing (one statement is one transaction).
// Tickers the user holds that are not in the batch are left alone. Returns the rows written.
export async function upsertMyPositions(
  input: Omit<PositionInput, "source">[],
  source: "csv" | "screenshot" = "csv",
): Promise<number> {
  const rows = importRowsSchema.parse(input);
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("positions").upsert(
    rows.map((row) => ({
      user_id: user.id,
      ticker: row.ticker,
      quantity: row.quantity,
      cost_basis_cents: row.costBasisCents,
      source,
    })),
    { onConflict: "user_id,ticker" },
  );

  if (error) throw new Error("Could not save your positions.", { cause: error });
  return rows.length;
}

export async function deleteMyPosition(ticker: string): Promise<void> {
  const normalised = tickerSchema.parse(ticker);
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("positions")
    .delete()
    .eq("user_id", user.id)
    .eq("ticker", normalised);

  if (error) throw new Error("Could not delete your position.", { cause: error });
}
