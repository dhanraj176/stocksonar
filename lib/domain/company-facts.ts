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
