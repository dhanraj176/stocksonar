import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatCents } from "./format";
import { dollarsToCents, numberToCents } from "./money";

const digits = (min: number, max: number) => fc.stringMatching(new RegExp(`^[0-9]{${min},${max}}$`));

describe("money properties", () => {
  it("formatCents then dollarsToCents returns the same cents", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (cents) => {
        expect(dollarsToCents(formatCents(cents).replace(/[$,]/g, ""))).toBe(cents);
      }),
    );
  });

  it("a negative amount is the positive format with a minus sign, and zero has no sign", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (cents) => {
        if (cents === 0) {
          expect(formatCents(-cents)).toBe(formatCents(0));
          expect(formatCents(0)).not.toMatch(/[+-]/);
        } else {
          expect(formatCents(-cents)).toBe(`-${formatCents(cents)}`);
        }
      }),
    );
  });

  it("with 3 or more decimals the result is within half a cent of the exact value, ties up", () => {
    fc.assert(
      fc.property(digits(1, 9), digits(3, 9), (whole, fraction) => {
        const cents = BigInt(dollarsToCents(`${whole}.${fraction}`));
        const scale = 10n ** BigInt(fraction.length);
        // The exact amount in cents, multiplied by `scale`, is an integer.
        const exactScaled = BigInt(whole + fraction) * 100n;
        const twiceDiff = 2n * (cents * scale - exactScaled);
        // Half-up: the rounding error lies in (-half a cent, +half a cent].
        expect(twiceDiff > -scale && twiceDiff <= scale).toBe(true);
      }),
    );
  });

  it("a value exactly halfway between two cents rounds up", () => {
    fc.assert(
      fc.property(digits(1, 9), fc.integer({ min: 0, max: 99 }), (whole, c) => {
        const cc = String(c).padStart(2, "0");
        const down = BigInt(whole) * 100n + BigInt(c);
        expect(BigInt(dollarsToCents(`${whole}.${cc}5`))).toBe(down + 1n);
      }),
    );
  });

  it("numberToCents(c / 100) returns c", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 ** 13 }), (cents) => {
        expect(numberToCents(cents / 100)).toBe(cents);
      }),
    );
  });
});
