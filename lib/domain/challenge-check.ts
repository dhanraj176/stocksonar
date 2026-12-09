import type { FetchedSource, Report, Section } from "./citation-check";

/** A devil's-advocate challenge to one claim. `claim` is 1-based, like CitationError.claim. */
export type Challenge = {
  target: { section: Section; claim: number };
  text: string;
  sourceIds: string[];
};

export type ChallengeError = {
  section: "challenges";
  /** 1-based challenge number. */
  challenge: number;
  reason: "unknown-target" | "no-sources" | "unknown-source";
  /** Set only for "unknown-source": the cited id that was not fetched. */
  sourceId?: string;
};

export type ChallengeValidationResult = { valid: boolean; errors: ChallengeError[] };

/** Every challenge must target a claim the report has and cite only fetched sources. */
export function validateChallenges(
  challenges: Challenge[],
  report: Report,
  fetchedSources: FetchedSource[],
): ChallengeValidationResult {
  const fetchedIds = new Set(fetchedSources.map((source) => source.id));
  const errors = challenges.flatMap((challenge, index) => checkChallenge(challenge, index + 1, report, fetchedIds));
  return { valid: errors.length === 0, errors };
}

function checkChallenge(challenge: Challenge, number: number, report: Report, fetchedIds: Set<string>): ChallengeError[] {
  const errors: ChallengeError[] = [];
  const { section, claim } = challenge.target;
  if (!Number.isInteger(claim) || claim < 1 || claim > report[section].length) {
    errors.push({ section: "challenges", challenge: number, reason: "unknown-target" });
  }
  if (challenge.sourceIds.length === 0) {
    errors.push({ section: "challenges", challenge: number, reason: "no-sources" });
  }
  for (const id of challenge.sourceIds) {
    if (!fetchedIds.has(id)) errors.push({ section: "challenges", challenge: number, reason: "unknown-source", sourceId: id });
  }
  return errors;
}
