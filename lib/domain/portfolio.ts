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

/**
 * Value of a position in integer cents: quantity x price per share, rounded half-up ONCE at the
 * end. Exact BigInt math throughout. Throws RangeError for a bad quantity, a price that is not a
 * non-negative safe integer, or a result beyond Number.MAX_SAFE_INTEGER.
 */
export function valuePositionCents(quantity: string, priceCents: number): number {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new RangeError(`Price must be a non-negative integer number of cents: ${priceCents}`);
  }
  const exact = quantityToMicroShares(quantity) * BigInt(priceCents);
  const rounded = (exact * 2n + MICRO) / (2n * MICRO);
  return safeNumber(rounded);
}

function safeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Amount too large");
  }
  return Number(value);
}

export type GainLoss = {
  gainCents: number;
  /** Gain as basis points of the cost basis, or null when the cost basis is zero. */
  percentBps: number | null;
};

function assertCents(name: string, cents: number): void {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError(`${name} must be a non-negative integer number of cents: ${cents}`);
  }
}

/**
 * Gain or loss versus cost basis, in cents and in basis points (rounded half away from zero, so a
 * loss rounds the same way as a gain of equal size). Both inputs are integer cents.
 */
export function gainLoss(valueCents: number, costBasisCents: number): GainLoss {
  assertCents("Value", valueCents);
  assertCents("Cost basis", costBasisCents);
  const gainCents = valueCents - costBasisCents;
  if (costBasisCents === 0) return { gainCents, percentBps: null };

  const gain = BigInt(gainCents);
  const cost = BigInt(costBasisCents);
  const magnitude = ((gain < 0n ? -gain : gain) * 20_000n + cost) / (2n * cost);
  return { gainCents, percentBps: Number(gain < 0n ? -magnitude : magnitude) || 0 };
}
