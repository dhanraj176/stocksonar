import type { FactConcept, FilingFacts, MarginComparison, MetricComparison, MetricKey } from "@/lib/domain/company-facts";
import { formatBps, formatCompactCents } from "@/lib/domain/format";
import type { ReportSource } from "./report-prompt";

const LABELS: Record<MetricKey, string> = {
  revenue: "Revenue",
  grossProfit: "Gross profit",
  operatingIncome: "Operating income",
  netIncome: "Net income",
  dilutedEps: "Diluted EPS",
  operatingCashFlow: "Operating cash flow",
  cash: "Cash and cash equivalents",
  longTermDebt: "Long-term debt",
};

/** The two debt concepts measure different things, so the line says which one it is. */
const CONCEPT_QUALIFIERS: Partial<Record<FactConcept, string>> = {
  LongTermDebtNoncurrent: "noncurrent",
  LongTermDebt: "total",
};

const INSTANT_METRICS = new Set<MetricKey>(["cash", "longTermDebt"]);

/**
 * One report source per filing, so a claim's link opens the filing behind every number in it.
 * The content is lines written here from code-computed numbers, dates, the form and the
 * accession only: nothing free-text from the SEC data reaches the prompt. Provenance is stated
 * once, in the title and the header line.
 */
export function companyFactSources(cik: string, filings: FilingFacts[]): ReportSource[] {
  return filings.map((filing) => ({
    id: `edgar-facts:${filing.accessionNumber}`,
    url: filingIndexUrl(cik, filing.accessionNumber),
    title: `Financial data from the ${filing.form} filed ${filing.filed}`,
    content: [header(filing), ...filing.metrics.map(metricLine), ...marginsLine(filing.margins)].join("\n"),
  }));
}

function header(filing: FilingFacts): string {
  const noun = filing.kind === "annual" ? "fiscal year" : "quarter";
  const current = `${noun[0].toUpperCase()}${noun.slice(1)} ended ${filing.period.end}`;
  const periods = filing.priorPeriod ? `${current} vs ${noun} ended ${filing.priorPeriod.end}.` : `${current}.`;
  return `${filing.form} filed ${filing.filed}, accession ${filing.accessionNumber}. ${periods}`;
}

function metricLine(comparison: MetricComparison): string {
  const qualifier = CONCEPT_QUALIFIERS[comparison.concept];
  const label = qualifier ? `${LABELS[comparison.metric]} (${qualifier})` : LABELS[comparison.metric];
  const instant = INSTANT_METRICS.has(comparison.metric);
  const value = (cents: number, end: string) => (instant ? `${formatCompactCents(cents)} at ${end}` : formatCompactCents(cents));

  let text = value(comparison.current.cents, comparison.current.end);
  if (comparison.prior) text += ` vs ${value(comparison.prior.cents, comparison.prior.end)}`;
  if (comparison.growthBps !== null) text += `, ${formatBps(comparison.growthBps, { signed: true })}`;
  return `${label}: ${text}.`;
}

function marginsLine(margins: MarginComparison[]): string[] {
  if (margins.length === 0) return [];
  const parts = margins.map(({ margin, currentBps, priorBps }) =>
    priorBps === null ? `${margin} ${formatBps(currentBps)}` : `${margin} ${formatBps(currentBps)} vs ${formatBps(priorBps)}`,
  );
  return [`Margins: ${parts.join("; ")}.`];
}

/** The filing's index page. Company facts carry no primary document name. */
function filingIndexUrl(cik: string, accessionNumber: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replaceAll("-", "")}/${accessionNumber}-index.htm`;
}
