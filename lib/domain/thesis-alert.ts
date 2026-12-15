import type { Evidence, Verdict } from "./thesis";
import { parseTicker } from "./ticker";

/** What deciding an alert needs from a stored thesis. */
export type ThesisAlertInput = { verdict: Verdict | null; evidence: Evidence | null; dismissedSourceIds: string[] };

/** The ids cited by the "against" items, once each, in order. */
export function againstSourceIds(evidence: Evidence | null): string[] {
  if (evidence === null) return [];
  const ids = evidence.items.filter((item) => item.stance === "against").flatMap((item) => item.sourceIds);
  return [...new Set(ids)];
}

/**
 * An alert is active when the stored verdict is weakened and at least one against-source hasn't
 * been dismissed. So a later check weakened only by dismissed sources stays quiet, and one new
 * against-source brings the alert back.
 */
export function hasActiveAlert({ verdict, evidence, dismissedSourceIds }: ThesisAlertInput): boolean {
  if (verdict !== "weakened") return false;
  const dismissed = new Set(dismissedSourceIds);
  return againstSourceIds(evidence).some((id) => !dismissed.has(id));
}

/** The dismissed ids after dismissing this check's alert: the old ones plus every against-source. */
export function dismissedAfter(dismissedSourceIds: string[], evidence: Evidence | null): string[] {
  return [...new Set([...dismissedSourceIds, ...againstSourceIds(evidence)])];
}

/**
 * The canonical tickers of held stocks whose thesis has an active alert, in position order, once
 * each. Positions store tickers as imported (BRK.B), theses canonically (BRK-B), so they meet
 * through parseTicker. A position ticker parseTicker rejects has no thesis to match.
 */
export function weakenedHoldings(
  positionTickers: string[],
  theses: (ThesisAlertInput & { ticker: string })[],
): string[] {
  const alerting = new Set(theses.filter(hasActiveAlert).map((thesis) => thesis.ticker));
  const held = positionTickers.map(parseTicker).filter((ticker) => ticker !== null);
  return [...new Set(held)].filter((ticker) => alerting.has(ticker));
}
