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
