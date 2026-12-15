/**
 * Regenerates the company facts fixtures from live SEC data. Run it by hand; tests never call it.
 *
 *   node --env-file=<your local env file> lib/data/fixtures/edgar/fetch-company-facts.mts
 *
 * It needs SEC_USER_AGENT ("AppName contact@email"), sends it as a header only and never prints
 * it. Two requests, 250 ms apart. The responses are trimmed to the concepts the app reads, the
 * units it reads, and the facts filed in the last 3 years, so each file stays small.
 */
import { writeFileSync } from "node:fs";

const COMPANIES = [
  { file: "companyfacts-aapl.json", cik: "0000320193" },
  { file: "companyfacts-brk-b.json", cik: "0001067983" },
];

/** The us-gaap concepts lib/domain/company-facts.ts reads, fallbacks included. */
const CONCEPTS = [
  "Revenues",
  "RevenueFromContractWithCustomerExcludingAssessedTax",
  "SalesRevenueNet",
  "GrossProfit",
  "OperatingIncomeLoss",
  "NetIncomeLoss",
  "EarningsPerShareDiluted",
  "NetCashProvidedByUsedInOperatingActivities",
  "CashAndCashEquivalentsAtCarryingValue",
  "LongTermDebtNoncurrent",
  "LongTermDebt",
];
const UNITS = ["USD", "USD/shares"];
const YEARS_KEPT = 3;

type Fact = { filed: string } & Record<string, unknown>;
type Concept = { label?: unknown; description?: unknown; units?: Record<string, Fact[]> };
type CompanyFacts = { cik: unknown; entityName: unknown; facts?: { "us-gaap"?: Record<string, Concept> } };

const userAgent = process.env.SEC_USER_AGENT?.trim() ?? "";
if (!/\S+@\S+\.\S+/.test(userAgent) || !userAgent.split(/\s+/).some((word) => !word.includes("@"))) {
  // Never echo the value: it holds a contact email.
  console.error('Set SEC_USER_AGENT to "AppName contact@email" (the SEC requires it).');
  process.exit(1);
}

const out = new URL("./", import.meta.url);

for (const [index, company] of COMPANIES.entries()) {
  if (index > 0) await new Promise((resolve) => setTimeout(resolve, 250));
  const url = `https://data.sec.gov/api/xbrl/companyfacts/CIK${company.cik}.json`;
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent },
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    console.error(`${url}: HTTP ${response.status}`);
    process.exit(1);
  }
  const raw = (await response.json()) as CompanyFacts;
  const trimmed = trim(raw);
  const text = `${JSON.stringify(trimmed, null, 1)}\n`;
  writeFileSync(new URL(company.file, out), text);

  const usGaap = trimmed.facts["us-gaap"];
  const counts = Object.entries(usGaap).map(
    ([concept, { units }]) => `${concept} ${Object.values(units).reduce((sum, facts) => sum + facts.length, 0)}`,
  );
  console.log(`${company.file}: ${(text.length / 1024).toFixed(1)} KB, cutoff ${cutoffOf(raw)}`);
  console.log(`  ${counts.join(", ") || "no concepts"}`);
}
console.log(`Fetched ${new Date().toISOString().slice(0, 10)} (UTC).`);

function trim(raw: CompanyFacts) {
  const cutoff = cutoffOf(raw);
  const usGaap: Record<string, { label: unknown; description: unknown; units: Record<string, Fact[]> }> = {};
  for (const concept of CONCEPTS) {
    const source = raw.facts?.["us-gaap"]?.[concept];
    if (!source?.units) continue;
    const units: Record<string, Fact[]> = {};
    for (const unit of UNITS) {
      const facts = (source.units[unit] ?? []).filter((fact) => fact.filed >= cutoff);
      if (facts.length > 0) units[unit] = facts;
    }
    if (Object.keys(units).length > 0) usGaap[concept] = { label: source.label, description: source.description, units };
  }
  return { cik: raw.cik, entityName: raw.entityName, facts: { "us-gaap": usGaap } };
}

/** YEARS_KEPT years before the newest filing date among the kept concepts. */
function cutoffOf(raw: CompanyFacts): string {
  let newest = "0000-00-00";
  for (const concept of CONCEPTS) {
    for (const unit of UNITS) {
      for (const fact of raw.facts?.["us-gaap"]?.[concept]?.units?.[unit] ?? []) {
        if (fact.filed > newest) newest = fact.filed;
      }
    }
  }
  if (newest === "0000-00-00") return newest;
  const date = new Date(`${newest}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() - YEARS_KEPT);
  return date.toISOString().slice(0, 10);
}
