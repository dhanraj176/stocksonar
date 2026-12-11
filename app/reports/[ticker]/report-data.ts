import "server-only";
import { cacheLife } from "next/cache";
import { createAcceptedReport, type AcceptedReport } from "@/lib/agents/accepted-report";
import { getAgentWriters, type ReportProvider } from "@/lib/agents/report-provider";
import { getReportSources } from "@/lib/agents/report-sources";

/**
 * An accepted report for one ticker, cached per (ticker, provider, model) and nothing else: it
 * reads no cookies, headers or session, so one entry serves every user. On Vercel,
 * "use cache: remote" is backed by the Runtime Cache, shared across instances and scoped to a
 * build (a new deployment starts empty); locally it falls back to the in-memory store. Failures
 * are thrown as ReportFailure, so only accepted reports are cached.
 */
export async function getAcceptedReport(ticker: string, provider: ReportProvider, model: string): Promise<AcceptedReport> {
  "use cache: remote";
  cacheLife("hours");

  return createAcceptedReport({ fetchSources: getReportSources(), getWriters: getAgentWriters })(ticker, provider, model);
}
