import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  allocationWarnings,
  MAX_POSITION_BPS,
  MAX_SECTOR_BPS,
  quantityToMicroShares,
  summarizePortfolio,
  valuePositionCents,
  type AllocationHolding,
  type HoldingInput,
} from "./portfolio";
import { SECTORS } from "./sectors";

const MICRO = 1_000_000n;

const quantity = fc
  .tuple(
    fc.stringMatching(/^[0-9]{1,12}$/),
    fc.option(fc.stringMatching(/^[0-9]{1,6}$/), { nil: null }),
  )
  .map(([whole, fraction]) => (fraction === null ? whole : `${whole}.${fraction}`));

const priceCents = fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER });

function tryValue(q: string, price: number): number | null {
  try {
    return valuePositionCents(q, price);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

describe("valuePositionCents properties", () => {
  it("is quantity x price rounded half-up once, or a RangeError", () => {
    fc.assert(
      fc.property(quantity, priceCents, (q, price) => {
        const value = tryValue(q, price);
        const exact = quantityToMicroShares(q) * BigInt(price); // value x 10^6
        if (value === null) {
          // Only allowed when the true rounded result does not fit a safe integer.
          expect((exact * 2n + MICRO) / (2n * MICRO) > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
          return;
        }
        const twiceDiff = 2n * (BigInt(value) * MICRO - exact);
        expect(twiceDiff > -MICRO && twiceDiff <= MICRO).toBe(true);
      }),
    );
  });

  it("is exactly n x price for a whole-number quantity", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000_000 }), (n, price) => {
        expect(valuePositionCents(String(n), price)).toBe(n * price);
      }),
    );
  });

  it("never decreases when the price goes up", () => {
    fc.assert(
      fc.property(quantity, priceCents, priceCents, (q, a, b) => {
        const [low, high] = a <= b ? [a, b] : [b, a];
        const lowValue = tryValue(q, low);
        const highValue = tryValue(q, high);
        if (highValue === null) return;
        if (lowValue === null) throw new Error("a lower price overflowed but a higher one did not");
        expect(lowValue).toBeLessThanOrEqual(highValue);
      }),
    );
  });
});

const holding = fc.record({
  quantity: fc.stringMatching(/^[0-9]{1,6}(\.[0-9]{1,6})?$/),
  costBasisCents: fc.integer({ min: 0, max: 1_000_000_000 }),
  priceCents: fc.option(fc.integer({ min: 0, max: 100_000_000 }), { nil: null }),
});

const holdings = fc
  .array(holding, { maxLength: 20 })
  .map((list): HoldingInput[] => list.map((h, i) => ({ ...h, ticker: `T${i}` })));

describe("summarizePortfolio properties", () => {
  it("totals equal the sum of the rows", () => {
    fc.assert(
      fc.property(holdings, (input) => {
        const summary = summarizePortfolio(input);
        const priced = summary.positions.filter((p) => p.valueCents !== null);

        expect(summary.unpricedTickers).toEqual(
          input.filter((h) => h.priceCents === null).map((h) => h.ticker),
        );
        if (priced.length === 0) {
          expect(summary.totals).toBeNull();
          return;
        }
        const value = priced.reduce((sum, p) => sum + (p.valueCents ?? 0), 0);
        const cost = priced.reduce((sum, p) => sum + p.costBasisCents, 0);
        expect(summary.totals).not.toBeNull();
        expect(summary.totals?.valueCents).toBe(value);
        expect(summary.totals?.costBasisCents).toBe(cost);
        expect(summary.totals?.gainCents).toBe(value - cost);
      }),
    );
  });
});

const sector = fc.option(fc.constantFrom(...SECTORS), { nil: null });

const allocationHoldings = fc
  .array(
    fc.record({
      valueCents: fc.option(fc.integer({ min: 0, max: 1_000_000 }), { nil: null }),
      sector,
    }),
    { maxLength: 15 },
  )
  .map((list): AllocationHolding[] => list.map((h, i) => ({ ...h, ticker: `T${i}` })));

// Order of equal-sized warnings may depend on input order, so compare as sorted sets.
const canonical = (warnings: ReturnType<typeof allocationWarnings>) =>
  warnings.map((w) => JSON.stringify(w)).sort();

describe("allocationWarnings properties", () => {
  it("has bounded counts, shares at or above the limit, and largest first", () => {
    fc.assert(
      fc.property(allocationHoldings, (input) => {
        const warnings = allocationWarnings(input);
        const positions = warnings.filter((w) => w.kind === "position");
        const sectors = warnings.filter((w) => w.kind === "sector");

        expect(positions.length).toBeLessThanOrEqual(3);
        expect(sectors.length).toBeLessThanOrEqual(2);
        for (const w of positions) expect(w.shareBps).toBeGreaterThanOrEqual(MAX_POSITION_BPS);
        for (const w of sectors) expect(w.shareBps).toBeGreaterThanOrEqual(MAX_SECTOR_BPS);
        // Positions come before sectors, each group sorted largest first.
        expect(warnings).toEqual([...positions, ...sectors]);
        for (const group of [positions, sectors]) {
          for (let i = 1; i < group.length; i++) {
            expect(group[i - 1].shareBps).toBeGreaterThanOrEqual(group[i].shareBps);
          }
        }
      }),
    );
  });

  it("is unchanged by scaling every value and shuffling the input", () => {
    fc.assert(
      fc.property(
        allocationHoldings,
        fc.integer({ min: 1, max: 1_000 }),
        fc.infiniteStream(fc.nat()),
        (input, k, randoms) => {
          const keyed = input.map((h) => ({ h, key: randoms.next().value as number }));
          const transformed = keyed
            .sort((a, b) => a.key - b.key)
            .map(({ h }) => ({ ...h, valueCents: h.valueCents === null ? null : h.valueCents * k }));
          expect(canonical(allocationWarnings(transformed))).toEqual(canonical(allocationWarnings(input)));
        },
      ),
    );
  });

  it("does not flag a position at exactly 25%", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), (v) => {
        const input: AllocationHolding[] = ["A", "B", "C", "D"].map((ticker) => ({
          ticker,
          valueCents: v,
          sector: null,
        }));
        expect(allocationWarnings(input)).toEqual([]);
      }),
    );
  });

  it("does not flag a sector at exactly 40%", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), (v) => {
        // Technology and Energy are each 2v of 5v = 40%, Utilities is 20%; each position is 20%.
        const input: AllocationHolding[] = [
          { ticker: "A", valueCents: v, sector: "Technology" },
          { ticker: "B", valueCents: v, sector: "Technology" },
          { ticker: "C", valueCents: v, sector: "Energy" },
          { ticker: "D", valueCents: v, sector: "Energy" },
          { ticker: "E", valueCents: v, sector: "Utilities" },
        ];
        expect(allocationWarnings(input).filter((w) => w.kind === "sector")).toEqual([]);
      }),
    );
  });

  it("never forms a sector from unpriced, unclassified or Other holdings", () => {
    fc.assert(
      fc.property(allocationHoldings, (input) => {
        const sectors = allocationWarnings(input).flatMap((w) => (w.kind === "sector" ? [w.sector] : []));
        for (const s of sectors) expect(s).not.toBe("Other");

        // Unpriced holdings take no part at all.
        const pricedOnly = input.filter((h) => h.valueCents !== null);
        expect(canonical(allocationWarnings(input))).toEqual(canonical(allocationWarnings(pricedOnly)));

        // With every sector unknown or "Other", there is no sector warning at all.
        const unknownSectors = input.map((h, i) => ({ ...h, sector: i % 2 === 0 ? null : ("Other" as const) }));
        expect(allocationWarnings(unknownSectors).some((w) => w.kind === "sector")).toBe(false);
      }),
    );
  });
});
