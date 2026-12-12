import { formatUtcTimestamp } from "@/lib/domain/format";
import { MAX_CHECKS_PER_DAY } from "@/lib/domain/thesis";
import { reportErrorMessage } from "./report-error-message";
import type { ThesisErrorCode } from "./run-thesis-check";

const MINUTE_MS = 60_000;

/**
 * A retry time as the page shows it ("2026-12-12 14:11 UTC"), rounded up to the next whole
 * minute, so the time shown is never earlier than the time the database will allow.
 */
export function retryTimeLabel(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new RangeError(`Not a timestamp: ${JSON.stringify(iso)}`);
  return formatUtcTimestamp(new Date(Math.ceil(ms / MINUTE_MS) * MINUTE_MS).toISOString());
}

/**
 * The text the thesis card shows for a check that didn't give a result. It depends only on the
 * code, the canonical ticker and the retry time, never on an error, so nothing internal or from
 * the model reaches the page.
 */
export function thesisErrorMessage(code: ThesisErrorCode, ticker: string, retryAt?: string): string {
  switch (code) {
    case "invalid":
    case "not-found":
    case "sec-unavailable":
      return reportErrorMessage(code, ticker);
    case "no-thesis":
      return "Save your thesis before checking it.";
    case "rate-limited":
      return retryAt
        ? `You can check this thesis again after ${retryTimeLabel(retryAt)}.`
        : "You can check this thesis again in a few minutes.";
    case "daily-limit":
      return `You've used today's ${MAX_CHECKS_PER_DAY} thesis checks. You can check again ${
        retryAt ? `after ${retryTimeLabel(retryAt)}` : "tomorrow"
      }.`;
    case "changed":
      return "Your thesis changed while it was being checked. Check it again.";
    case "rejected":
      return "This check didn't pass our citation and wording checks, so we're not showing it. Try again later.";
    case "busy":
      return "The AI service is busy. Try again later.";
    case "failed":
      return "We couldn't check your thesis. Try again later.";
  }
}
