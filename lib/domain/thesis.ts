import { z } from "zod";
import { parseTicker } from "./ticker";

/** The verdicts a thesis check can give, as the database's check allows them. */
export const VERDICTS = ["supported", "mixed", "weakened", "insufficient"] as const;

export type Verdict = (typeof VERDICTS)[number];

export const MAX_THESIS_CHARS = 500;

/** The schema's cap on evidence items. The prompt states it too. */
export const MAX_EVIDENCE_ITEMS = 4;

/**
 * Any attempt blocks the next check for 2 minutes; a passing check blocks it for 10. Keep these in
 * step with claim_thesis_check in supabase/migrations/20261212000000_create_theses.sql, which
 * enforces them with the database clock. Here they only tell the user when they can check again.
 */
export const CHECK_RETRY_MS = 2 * 60_000;
export const CHECK_COOLDOWN_MS = 10 * 60_000;

/**
 * Per user, whatever the ticker: at most 10 check attempts in 24 hours, and at most 30 theses.
 * Keep in step with supabase/migrations/20261212010000_thesis_limits.sql, which enforces them.
 */
export const MAX_CHECKS_PER_DAY = 10;
export const CHECK_DAY_MS = 24 * 60 * 60_000;
export const MAX_THESES_PER_USER = 30;

/**
 * Bidirectional controls (U+061C, U+200E, U+200F, U+202A-U+202E, U+2066-U+2069) and zero-width
 * characters (U+200B-U+200D, U+2060, U+FEFF). They can make the text read differently from what
 * is stored (or what the model sees), and a lone zero-width space would pass a blank check.
 */
const INVISIBLE_OR_DIRECTIONAL = /[\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;

/** Code points, like Postgres char_length, so an emoji counts once (a UTF-16 length counts it twice). */
export function thesisLength(text: string): number {
  return Array.from(text).length;
}

/** The thesis as the user writes it: trimmed, then 1 to 500 code points, with no invisible or bidi characters. */
export const thesisTextSchema = z
  .string()
  .trim()
  .min(1, { message: "Write your thesis." })
  .refine((text) => !INVISIBLE_OR_DIRECTIONAL.test(text), {
    message: "Remove invisible or text-direction characters from your thesis.",
  })
  .refine((text) => thesisLength(text) <= MAX_THESIS_CHARS, {
    message: `Keep your thesis to ${MAX_THESIS_CHARS} characters.`,
  });

/**
 * When the next check may start (a UTC ISO string): the later of 2 minutes after the latest attempt
 * and 10 minutes after the latest passing check, or null when neither applies. Always true to show
 * as "after {time}", so rendering it needs no clock.
 */
export function nextCheckAt(checkStartedAt: string | null, checkedAt: string | null): string | null {
  const limits = [
    checkStartedAt === null ? null : Date.parse(checkStartedAt) + CHECK_RETRY_MS,
    checkedAt === null ? null : Date.parse(checkedAt) + CHECK_COOLDOWN_MS,
  ].filter((limit) => limit !== null);
  return limits.length === 0 ? null : new Date(Math.max(...limits)).toISOString();
}

const VERDICT_LINES: Record<Verdict, string> = {
  supported: "The filings support your thesis",
  mixed: "The filings are mixed on your thesis",
  weakened: "The filings weaken your thesis",
  insufficient: "There isn't enough in the filings to judge it.",
};

/** Fixed page text for a verdict, never model output. */
export function verdictLine(verdict: Verdict): string {
  return VERDICT_LINES[verdict];
}

export type BadgeTone = "success" | "danger" | "muted";

export type ThesisBadge = { kind: "badge"; label: string; tone: BadgeTone } | { kind: "add" };

const BADGES: Record<Verdict, { label: string; tone: BadgeTone }> = {
  weakened: { label: "Thesis weakened", tone: "danger" },
  mixed: { label: "Thesis mixed", tone: "muted" },
  supported: { label: "Thesis supported", tone: "success" },
  insufficient: { label: "Not enough evidence", tone: "muted" },
};

/** The dashboard badge for a holding: a verdict, "Not checked" (null), or a link to add one ("none"). */
export function thesisBadge(verdict: Verdict | null | "none"): ThesisBadge {
  if (verdict === "none") return { kind: "add" };
  if (verdict === null) return { kind: "badge", label: "Not checked", tone: "muted" };
  return { kind: "badge", ...BADGES[verdict] };
}

export const STANCES = ["for", "against"] as const;

export type Stance = (typeof STANCES)[number];

/** A stored check's evidence: the items, and each cited source with what its link needs. */
export const evidenceSchema = z.object({
  items: z
    .array(
      z.object({
        stance: z.enum(STANCES),
        text: z.string().min(1),
        sourceIds: z.array(z.string().min(1)).min(1),
      }),
    )
    .max(MAX_EVIDENCE_ITEMS),
  sources: z.array(z.object({ id: z.string().min(1), url: z.string(), title: z.string().optional() })),
});

export type Evidence = z.infer<typeof evidenceSchema>;

const timestamp = z.iso.datetime({ offset: true });

/**
 * Exactly what the database returns for a thesis (snake_case, timestamps with a +00:00 offset).
 * Checked on every read, so a row that doesn't match is never shown.
 */
export const thesisRowSchema = z
  .object({
    user_id: z.uuid(),
    ticker: z.string().refine((ticker) => parseTicker(ticker) === ticker, { message: "Not a canonical ticker" }),
    // The database's own check (1-500 code points, not blank), not thesisTextSchema: a row written
    // around the app needn't be trimmed, and it shouldn't break the page.
    thesis: z.string().refine((text) => /\S/.test(text) && thesisLength(text) <= MAX_THESIS_CHARS, {
      message: "Not a valid thesis",
    }),
    verdict: z.enum(VERDICTS).nullable(),
    evidence: evidenceSchema.nullable(),
    checked_at: timestamp.nullable(),
    check_started_at: timestamp.nullable(),
    dismissed_source_ids: z.array(z.string()),
    created_at: timestamp,
    updated_at: timestamp,
  })
  .refine(
    (row) => (row.verdict === null) === (row.evidence === null) && (row.verdict === null) === (row.checked_at === null),
    {
      message: "A check is stored whole or not at all",
    },
  );

export type ThesisRow = z.infer<typeof thesisRowSchema>;
