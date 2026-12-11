import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatShares } from "./format";
import { quantityToMicroShares } from "./portfolio";
import { quantitySchema } from "./positions";

const validQuantity = fc
  .tuple(
    fc.stringMatching(/^[0-9]{1,12}$/),
    fc.option(fc.stringMatching(/^[0-9]{1,6}$/), { nil: null }),
  )
  .map(([whole, fraction]) => (fraction === null ? whole : `${whole}.${fraction}`))
  .filter((q) => /[1-9]/.test(q));

describe("quantity string properties", () => {
  it("quantitySchema returns a valid quantity unchanged", () => {
    fc.assert(
      fc.property(validQuantity, (q) => {
        expect(quantitySchema.parse(q)).toBe(q);
      }),
    );
  });

  it("formatShares keeps the value, is idempotent, and leaves no trailing zero or dot", () => {
    fc.assert(
      fc.property(validQuantity, (q) => {
        const formatted = formatShares(q);
        expect(quantityToMicroShares(formatted)).toBe(quantityToMicroShares(q));
        expect(formatShares(formatted)).toBe(formatted);
        if (formatted.includes(".")) expect(formatted).not.toMatch(/[0.]$/);
      }),
    );
  });

  it("rejects 7 or more decimals instead of rounding", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[0-9]{1,12}$/),
        fc.stringMatching(/^[0-9]{7,12}$/),
        (whole, fraction) => {
          expect(quantitySchema.safeParse(`${whole}.${fraction}`).success).toBe(false);
        },
      ),
    );
  });
});
