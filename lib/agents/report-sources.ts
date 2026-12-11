import { getEdgarClient, type EdgarClient, type Filing } from "@/lib/data/edgar";
import { insiderTradeSources } from "./insider-sources";
import type { ReportSource } from "./report-prompt";

const FILING_FORMS = ["10-K", "10-Q", "8-K"];
const FILINGS_LIMIT = 5;
const FORM4_LIMIT = 5;

/**
 * The report's sources for one ticker, from EDGAR only: the newest filings (metadata only) and
 * one source per recent Form 4. An unknown ticker gives no sources, so the pipeline rejects it
 * as nothing-fetched. EDGAR errors propagate.
 */
export function createReportSourceFetcher(deps: { edgar: EdgarClient }): (ticker: string) => Promise<ReportSource[]> {
  return async (ticker) => {
    const cik = await deps.edgar.lookupCik(ticker);
    if (cik === null) return [];

    const filings = await deps.edgar.getRecentFilings(cik, { forms: FILING_FORMS, limit: FILINGS_LIMIT });
    const trades = await deps.edgar.getInsiderTrades(cik, { limit: FORM4_LIMIT });
    return [...filings.map(filingSource), ...insiderTradeSources(trades)];
  };
}

/** The app's fetcher, on the shared EDGAR client (built from SEC_USER_AGENT on first use). */
export function getReportSources(): (ticker: string) => Promise<ReportSource[]> {
  return async (ticker) => createReportSourceFetcher({ edgar: getEdgarClient() })(ticker);
}

/** Metadata only. Text stays raw: the prompts escape it. */
function filingSource(filing: Filing): ReportSource {
  return {
    id: filing.id,
    url: filing.url,
    title: `${filing.form} filed ${filing.filingDate}`,
    content: [
      `Form ${filing.form}, filed ${filing.filingDate}, accepted ${filing.acceptedAt}.`,
      filing.reportDate ? `Period of report: ${filing.reportDate}.` : null,
      filing.description ? `Description: ${filing.description}.` : null,
    ]
      .filter((line) => line !== null)
      .join("\n"),
  };
}
