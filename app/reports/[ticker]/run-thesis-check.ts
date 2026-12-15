import { unstable_rethrow } from "next/navigation";
import { failureCodeOf, type ReportFailureCode } from "@/lib/agents/report-failure";
import type { ReportSource } from "@/lib/agents/report-prompt";
import type { ReportProvider } from "@/lib/agents/report-provider";
import { checkThesis, type ThesisWriter } from "@/lib/agents/thesis-check";
import type { ClaimResult, ThesisRecord } from "@/lib/db/theses";
import type { Evidence, Verdict } from "@/lib/domain/thesis";
import { parseTicker } from "@/lib/domain/ticker";

export type RunThesisCheckDeps = {
  getThesis: (ticker: string) => Promise<ThesisRecord | null>;
  checkReportProvider: () => { provider: ReportProvider; model: string };
  claimCheck: (ticker: string) => Promise<ClaimResult>;
  fetchSources: (ticker: string) => Promise<ReportSource[]>;
  getThesisWriter: (provider: ReportProvider, model: string) => ThesisWriter;
  /** saveThesisCheckAsServer: the admin client, reached only after every check passed. */
  saveCheck: (
    userId: string,
    ticker: string,
    checkedText: string,
    result: { verdict: Verdict; evidence: Evidence },
  ) => Promise<boolean>;
  log?: (line: string) => void;
};

/** The report's failure codes, plus the thesis check's own. */
export type ThesisErrorCode = ReportFailureCode | "invalid" | "no-thesis" | "rate-limited" | "daily-limit" | "changed";

export type ThesisCheckOutcome =
  { kind: "ok"; thesis: ThesisRecord } | { kind: "error"; code: ThesisErrorCode; retryAt?: string };

/**
 * Runs one thesis check for the signed-in user (`userId` comes from the action's requireUser(),
 * never from the form). In order: the ticker, the saved thesis, the provider, the rate-limit
 * claim, the check (one model call, then every validation), and only then the server-only save,
 * guarded by the text that was checked. A rejected check is logged (reasons only) and never stored.
 * Errors become codes, never messages; Next's own redirects are rethrown.
 */
export async function runThesisCheck(
  userId: string,
  rawTicker: string,
  deps: RunThesisCheckDeps,
): Promise<ThesisCheckOutcome> {
  const ticker = parseTicker(rawTicker);
  if (ticker === null) return { kind: "error", code: "invalid" };
  const log = deps.log ?? ((line: string) => console.warn(line));

  try {
    const thesis = await deps.getThesis(ticker);
    if (thesis === null) return { kind: "error", code: "no-thesis" };

    let provider: ReportProvider;
    let model: string;
    try {
      ({ provider, model } = deps.checkReportProvider());
    } catch (error) {
      return { kind: "error", code: failureCodeOf(error) };
    }

    const claim = await deps.claimCheck(ticker);
    if (!claim.ok) {
      if ("missing" in claim) return { kind: "error", code: "no-thesis" };
      return {
        kind: "error",
        code: claim.limitedBy === "daily" ? "daily-limit" : "rate-limited",
        retryAt: claim.retryAt,
      };
    }
    const retryAt = claim.nextCheckAt;

    let result: Awaited<ReturnType<typeof checkThesis>>;
    try {
      result = await checkThesis(ticker, thesis.thesis, {
        fetchSources: deps.fetchSources,
        writeThesisCheck: deps.getThesisWriter(provider, model),
      });
    } catch (error) {
      unstable_rethrow(error);
      return { kind: "error", code: failureCodeOf(error), retryAt };
    }

    if (result.status === "rejected") {
      log(JSON.stringify({ event: "thesis-rejected", ticker, reasons: result.errors.map((error) => error.reason) }));
      const notFound = result.errors.some((error) => error.reason === "nothing-fetched");
      return { kind: "error", code: notFound ? "not-found" : "rejected", retryAt };
    }

    const stored = await deps.saveCheck(userId, ticker, thesis.thesis, {
      verdict: result.verdict,
      evidence: result.evidence,
    });
    if (!stored) return { kind: "error", code: "changed" };

    const fresh = await deps.getThesis(ticker);
    return fresh === null ? { kind: "error", code: "changed" } : { kind: "ok", thesis: fresh };
  } catch (error) {
    unstable_rethrow(error);
    return { kind: "error", code: "failed" };
  }
}
