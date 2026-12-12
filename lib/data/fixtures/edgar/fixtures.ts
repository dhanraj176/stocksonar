import { readFileSync } from "node:fs";
import { vi } from "vitest";
import { CONCEPT_UNITS, FACT_CONCEPTS, type CompanyFacts } from "@/lib/domain/company-facts";

/** Test-only helpers. Reads saved SEC responses from local disk; never touches the network. */

export const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
export const FUND_TICKERS_URL = "https://www.sec.gov/files/company_tickers_mf.json";
export const AAPL_SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK0000320193.json";
export const SALE_XML_URL = "https://www.sec.gov/Archives/edgar/data/320193/000114036126045775/form4.xml";
export const AWARD_XML_URL = "https://www.sec.gov/Archives/edgar/data/320193/000114036126040127/form4.xml";
export const AAPL_COMPANY_FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json";
export const BRK_B_COMPANY_FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK0001067983.json";

export function readFixture(name: string): string {
  return readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
}

export function readJsonFixture(name: string): unknown {
  return JSON.parse(readFixture(name));
}

/**
 * A saved company facts file in the shape getCompanyFacts returns, read synchronously for test
 * samples that can't await. It only reshapes the file; the EDGAR client's own tests cover its
 * validation and filtering.
 */
export function readCompanyFactsFixture(name: string): CompanyFacts {
  type RawFact = { start?: string; end: string; val: number; accn: string; form: string; filed: string; frame?: string };
  const raw = readJsonFixture(name) as { facts: { "us-gaap": Record<string, { units: Record<string, RawFact[]> }> } };
  const facts: CompanyFacts = {};
  for (const concept of FACT_CONCEPTS) {
    const list = raw.facts["us-gaap"][concept]?.units[CONCEPT_UNITS[concept]];
    if (!list) continue;
    facts[concept] = list.map(({ start, end, val, accn, form, filed, frame }) => ({
      start: start ?? null,
      end,
      val,
      accn,
      form,
      filed,
      frame: frame ?? null,
    }));
  }
  return facts;
}

type Route = string | { status: number; body: string };

/** A fetch that serves only the given URLs and throws on anything else. */
export function fakeFetch(routes: Record<string, Route>) {
  return vi.fn(async (input: string | URL | Request): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    const route = routes[url];
    if (route === undefined) {
      throw new Error(`Unexpected request in test: ${url}`);
    }
    const { status, body } = typeof route === "string" ? { status: 200, body: route } : route;
    return new Response(body, { status });
  });
}

/** Makes the global fetch throw, so a test that forgets to inject one fails loudly. */
export function forbidGlobalFetch() {
  vi.stubGlobal("fetch", () => {
    throw new Error("Tests must not use the global fetch");
  });
}

/** A manual clock for TTL tests. */
export function manualClock(start = Date.UTC(2026, 10, 26)) {
  let time = start;
  return { now: () => time, advance: (ms: number) => (time += ms) };
}
