import type { Report } from "@/lib/domain/citation-check";
import type { Challenge } from "@/lib/domain/challenge-check";
import { failureCodeOf, rejectionCode, ReportFailure } from "./report-failure";
import { generateReviewedReport, type CitedSource } from "./report-pipeline";
import type { ReportSource } from "./report-prompt";
import type { AgentWriters, ReportProvider } from "./report-provider";

/** A report that passed every check, with what the page needs to show it. Plain data, so it can be cached. */
export type AcceptedReport = {
  ticker: string;
  report: Report;
  challenges: Challenge[];
  sources: CitedSource[];
};

export type AcceptedReportDeps = {
  fetchSources: (ticker: string) => Promise<ReportSource[]>;
  getWriters: (provider: ReportProvider, model: string) => AgentWriters;
  log?: (line: string) => void;
};

/**
 * Builds a reviewed report for one ticker with exactly the given provider and model. Returns it
 * only when it passed every check; otherwise throws a ReportFailure, so a cache around this
 * stores only accepted reports. Rejection reasons go to the server log, never to the page.
 */
export function createAcceptedReport(
  deps: AcceptedReportDeps,
): (ticker: string, provider: ReportProvider, model: string) => Promise<AcceptedReport> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  return async (ticker, provider, model) => {
    let result: Awaited<ReturnType<typeof generateReviewedReport>>;
    try {
      const writers = deps.getWriters(provider, model);
      result = await generateReviewedReport(ticker, { fetchSources: deps.fetchSources, ...writers });
    } catch (error) {
      throw new ReportFailure(failureCodeOf(error), { cause: error });
    }

    if (result.status === "rejected") {
      log(JSON.stringify({ event: "report-rejected", ticker, reasons: result.errors.map((error) => error.reason) }));
      throw new ReportFailure(rejectionCode(result.errors));
    }

    return { ticker, report: result.report, challenges: result.challenges, sources: result.sources };
  };
}
