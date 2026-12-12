import { getEdgarClient, type EdgarClient, type Filing } from "@/lib/data/edgar";
import { selectFilingFacts } from "@/lib/domain/company-facts";
import { companyFactSources } from "./company-fact-sources";
import { insiderTradeSources } from "./insider-sources";
import type { ReportSource } from "./report-prompt";

const FILING_FORMS = ["10-K", "10-Q", "8-K"];
const FILINGS_LIMIT = 5;
const FORM4_LIMIT = 5;

/**
 * The report's sources for one ticker, from EDGAR only: the newest filings (metadata only), one
 * source per filing with XBRL company facts (computed numbers), and one source per recent Form 4.
 * An unknown ticker gives no sources, so the pipeline rejects it as nothing-fetched. No company
 * facts (404) means no facts sources. Other EDGAR errors propagate, so a report is never built,
 * and cached, without its numbers. A report left with no facts sources logs one warning with the
 * reason (no-company-facts: 404; no-usable-facts: nothing selectable), so it never goes unnoticed.
 */
export function createReportSourceFetcher(deps: {
  edgar: EdgarClient;
  log?: (line: string) => void;
}): (ticker: string) => Promise<ReportSource[]> {
  const log = deps.log ?? ((line: string) => console.warn(line));
  return async (ticker) => {
    const cik = await deps.edgar.lookupCik(ticker);
    if (cik === null) return [];

    const filings = await deps.edgar.getRecentFilings(cik, { forms: FILING_FORMS, limit: FILINGS_LIMIT });
    const trades = await deps.edgar.getInsiderTrades(cik, { limit: FORM4_LIMIT });
    const facts = await deps.edgar.getCompanyFacts(cik);
    const factSources = facts === null ? [] : companyFactSources(cik, selectFilingFacts(facts));
    if (factSources.length === 0) {
      const reason = facts === null ? "no-company-facts" : "no-usable-facts";
      log(JSON.stringify({ event: "company-facts-missing", ticker, cik, reason }));
    }
    return [...filings.map(filingSource), ...factSources, ...insiderTradeSources(trades)];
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
