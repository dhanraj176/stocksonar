import { formatBps } from "./format";
import type { Sector } from "./sectors";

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
  // A percentage too large for a safe integer is "n/a", never an error: it must not sink the page.
  if (magnitude > BigInt(Number.MAX_SAFE_INTEGER)) return { gainCents, percentBps: null };
  return { gainCents, percentBps: safeNumber(magnitude) * (gain < 0n ? -1 : 1) || 0 };
}

export type HoldingInput = {
  ticker: string;
  /** Decimal string, up to six decimals. */
  quantity: string;
  costBasisCents: number;
  /** Price per share in cents, or null when no quote is available. */
  priceCents: number | null;
};

export type PositionSummary = HoldingInput & {
  valueCents: number | null;
  gainCents: number | null;
  percentBps: number | null;
};

export type PortfolioTotals = {
  valueCents: number;
  /** Cost basis of the priced positions only. */
  costBasisCents: number;
} & GainLoss;

export type PortfolioSummary = {
  positions: PositionSummary[];
  /** Null when no position has a price. */
  totals: PortfolioTotals | null;
  unpricedTickers: string[];
};

/**
 * Values every priced position and totals them. The total is the sum of the rounded position
 * values, so rows always add up. Unpriced positions are left out of every total and listed in
 * `unpricedTickers`.
 */
export function summarizePortfolio(holdings: HoldingInput[]): PortfolioSummary {
  const unpricedTickers: string[] = [];
  let valueCents = 0;
  let costBasisCents = 0;
  let pricedCount = 0;

  const positions = holdings.map((holding): PositionSummary => {
    if (holding.priceCents === null) {
      unpricedTickers.push(holding.ticker);
      return { ...holding, valueCents: null, gainCents: null, percentBps: null };
    }
    const value = valuePositionCents(holding.quantity, holding.priceCents);
    const { gainCents, percentBps } = gainLoss(value, holding.costBasisCents);
    valueCents = addSafe(valueCents, value);
    costBasisCents = addSafe(costBasisCents, holding.costBasisCents);
    pricedCount += 1;
    return { ...holding, valueCents: value, gainCents, percentBps };
  });

  const totals =
    pricedCount === 0
      ? null
      : { valueCents, costBasisCents, ...gainLoss(valueCents, costBasisCents) };
  return { positions, totals, unpricedTickers };
}

function addSafe(a: number, b: number): number {
  return safeNumber(BigInt(a) + BigInt(b));
}

/** A single position above this share of the priced total is flagged (strictly greater). */
export const MAX_POSITION_BPS = 2_500;
/** One sector above this share of the priced total is flagged (strictly greater). */
export const MAX_SECTOR_BPS = 4_000;

export type AllocationHolding = {
  ticker: string;
  /** Null for an unpriced position, which takes no part in allocation. */
  valueCents: number | null;
  /** Null when the sector is unknown. */
  sector: Sector | null;
};

export type AllocationWarning =
  | { kind: "position"; ticker: string; shareBps: number; message: string }
  | { kind: "sector"; sector: Sector; shareBps: number; message: string };

function shareBps(part: number, total: number): number {
  return Number((BigInt(part) * 20_000n + BigInt(total)) / (2n * BigInt(total)));
}

// True when part/total is strictly above limitBps/10000. Exact integer math on the cents, so a
// share that merely ROUNDS to the limit is not mistaken for one above it.
function exceeds(part: number, total: number, limitBps: number): boolean {
  return BigInt(part) * 10_000n > BigInt(limitBps) * BigInt(total);
}

/**
 * Concentration warnings over the priced positions: any position above MAX_POSITION_BPS of the
 * priced total, then any sector above MAX_SECTOR_BPS. Largest first within each kind. Unpriced
 * positions are ignored. Unclassified (null) and "Other" positions never form a sector, because
 * grouping unknowns would produce a false warning.
 */
export function allocationWarnings(holdings: AllocationHolding[]): AllocationWarning[] {
  const priced = holdings.flatMap((h) => (h.valueCents === null ? [] : [{ ...h, valueCents: h.valueCents }]));
  const total = priced.reduce((sum, h) => addSafe(sum, h.valueCents), 0);
  if (total === 0) return [];

  const positionWarnings = priced
    .filter((h) => exceeds(h.valueCents, total, MAX_POSITION_BPS))
    .sort((a, b) => b.valueCents - a.valueCents)
    .map((h): AllocationWarning => {
      const bps = shareBps(h.valueCents, total);
      return {
        kind: "position",
        ticker: h.ticker,
        shareBps: bps,
        message: `${h.ticker} is ${formatBps(bps)} of your priced holdings, above the ${formatBps(MAX_POSITION_BPS)} single-position level.`,
      };
    });

  const sectorValues = new Map<Sector, number>();
  for (const h of priced) {
    if (h.sector === null || h.sector === "Other") continue;
    sectorValues.set(h.sector, addSafe(sectorValues.get(h.sector) ?? 0, h.valueCents));
  }
  const sectorWarnings = [...sectorValues]
    .filter(([, value]) => exceeds(value, total, MAX_SECTOR_BPS))
    .sort((a, b) => b[1] - a[1])
    .map(([sector, value]): AllocationWarning => {
      const bps = shareBps(value, total);
      return {
        kind: "sector",
        sector,
        shareBps: bps,
        message: `${sector} is ${formatBps(bps)} of your priced holdings, above the ${formatBps(MAX_SECTOR_BPS)} single-sector level.`,
      };
    });

  return [...positionWarnings, ...sectorWarnings];
}
