import { unstable_rethrow } from "next/navigation";
import type { AcceptedReport } from "@/lib/agents/accepted-report";
import { readFailureCode, type ReportFailureCode } from "@/lib/agents/report-failure";
import type { ReportProvider } from "@/lib/agents/report-provider";
import { parseTicker } from "@/lib/domain/ticker";

export type LoadReportDeps = {
  checkReportProvider: () => { provider: ReportProvider; model: string };
  getAcceptedReport: (ticker: string, provider: ReportProvider, model: string) => Promise<AcceptedReport>;
};

export type LoadedReport =
  | { kind: "invalid" }
  | { kind: "redirect"; ticker: string }
  | { kind: "ok"; data: AcceptedReport }
  | { kind: "error"; code: ReportFailureCode; ticker: string };

/**
 * What the report page shows for the ticker in its URL. The ticker is checked first: an invalid
 * or non-canonical one returns before the provider check, EDGAR or any model call. Errors become
 * a failure code read from the digest; Next's own redirects are rethrown.
 */
export async function loadReport(rawTicker: string, deps: LoadReportDeps): Promise<LoadedReport> {
  const ticker = parseTicker(rawTicker);
  if (ticker === null) return { kind: "invalid" };
  if (ticker !== rawTicker) return { kind: "redirect", ticker };

  try {
    const { provider, model } = deps.checkReportProvider();
    return { kind: "ok", data: await deps.getAcceptedReport(ticker, provider, model) };
  } catch (error) {
    unstable_rethrow(error);
    return { kind: "error", code: readFailureCode(error), ticker };
  }
}
