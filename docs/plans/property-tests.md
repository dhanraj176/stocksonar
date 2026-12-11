# Plan: property-based tests with fast-check (one PR)

Branch: `test/property-based`. Tests only. Nothing in the implementation changes.

## Dependency: `fast-check@4.11.0`, dev-only, exact pin

- **Why:** the current tests check hand-picked examples. The money code has edge cases that examples miss, such as 12-digit quantities, half-cent ties and values near `Number.MAX_SAFE_INTEGER`. fast-check generates hundreds of inputs per run, shrinks a failure to a minimal counterexample, and prints a seed so the failure can be replayed. A hand-rolled random loop has neither shrinking nor replay.
- **Age check:** 4.11.0 was published 2026-11-21, 18 days before this plan (2026-12-09), so it clears the 2-week rule. It is the `latest` tag. `5.0.0-beta` (2026-11-27) is skipped: too new and a beta. Fallback if needed: 4.10.3 (2026-11-18).
- **Footprint:** one dependency, `pure-rand` (random-number generator). Both are dev-only. Install with `npm install -D --save-exact fast-check@4.11.0` so no `^` range is added. It runs under plain Vitest with `fc.assert(fc.property(...))`, so `@fast-check/vitest` is not added.

## Properties (5)

New files sit next to the code as `lib/domain/*.property.test.ts`, matching the `*.test.ts` convention.

1. **Cents format and parse round-trip** (`money.property.test.ts`).
   - For any safe integer `c >= 0`, `dollarsToCents(formatCents(c).replace(/[$,]/g, ""))` equals `c`.
   - `formatCents(-c)` equals `"-" + formatCents(c)`, and zero never gets a sign.
   - For a generated decimal string with 3 or more decimals, `dollarsToCents` is within half a cent of the exact value, and a tie rounds up.
   - Also try `numberToCents(c/100)` on a bounded range. Large `c` may fail because of float representation, so this is the one most likely to find a real bug.

2. **Position value rounds once and is exact** (`portfolio.property.test.ts`).
   - Inputs: a quantity of up to 12 whole and 6 decimal digits, and a price in cents.
   - Checked against BigInt math: `2*(value*10^6 - qMicro*price)` lies in `(-10^6, 10^6]`, which is half-up rounding applied once.
   - For a whole-number quantity, the value is exactly `n * price`, with no rounding.
   - The result is monotonic in price.
   - The call either throws `RangeError` or satisfies the bound. It never returns a silently wrong number.

3. **Totals equal the sum of the rows** (`portfolio.property.test.ts`).
   - For `summarizePortfolio` over random holdings with some null prices: `totals.valueCents` equals the sum of the priced rows' `valueCents`.
   - `totals.costBasisCents` equals the sum of the priced rows' costs, and `gainCents` equals value minus cost.
   - `totals` is `null` exactly when nothing is priced.
   - `unpricedTickers` is exactly the null-price tickers, in input order.

4. **Allocation warning invariants** (`portfolio.property.test.ts`).
   - At most 3 position warnings and at most 2 sector warnings, since each must be strictly over 25% or 40%.
   - Every `shareBps` is at least its limit.
   - Warnings are sorted largest first.
   - Scaling all values by `k` and shuffling the input order leave the warnings unchanged.
   - A position at exactly 25% is not flagged.
   - Unpriced, null-sector and `"Other"` holdings never form a sector.
   - **Why not "shares add up to 100%":** `allocationWarnings` only returns shares above the limits, and `shareBps` is private. The rounding is plain half-up with no largest-remainder step, so rounded shares need not sum to exactly 10000. The bounded invariants above are the honest version. A literal sum-to-100 check would need a separate implementation change.

5. **Quantity strings survive validation unchanged** (`positions.property.test.ts`, `holdings-csv.property.test.ts`).
   - Generator: 1-12 whole digits (leading zeros allowed, so `"007"` is covered) and 0-6 decimals, with at least one nonzero digit.
   - `quantitySchema.parse(q) === q`.
   - A one-row CSV built from `q` comes back from `parseHoldingsCsv` with `rows[0].quantity === q` and no errors.
   - `formatShares` preserves value (`quantityToMicroShares` is unchanged), is idempotent, and leaves no trailing zero or dot.
   - Negative case: a quantity with 7 or more decimals is rejected, never rounded.

## Ground rules

- A failing property is reported, not "fixed" by weakening the test or silently changing the implementation. Each counterexample found becomes a pinned example in the existing example tests, in a separate step.
- fast-check uses a random seed by default and prints it on failure. Keep the default 100 runs per property so the suite stays fast. The `npm run test` hook and CI both run these.
- Checks before commit: `npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- No SQL, no `$$`, no changes to `.env*`.
