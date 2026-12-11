import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseHoldingsCsv } from "./holdings-csv";

const validQuantity = fc
  .tuple(
    fc.stringMatching(/^[0-9]{1,12}$/),
    fc.option(fc.stringMatching(/^[0-9]{1,6}$/), { nil: null }),
  )
  .map(([whole, fraction]) => (fraction === null ? whole : `${whole}.${fraction}`))
  .filter((q) => /[1-9]/.test(q));

const csv = (shares: string) => `ticker,shares,cost basis\nAAPL,${shares},100.00\n`;

describe("parseHoldingsCsv quantity properties", () => {
  it("returns the quantity string exactly as written", () => {
    fc.assert(
      fc.property(validQuantity, (q) => {
        const result = parseHoldingsCsv(csv(q));
        expect(result).toMatchObject({ ok: true, errors: [] });
        if (result.ok) expect(result.rows[0].quantity).toBe(q);
      }),
    );
  });

  it("rejects 7 or more decimals instead of rounding", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[0-9]{1,12}$/),
        fc.stringMatching(/^[0-9]{7,12}$/),
        (whole, fraction) => {
          const result = parseHoldingsCsv(csv(`${whole}.${fraction}`));
          expect(result).toMatchObject({ ok: true, rows: [] });
          if (result.ok) expect(result.errors).toHaveLength(1);
        },
      ),
    );
  });
});
