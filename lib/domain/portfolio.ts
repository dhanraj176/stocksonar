const MICRO = 1_000_000n;
const PLAIN_QUANTITY = /^(\d+)(?:\.(\d{1,6}))?$/;

/**
 * Converts a quantity string ("12.345678") to integer micro-shares. Works on the digits with
 * BigInt, never on a JS number. Throws RangeError for anything but a plain non-negative decimal
 * with at most six decimals.
 */
export function quantityToMicroShares(quantity: string): bigint {
  const match = PLAIN_QUANTITY.exec(quantity);
  if (!match) {
    throw new RangeError(`Not a plain quantity: ${JSON.stringify(quantity)}`);
  }
  const [, whole, fraction = ""] = match;
  return BigInt(whole) * MICRO + BigInt(fraction.padEnd(6, "0"));
}
