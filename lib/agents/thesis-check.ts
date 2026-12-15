import { z } from "zod";
import { findAdvice } from "@/lib/domain/advice-check";
import {
  MAX_EVIDENCE_ITEMS,
  STANCES,
  thesisTextSchema,
  VERDICTS,
  type Evidence,
  type Verdict,
} from "@/lib/domain/thesis";
import { validateThesisCheck, type ThesisCheck, type ThesisCheckError } from "@/lib/domain/thesis-check";
import { parseTicker } from "@/lib/domain/ticker";
import type { CitedSource } from "./report-pipeline";
import type { ReportSource } from "./report-prompt";
import { MAX_WORDS_PER_EVIDENCE } from "./thesis-prompt";

/** Returns the model's raw answer for a thesis check. It is untrusted until parsed. */
export type ThesisWriter = (ticker: string, thesis: string, sources: ReportSource[]) => Promise<unknown>;

export type ThesisCheckDeps = {
  fetchSources: (ticker: string) => Promise<ReportSource[]>;
  writeThesisCheck: ThesisWriter;
};

/** Evidence text that gives buy/sell/hold advice. `item` is 1-based. */
export type ThesisAdviceError = { reason: "advice"; item: number; phrase: string };

export type ThesisRejection =
  | { reason: "invalid-input" }
  | { reason: "nothing-fetched" }
  | { reason: "malformed-check"; issues: string[] }
  | ThesisCheckError
  | ThesisAdviceError;

export type ThesisCheckResult =
  { status: "ok"; verdict: Verdict; evidence: Evidence } | { status: "rejected"; errors: ThesisRejection[] };

/** Words are runs of non-whitespace. */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Checks shape, the 4-item cap and the word limit. Citations and the verdict rule pass here on
 * purpose, so validateThesisCheck can report them with their item number. Exported so the thesis
 * writers ask for exactly this shape; the Gemini writer strips maxItems from the JSON schema it
 * sends, so this is where the cap is enforced. Unknown fields (a "recommendation") are dropped.
 */
export const thesisCheckSchema = z.object({
  verdict: z.enum(VERDICTS),
  evidence: z
    .array(
      z.object({
        stance: z.enum(STANCES),
        text: z
          .string()
          .min(1)
          .refine((text) => wordCount(text) < MAX_WORDS_PER_EVIDENCE, {
            message: `Must be under ${MAX_WORDS_PER_EVIDENCE} words.`,
          }),
        sourceIds: z.array(z.string()),
      }),
    )
    .max(MAX_EVIDENCE_ITEMS),
}) satisfies z.ZodType<ThesisCheck>;

/**
 * Checks one thesis against freshly fetched EDGAR sources with one model call, then validates the
 * answer: the schema, then citations and the verdict rule, then advice. Any failure rejects it, so
 * nothing unvalidated is ever stored or shown. An invalid ticker or thesis is rejected before any
 * fetch or model call. Writer and EDGAR errors propagate.
 */
export async function checkThesis(
  rawTicker: string,
  rawThesis: string,
  deps: ThesisCheckDeps,
): Promise<ThesisCheckResult> {
  const ticker = parseTicker(rawTicker);
  const thesis = thesisTextSchema.safeParse(rawThesis);
  if (ticker === null || !thesis.success) {
    return { status: "rejected", errors: [{ reason: "invalid-input" }] };
  }

  const sources = await deps.fetchSources(ticker);
  if (sources.length === 0) {
    return { status: "rejected", errors: [{ reason: "nothing-fetched" }] };
  }

  const raw = await deps.writeThesisCheck(ticker, thesis.data, sources);
  const parsed = thesisCheckSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.map(String).join(".")}: ${issue.message}`);
    return { status: "rejected", errors: [{ reason: "malformed-check", issues }] };
  }

  const check = validateThesisCheck(parsed.data, sources);
  if (!check.valid) {
    return { status: "rejected", errors: check.errors };
  }

  const advice = parsed.data.evidence.flatMap((item, index): ThesisAdviceError[] => {
    const phrase = findAdvice(item.text, ticker);
    return phrase === null ? [] : [{ reason: "advice", item: index + 1, phrase }];
  });
  if (advice.length > 0) {
    return { status: "rejected", errors: advice };
  }

  const cited = new Set(parsed.data.evidence.flatMap((item) => item.sourceIds));
  const citedSources = sources
    .filter((source) => cited.has(source.id))
    .map(({ id, url, title }): CitedSource => (title === undefined ? { id, url } : { id, url, title }));
  return {
    status: "ok",
    verdict: parsed.data.verdict,
    evidence: { items: parsed.data.evidence, sources: citedSources },
  };
}
