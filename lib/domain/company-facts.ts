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
