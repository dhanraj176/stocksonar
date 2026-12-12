const SIGNED_DECIMAL = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Converts an XBRL dollar value (a JSON number) to integer cents through its shortest round-trip
 * string, so no float math touches the cents. Signed: losses and outflows stay negative. Returns
 * null, never throws, for anything it can't convert exactly: more than two decimals, exponents,
 * non-finite numbers, or cents past Number.MAX_SAFE_INTEGER. A null value is left out (fail closed).
 */
export function factCents(value: number): number | null {
  const match = SIGNED_DECIMAL.exec(String(value));
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const magnitude = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (magnitude > MAX_SAFE) return null;
  const cents = Number(magnitude);
  return sign === "-" && cents !== 0 ? -cents : cents;
}

/**
 * The change from `prior` to `current` in basis points, rounded half away from zero, so a fall
 * rounds like a rise of the same size. Both are integer cents. Null when `prior` isn't positive
 * (a change from a loss or from zero has no meaningful percentage) or the result isn't safe.
 */
export function growthBps(current: number, prior: number): number | null {
  if (prior <= 0) return null;
  return ratioBps(BigInt(current) - BigInt(prior), BigInt(prior));
}

/** `part` as a share of `whole` (revenue) in basis points, rounded like growthBps. Null unless `whole` is positive. */
export function marginBps(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return ratioBps(BigInt(part), BigInt(whole));
}

/** numerator * 10000 / denominator for a positive denominator, rounded half away from zero, or null if unsafe. */
function ratioBps(numerator: bigint, denominator: bigint): number | null {
  const negative = numerator < 0n;
  const magnitude = ((negative ? -numerator : numerator) * 20_000n + denominator) / (2n * denominator);
  if (magnitude > MAX_SAFE) return null;
  const bps = Number(magnitude);
  return negative && bps !== 0 ? -bps : bps;
}

export type PeriodKind = "annual" | "quarter" | "instant";

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * What a fact's dates describe. In company facts, fy and fp belong to the filing, not to the
 * fact, so only the dates count: 350-380 days is a 52- or 53-week year, 80-100 days a 13- or
 * 14-week quarter, no start a balance at one date. Anything else (year-to-date periods in a
 * 10-Q, bad dates) is null.
 */
export function classifyPeriod(start: string | null, end: string): PeriodKind | null {
  const endDay = dayNumber(end);
  if (endDay === null) return null;
  if (start === null) return "instant";
  const startDay = dayNumber(start);
  if (startDay === null) return null;
  const days = endDay - startDay;
  if (days >= 350 && days <= 380) return "annual";
  if (days >= 80 && days <= 100) return "quarter";
  return null;
}

/** True if `earlierEnd` is 350 to 380 days before `currentEnd`: the same period a year earlier. */
export function isYearAgo(currentEnd: string, earlierEnd: string): boolean {
  const current = dayNumber(currentEnd);
  const earlier = dayNumber(earlierEnd);
  if (current === null || earlier === null) return false;
  const days = current - earlier;
  return days >= 350 && days <= 380;
}

/** Days since the epoch for a real YYYY-MM-DD calendar date, else null. */
function dayNumber(date: string): number | null {
  if (!ISO_DATE.test(date)) return null;
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) return null;
  return time / DAY_MS;
}

/** The us-gaap concepts the metrics read, fallbacks included. The EDGAR client keeps only these. */
export const FACT_CONCEPTS = [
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
] as const;

export type FactConcept = (typeof FACT_CONCEPTS)[number];

/** The one unit read for each concept. Other units (other currencies, share counts) are ignored. */
export const CONCEPT_UNITS: Record<FactConcept, "USD" | "USD/shares"> = {
  Revenues: "USD",
  RevenueFromContractWithCustomerExcludingAssessedTax: "USD",
  SalesRevenueNet: "USD",
  GrossProfit: "USD",
  OperatingIncomeLoss: "USD",
  NetIncomeLoss: "USD",
  EarningsPerShareDiluted: "USD/shares",
  NetCashProvidedByUsedInOperatingActivities: "USD",
  CashAndCashEquivalentsAtCarryingValue: "USD",
  LongTermDebtNoncurrent: "USD",
  LongTermDebt: "USD",
};

/** One reported value, as the EDGAR client returns it. `val` is dollars, or dollars per share for EPS. */
export type Fact = {
  start: string | null;
  end: string;
  val: number;
  accn: string;
  form: string;
  filed: string;
  frame: string | null;
};

export type CompanyFacts = Partial<Record<FactConcept, Fact[]>>;

export type MetricKey =
  | "revenue"
  | "grossProfit"
  | "operatingIncome"
  | "netIncome"
  | "dilutedEps"
  | "operatingCashFlow"
  | "cash"
  | "longTermDebt";

/** A value at its period end, in cents (cents per share for EPS). */
export type MetricValue = { end: string; cents: number };

export type MetricComparison = {
  metric: MetricKey;
  concept: FactConcept;
  current: MetricValue;
  prior: MetricValue | null;
  growthBps: number | null;
};

export type MarginKey = "gross" | "operating" | "net";

export type MarginComparison = { margin: MarginKey; currentBps: number; priorBps: number | null };

export type Period = { start: string; end: string };

/** One filing's numbers: its own period and the comparative it reports, all from that filing. */
export type FilingFacts = {
  accessionNumber: string;
  form: "10-K" | "10-Q";
  filed: string;
  kind: "annual" | "quarter";
  period: Period;
  priorPeriod: Period | null;
  metrics: MetricComparison[];
  margins: MarginComparison[];
};

type MetricDefinition = { metric: MetricKey; concepts: readonly FactConcept[]; instant: boolean };

/** In display order. Each metric takes the first concept, in order, that the filing reports. */
const METRICS: readonly MetricDefinition[] = [
  {
    metric: "revenue",
    concepts: ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"],
    instant: false,
  },
  { metric: "grossProfit", concepts: ["GrossProfit"], instant: false },
  { metric: "operatingIncome", concepts: ["OperatingIncomeLoss"], instant: false },
  { metric: "netIncome", concepts: ["NetIncomeLoss"], instant: false },
  { metric: "dilutedEps", concepts: ["EarningsPerShareDiluted"], instant: false },
  { metric: "operatingCashFlow", concepts: ["NetCashProvidedByUsedInOperatingActivities"], instant: false },
  { metric: "cash", concepts: ["CashAndCashEquivalentsAtCarryingValue"], instant: true },
  { metric: "longTermDebt", concepts: ["LongTermDebtNoncurrent", "LongTermDebt"], instant: true },
];

const MARGINS: readonly { margin: MarginKey; metric: MetricKey }[] = [
  { margin: "gross", metric: "grossProfit" },
  { margin: "operating", metric: "operatingIncome" },
  { margin: "net", metric: "netIncome" },
];

const FORM_OF = { annual: "10-K", quarter: "10-Q" } as const;
const QUARTERS_KEPT = 4;

/** A fact with its value already in cents. Facts whose value can't be converted exactly are dropped. */
type CentsFact = Fact & { cents: number };

/**
 * The filings whose numbers become report sources: the latest 10-K (two fiscal years), then the
 * latest 4 10-Qs, newest first (each quarter against the same quarter a year earlier). Fiscal Q4
 * has no 10-Q and is not derived, so the quarters can skip one. Every
 * number in a FilingFacts comes from that one filing. Missing concepts give fewer metrics, and a
 * company with no usable facts gives an empty list; nothing here throws on data.
 */
export function selectFilingFacts(facts: CompanyFacts): FilingFacts[] {
  return [...latestFilings(facts, "annual", 1), ...latestFilings(facts, "quarter", QUARTERS_KEPT)];
}

function latestFilings(facts: CompanyFacts, kind: FilingFacts["kind"], count: number): FilingFacts[] {
  const form = FORM_OF[kind];
  const filed = new Map<string, string>();
  for (const fact of Object.values(facts).flat()) {
    if (fact.form !== form) continue;
    const seen = filed.get(fact.accn);
    if (seen === undefined || fact.filed > seen) filed.set(fact.accn, fact.filed);
  }
  const newestFirst = [...filed].sort(([accnA, a], [accnB, b]) => (a === b ? accnB.localeCompare(accnA) : b.localeCompare(a)));

  const result: FilingFacts[] = [];
  for (const [accn] of newestFirst) {
    if (result.length >= count) break;
    const summary = summarizeFiling(facts, accn, kind);
    if (summary !== null) result.push(summary);
  }
  return result;
}

function summarizeFiling(facts: CompanyFacts, accn: string, kind: FilingFacts["kind"]): FilingFacts | null {
  const form = FORM_OF[kind];
  const own = new Map<FactConcept, CentsFact[]>();
  for (const concept of FACT_CONCEPTS) {
    const kept: CentsFact[] = [];
    for (const fact of facts[concept] ?? []) {
      if (fact.accn !== accn || fact.form !== form) continue;
      const cents = factCents(fact.val);
      if (cents !== null) kept.push({ ...fact, cents });
    }
    own.set(concept, kept);
  }

  const periods = [...own.values()].flat().filter((fact) => classifyPeriod(fact.start, fact.end) === kind);
  const latest = periods.reduce<CentsFact | null>((best, fact) => (best === null || fact.end > best.end ? fact : best), null);
  if (latest === null || latest.start === null) return null;
  const period: Period = { start: latest.start, end: latest.end };
  const yearAgo = periods
    .filter((fact) => isYearAgo(period.end, fact.end))
    .reduce<CentsFact | null>((best, fact) => (best === null || fact.end > best.end ? fact : best), null);
  const priorPeriod: Period | null = yearAgo?.start ? { start: yearAgo.start, end: yearAgo.end } : null;

  const metrics: MetricComparison[] = [];
  for (const definition of METRICS) {
    const comparison = compareMetric(definition, own, period, priorPeriod);
    if (comparison !== null) metrics.push(comparison);
  }
  if (metrics.length === 0) return null;

  const filedDates = [...own.values()].flat().map((fact) => fact.filed);
  return {
    accessionNumber: accn,
    form,
    filed: filedDates.reduce((max, date) => (date > max ? date : max)),
    kind,
    period,
    priorPeriod,
    metrics,
    margins: computeMargins(metrics),
  };
}

function compareMetric(
  definition: MetricDefinition,
  own: Map<FactConcept, CentsFact[]>,
  period: Period,
  priorPeriod: Period | null,
): MetricComparison | null {
  for (const concept of definition.concepts) {
    const facts = own.get(concept) ?? [];
    let current: CentsFact | null;
    let prior: CentsFact | null;
    if (definition.instant) {
      const instants = facts.filter((fact) => classifyPeriod(fact.start, fact.end) === "instant");
      current = pick(instants.filter((fact) => fact.end === period.end));
      const earlierEnd = instants
        .map((fact) => fact.end)
        .filter((end) => end < period.end)
        .reduce<string | null>((max, end) => (max === null || end > max ? end : max), null);
      prior = earlierEnd === null ? null : pick(instants.filter((fact) => fact.end === earlierEnd));
    } else {
      current = pick(facts.filter((fact) => fact.start === period.start && fact.end === period.end));
      prior = priorPeriod
        ? pick(facts.filter((fact) => fact.start === priorPeriod.start && fact.end === priorPeriod.end))
        : null;
    }
    if (current === null) continue;
    return {
      metric: definition.metric,
      concept,
      current: { end: current.end, cents: current.cents },
      prior: prior === null ? null : { end: prior.end, cents: prior.cents },
      growthBps: prior === null ? null : growthBps(current.cents, prior.cents),
    };
  }
  return null;
}

/** One fact for a concept and period: the one with a frame, else the latest filed. */
function pick(candidates: CentsFact[]): CentsFact | null {
  return candidates.reduce<CentsFact | null>((best, fact) => {
    if (best === null) return fact;
    if ((fact.frame !== null) !== (best.frame !== null)) return fact.frame !== null ? fact : best;
    return fact.filed > best.filed ? fact : best;
  }, null);
}

function computeMargins(metrics: MetricComparison[]): MarginComparison[] {
  const revenue = metrics.find((comparison) => comparison.metric === "revenue");
  if (revenue === undefined) return [];
  const margins: MarginComparison[] = [];
  for (const { margin, metric } of MARGINS) {
    const part = metrics.find((comparison) => comparison.metric === metric);
    if (part === undefined) continue;
    const currentBps = marginBps(part.current.cents, revenue.current.cents);
    if (currentBps === null) continue;
    const priorBps = part.prior && revenue.prior ? marginBps(part.prior.cents, revenue.prior.cents) : null;
    margins.push({ margin, currentBps, priorBps });
  }
  return margins;
}
