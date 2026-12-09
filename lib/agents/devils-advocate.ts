import { z } from "zod";
import { findAdvice } from "@/lib/domain/advice-check";
import { validateChallenges, type Challenge, type ChallengeError } from "@/lib/domain/challenge-check";
import type { Report } from "@/lib/domain/citation-check";
import { MAX_CHALLENGES, MAX_WORDS_PER_CHALLENGE, MIN_CHALLENGES } from "./challenge-prompt";
import { MAX_CLAIMS_PER_SIDE, type ReportSource } from "./report-prompt";

/** Returns the devil's-advocate agent's raw output. It is untrusted until parsed. */
export type ChallengeWriter = (ticker: string, report: Report, sources: ReportSource[]) => Promise<unknown>;

/** A challenge that gives buy/sell/hold advice. `challenge` is 1-based. */
export type ChallengeAdviceError = { reason: "advice"; section: "challenges"; challenge: number; phrase: string };

export type ReviewError = { reason: "malformed-challenges"; issues: string[] } | ChallengeError | ChallengeAdviceError;

export type ReviewResult = { status: "ok"; challenges: Challenge[] } | { status: "rejected"; errors: ReviewError[] };

/** Words are runs of non-whitespace. */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const challengeSchema = z.object({
  // Bounded by the claim cap, so the JSON schema gives the model 1-5 instead of the safe-integer range.
  // validateChallenges still checks the claim exists in its section.
  target: z.object({ section: z.enum(["bull", "bear"]), claim: z.number().int().min(1).max(MAX_CLAIMS_PER_SIDE) }),
  text: z
    .string()
    .min(1)
    .refine((text) => wordCount(text) < MAX_WORDS_PER_CHALLENGE, { message: `Must be under ${MAX_WORDS_PER_CHALLENGE} words.` }),
  sourceIds: z.array(z.string()),
});

/**
 * Checks shape, the 1-5 count and the word limit. Targets and citations pass here on purpose, so
 * validateChallenges can report them with their challenge number. Exported so the challenge
 * writers ask the model for exactly this shape. The JSON schema can't express the word limit,
 * so the prompt states it too.
 */
export const challengesSchema = z.object({
  challenges: z.array(challengeSchema).min(MIN_CHALLENGES).max(MAX_CHALLENGES),
}) satisfies z.ZodType<{ challenges: Challenge[] }>;

/**
 * Asks the devil's-advocate agent to challenge an accepted report, then checks its answer:
 * the schema, then targets and citations, then advice. Any failure rejects the review.
 */
export async function reviewReport(
  ticker: string,
  report: Report,
  sources: ReportSource[],
  writeChallenges: ChallengeWriter,
): Promise<ReviewResult> {
  const raw = await writeChallenges(ticker, report, sources);
  const parsed = challengesSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.map(String).join(".")}: ${issue.message}`);
    return { status: "rejected", errors: [{ reason: "malformed-challenges", issues }] };
  }

  const { challenges } = parsed.data;
  const check = validateChallenges(challenges, report, sources);
  if (!check.valid) {
    return { status: "rejected", errors: check.errors };
  }

  const advice = challenges.flatMap((challenge, index): ChallengeAdviceError[] => {
    const phrase = findAdvice(challenge.text, ticker);
    return phrase === null ? [] : [{ reason: "advice", section: "challenges", challenge: index + 1, phrase }];
  });
  if (advice.length > 0) {
    return { status: "rejected", errors: advice };
  }

  return { status: "ok", challenges };
}
