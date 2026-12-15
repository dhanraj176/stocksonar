import "server-only";
import { z } from "zod";
import {
  evidenceSchema,
  MAX_THESES_PER_USER,
  thesisRowSchema,
  thesisTextSchema,
  VERDICTS,
  type Evidence,
  type ThesisRow,
  type Verdict,
} from "@/lib/domain/thesis";
import { dismissedAfter, hasActiveAlert } from "@/lib/domain/thesis-alert";
import { parseTicker } from "@/lib/domain/ticker";
import { createAdminSupabase } from "./admin";
import { requireUser } from "./current-user";
import { createServerSupabase } from "./server";

export type { Verdict };

const COLUMNS =
  "user_id, ticker, thesis, verdict, evidence, checked_at, check_started_at, dismissed_source_ids, created_at, updated_at";

/** A stored thesis, camelCase, with UTC ISO timestamps (to the millisecond). */
export type ThesisRecord = {
  ticker: string;
  thesis: string;
  verdict: Verdict | null;
  evidence: Evidence | null;
  checkedAt: string | null;
  checkStartedAt: string | null;
  dismissedSourceIds: string[];
};

/** The contract for #5 (morning brief). See docs/plans/thesis.md, "Contract for #5". */
export type ThesisStatus = { ticker: string; verdict: Verdict | null; checkedAt: string | null; alertActive: boolean };

function canonicalTicker(ticker: string): string {
  const canonical = parseTicker(ticker);
  if (canonical === null) throw new Error("Not a ticker.");
  return canonical;
}

function toIso(timestamp: string | null): string | null {
  return timestamp === null ? null : new Date(timestamp).toISOString();
}

function toRecord(row: ThesisRow): ThesisRecord {
  return {
    ticker: row.ticker,
    thesis: row.thesis,
    verdict: row.verdict,
    evidence: row.evidence,
    checkedAt: toIso(row.checked_at),
    checkStartedAt: toIso(row.check_started_at),
    dismissedSourceIds: row.dismissed_source_ids,
  };
}

/** The signed-in user's theses, held or not, read through RLS (and filtered by user_id too), by ticker. */
export async function listMyTheses(): Promise<ThesisRecord[]> {
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("theses").select(COLUMNS).eq("user_id", user.id).order("ticker");

  if (error) throw new Error("Could not load your theses.", { cause: error });
  return (data ?? []).map((row) => toRecord(thesisRowSchema.parse(row)));
}

/**
 * The contract for #5: one entry per saved thesis, by ticker. alertActive is true only when the
 * stored verdict is weakened and at least one against-source isn't dismissed. Never calls a model
 * or EDGAR.
 */
export async function listMyThesisStatuses(): Promise<ThesisStatus[]> {
  const theses = await listMyTheses();
  return theses.map((thesis) => ({
    ticker: thesis.ticker,
    verdict: thesis.verdict,
    checkedAt: thesis.checkedAt,
    alertActive: hasActiveAlert(thesis),
  }));
}

/** The signed-in user's thesis for one ticker (any spelling parseTicker accepts), or null. */
export async function getMyThesis(ticker: string): Promise<ThesisRecord | null> {
  const canonical = canonicalTicker(ticker);
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("theses")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .eq("ticker", canonical)
    .maybeSingle();

  if (error) throw new Error("Could not load your thesis.", { cause: error });
  return data ? toRecord(thesisRowSchema.parse(data)) : null;
}

/** The 30-thesis cap refused a save (errcode 54000, from theses_limit_per_user). */
export class TooManyThesesError extends Error {
  constructor(options?: ErrorOptions) {
    super(`You can save up to ${MAX_THESES_PER_USER} theses.`, options);
    this.name = "TooManyThesesError";
  }
}

/** Postgres program_limit_exceeded, raised by the theses_limit_per_user trigger. */
const PROGRAM_LIMIT_EXCEEDED = "54000";

/**
 * Saves the user's thesis for a ticker, trimmed. New text clears the stored check (a trigger in
 * the database); the same text changes nothing. Throws TooManyThesesError at the 30-thesis cap.
 */
export async function saveMyThesis(ticker: string, text: string): Promise<ThesisRecord> {
  const canonical = canonicalTicker(ticker);
  const thesis = thesisTextSchema.parse(text);
  const user = await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("theses")
    .upsert({ user_id: user.id, ticker: canonical, thesis }, { onConflict: "user_id,ticker" })
    .select(COLUMNS)
    .single();

  if (error) {
    if (error.code === PROGRAM_LIMIT_EXCEEDED) throw new TooManyThesesError({ cause: error });
    throw new Error("Could not save your thesis.", { cause: error });
  }
  return toRecord(thesisRowSchema.parse(data));
}

/**
 * A refusal says `limitedBy: "daily"` when the per-user cap (MAX_CHECKS_PER_DAY in 24 hours)
 * refused it; a per-ticker refusal (2 or 10 minutes) has no limitedBy.
 */
export type ClaimResult =
  | { ok: true; nextCheckAt: string }
  | { ok: false; retryAt: string; limitedBy?: "daily" }
  | { ok: false; missing: true };

const claimRowsSchema = z.array(
  z.object({
    claimed: z.boolean(),
    next_check_at: z.string(),
    limited_by: z.enum(["ticker", "daily"]).nullable().optional(),
  }),
);

/**
 * Starts a check if the rate limits allow it (claim_thesis_check, with the database clock). Through
 * the session client: the function can only block a check, never unblock one.
 */
export async function claimMyThesisCheck(ticker: string): Promise<ClaimResult> {
  const canonical = canonicalTicker(ticker);
  await requireUser();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("claim_thesis_check", { p_ticker: canonical });

  if (error) throw new Error("Could not start the check.", { cause: error });
  const [row] = claimRowsSchema.parse(data);
  if (row === undefined) return { ok: false, missing: true };
  const at = new Date(row.next_check_at).toISOString();
  if (row.claimed) return { ok: true, nextCheckAt: at };
  return row.limited_by === "daily" ? { ok: false, retryAt: at, limitedBy: "daily" } : { ok: false, retryAt: at };
}

const serverSaveSchema = z.object({
  userId: z.uuid(),
  ticker: z.string().refine((ticker) => parseTicker(ticker) === ticker, { message: "Not a canonical ticker" }),
  thesis: z.string().min(1),
  verdict: z.enum(VERDICTS),
  evidence: evidenceSchema,
});

/**
 * Stores a check that passed every validation, through the admin client: save_thesis_check is
 * executable by service_role only, so no signed-in user can store an unvalidated check. The caller
 * must have called requireUser() and pass its user id, never one from a form; `checkedText` is the
 * text read from the user's own row. Returns false when that text has since changed.
 */
export async function saveThesisCheckAsServer(
  userId: string,
  ticker: string,
  checkedText: string,
  result: { verdict: Verdict; evidence: Evidence },
): Promise<boolean> {
  const input = serverSaveSchema.parse({ userId, ticker, thesis: checkedText, ...result });
  const { data, error } = await createAdminSupabase().rpc("save_thesis_check", {
    p_user_id: input.userId,
    p_ticker: input.ticker,
    p_thesis: input.thesis,
    p_verdict: input.verdict,
    p_evidence: input.evidence,
  });

  if (error) throw new Error("Could not save the check.", { cause: error });
  return z.boolean().parse(data);
}

/**
 * Dismisses the alert of the check the user saw: adds its against-sources to the dismissed ids.
 * `seenCheckedAt` is the check time the page showed; if a newer check has landed since, nothing
 * changes and it returns false, so sources the user hasn't seen are never dismissed.
 */
export async function dismissMyThesisAlert(ticker: string, seenCheckedAt: string): Promise<boolean> {
  const canonical = canonicalTicker(ticker);
  const seen = z.iso.datetime({ offset: true }).parse(seenCheckedAt);
  const user = await requireUser();
  const supabase = await createServerSupabase();

  const read = await supabase
    .from("theses")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .eq("ticker", canonical)
    .maybeSingle();
  if (read.error) throw new Error("Could not dismiss the alert.", { cause: read.error });
  if (!read.data) return false;

  const row = thesisRowSchema.parse(read.data);
  // Compared to the millisecond, as the page shows it; Postgres keeps microseconds.
  if (row.checked_at === null || Date.parse(row.checked_at) !== Date.parse(seen)) return false;

  const { data, error } = await supabase
    .from("theses")
    .update({ dismissed_source_ids: dismissedAfter(row.dismissed_source_ids, row.evidence) })
    .eq("user_id", user.id)
    .eq("ticker", canonical)
    // The stored value exactly, so a check that lands in between makes this match nothing.
    .eq("checked_at", row.checked_at)
    .select("ticker");

  if (error) throw new Error("Could not dismiss the alert.", { cause: error });
  return (data ?? []).length > 0;
}
