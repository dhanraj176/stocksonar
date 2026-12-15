import type { Filing, InsiderOwner, InsiderTrade } from "@/lib/data/edgar";
import { readCompanyFactsFixture } from "@/lib/data/fixtures/edgar/fixtures";
import { selectFilingFacts } from "@/lib/domain/company-facts";
import { companyFactSources } from "../company-fact-sources";
import { insiderTradeSources } from "../insider-sources";
import type { ReportSource } from "../report-prompt";

/** Test-only. The prompt budget tests' sample: a realistic large set of sources for one ticker. */

const jane: InsiderOwner = {
  name: "Jane Doe",
  cik: "0001111111",
  isDirector: false,
  isOfficer: true,
  isTenPercentOwner: false,
  officerTitle: "Chief Financial Officer",
};
const raj: InsiderOwner = { ...jane, name: "Rajesh Kumar Patel", cik: "0002222222", officerTitle: "SVP, General Counsel" };

function form4Filing(index: number): Filing {
  const accession = `0001140361-26-04577${index}`;
  return {
    id: `edgar:${accession}`,
    url: `https://www.sec.gov/Archives/edgar/data/320193/00011403612604577${index}/xslF345X06/form4.xml`,
    accessionNumber: accession,
    form: "4",
    filingDate: `2026-10-0${index + 1}`,
    reportDate: "2026-10-01",
    acceptedAt: `2026-10-0${index + 1}T21:00:00.000Z`,
    description: null,
  };
}

/** A busy Form 4: two insiders' sales, an RSU vesting and the shares withheld for its tax. */
function busyForm4Trades(source: Filing): InsiderTrade[] {
  const base = { source, securityTitle: "Common Stock", sharesOwnedAfter: 100_000 };
  return [
    { ...base, owners: [jane], date: "2026-10-01", code: "S", acquiredOrDisposed: "D", shares: 75_256.125, priceCents: 24_887 },
    { ...base, owners: [raj], date: "2026-10-02", code: "S", acquiredOrDisposed: "D", shares: 75_256.125, priceCents: 24_887 },
    { ...base, owners: [jane], date: "2026-10-01", code: "M", acquiredOrDisposed: "A", shares: 12_000, priceCents: null },
    { ...base, owners: [jane], date: "2026-10-01", code: "F", acquiredOrDisposed: "D", shares: 4_512.25, priceCents: 24_887 },
  ];
}

/**
 * What the app sends for one ticker at its largest: 5 filings' metadata, one 10-K excerpt at the
 * 4,000-character cap, AAPL's 5 company facts sources (every metric, from the saved fixture,
 * through companyFactSources) and 5 busy Form 4s whose lines come from insiderTradeSources, so the
 * sample always matches the real line formats.
 */
export function realisticSources(): ReportSource[] {
  const filings = ["10-K", "10-Q", "8-K", "8-K", "8-K"].map((form, index) => ({
    id: `edgar:0000320193-26-00002${index}`,
    url: `https://www.sec.gov/Archives/edgar/data/320193/00003201932600002${index}/aapl-20260926x${index}.htm`,
    title: `${form} filed 2026-11-0${index + 1}`,
    content: [
      `Form ${form}, filed 2026-11-0${index + 1}, accepted 2026-11-0${index + 1}T20:31:07.000Z.`,
      "Period of report: 2026-09-26.",
      `Description: ${form === "8-K" ? "Results of Operations and Financial Condition, Financial Statements and Exhibits" : "Annual or quarterly report"}.`,
    ].join("\n"),
  }));
  const tenKExcerpt = { ...filings[0], id: "edgar:0000320193-26-000099", content: "Net sales rose 6% on services growth. ".repeat(120) };
  const form4s = insiderTradeSources(Array.from({ length: 5 }, (_, index) => busyForm4Trades(form4Filing(index))).flat());
  const facts = companyFactSources("0000320193", selectFilingFacts(readCompanyFactsFixture("companyfacts-aapl.json")));
  return [...filings, tenKExcerpt, ...facts, ...form4s];
}
