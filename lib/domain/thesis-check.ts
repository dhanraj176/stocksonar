import type { FetchedSource } from "./citation-check";
import type { Stance, Verdict } from "./thesis";

/** One piece of evidence for or against the thesis. */
export type ThesisEvidenceItem = { stance: Stance; text: string; sourceIds: string[] };

/** A thesis check as the model gives it, after the schema check. */
export type ThesisCheck = { verdict: Verdict; evidence: ThesisEvidenceItem[] };

export type ThesisCheckError =
  /** `item` is 1-based. */
  | { reason: "no-sources"; item: number }
  | { reason: "unknown-source"; item: number; sourceId: string }
  | { reason: "verdict-mismatch"; verdict: Verdict };

export type ThesisCheckValidation = { valid: boolean; errors: ThesisCheckError[] };

/**
 * Every item must cite only fetched sources, and the verdict must have evidence to show:
 * weakened needs an "against" item (so every alert names its evidence), supported a "for" item,
 * and mixed any item. insufficient may have none. mixed isn't forced to have both stances, so a
 * borderline answer isn't thrown away after spending quota.
 */
export function validateThesisCheck(check: ThesisCheck, fetchedSources: FetchedSource[]): ThesisCheckValidation {
  const fetchedIds = new Set(fetchedSources.map((source) => source.id));
  const errors: ThesisCheckError[] = check.evidence.flatMap((item, index): ThesisCheckError[] => {
    const number = index + 1;
    if (item.sourceIds.length === 0) return [{ reason: "no-sources", item: number }];
    return item.sourceIds
      .filter((id) => !fetchedIds.has(id))
      .map((sourceId) => ({ reason: "unknown-source", item: number, sourceId }));
  });

  if (!hasEvidenceFor(check)) errors.push({ reason: "verdict-mismatch", verdict: check.verdict });
  return { valid: errors.length === 0, errors };
}

function hasEvidenceFor({ verdict, evidence }: ThesisCheck): boolean {
  switch (verdict) {
    case "weakened":
      return evidence.some((item) => item.stance === "against");
    case "supported":
      return evidence.some((item) => item.stance === "for");
    case "mixed":
      return evidence.length > 0;
    case "insufficient":
      return true;
  }
}
