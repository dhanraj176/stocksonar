# Plan: dashboard (closes #2)

Branch `feat/dashboard` (from an updated `main`). One PR that closes #2. After approval: switch to main, pull, create the branch, save this as `docs/plans/dashboard.md`, commit it, and stop.

## Context

`/dashboard` shows only "Signed in as…". Positions (`listMyPositions`), quotes (`getQuote`, 60 s cache, shared 50/min limiter) and EDGAR profiles (`getCompanyProfile` → `sic`, `sicDescription`) all exist, but nothing combines them. #2 needs value, gain/loss, concentration warnings and price timestamps.

## Acceptance criteria and where each is met

| #   | Criterion                                                            | Met by                                                                               |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | Total and per-position value in integer cents                        | `valuePositionCents` + `summarizePortfolio` in `lib/domain/portfolio.ts`             |
| 2   | Gain/loss in $ and % vs cost basis, per position and total           | `gainLoss` in the same module; `formatCents` / `formatBps` render it                 |
| 3   | Warning when one position > 25% or one sector > 40% (SIC from EDGAR) | `allocationWarnings` + `sicToSector` (`lib/domain/sectors.ts`)                       |
| 4   | Warnings describe risk, never say buy/sell                           | wording built in one domain function; a test scans every message for forbidden words |
| 5   | Each price shows when it was updated                                 | `Quote.asOf` shown per row, plus a "prices may be delayed" label                     |

The issue gives only examples (25%, 40%), so I propose these as exported constants: **position > 25%, sector > 40%** (strictly greater). Easy to change later.

## Decisions

- **Math, no floats, no decimal library.** `quantity` ("12.345678") → BigInt micro-shares (digits only, never `Number`). `value = round_half_up(microShares × priceCents / 1_000_000)`, one rounding per position at the end. Total value = sum of the rounded position values, so rows always add up to the total. Throw `RangeError` if a result exceeds `Number.MAX_SAFE_INTEGER`. Nothing here needs more than BigInt.
- **Percentages** are integer basis points: `round(gain × 10000 / costBasis)`, rounded half **away from zero** (a loss rounds like an equal gain), shown as `12.34%`. The result goes through `safeNumber`; a percentage beyond `Number.MAX_SAFE_INTEGER` becomes `null` ("n/a"), not an error, so one extreme row cannot crash the dashboard. Cost basis 0 → percent is `null`, shown "n/a". Allocation share is also basis points (`value × 10000 / pricedTotal`).
- **Unpriced tickers** (quote null or fetch error): row shows "price unavailable", is left out of the value, cost-basis, gain/loss and allocation totals, and a note lists the tickers excluded.
- **Formatter:** `formatCents(cents)` → `$1,234.56`, `-$1,234.56`, with a `signed` option for gain/loss (`+$12.30`). Pure string/BigInt-free integer ops. Small companion `formatBps` → `12.34%` in the same file (needed by criterion 2).
- **Quotes:** `getMarketClient().getQuote` for the first `MAX_QUOTE_LOOKUPS` (25) positions per render. Positions beyond the cap are unpriced ("price unavailable", listed in the exclusion note), so a render never blocks on the shared 50/min limiter. Each lookup catches its own failure, so one bad ticker doesn't sink the page. Failures are logged server-side as the error kind only (e.g. `MarketDataError:config`), never the message, URL or key.
- **Request time:** `Portfolio` calls `await connection()` (`next/server`) first, so positions, quotes and the Supabase token-expiry check run per request and stay out of the cached shell. Not `"use cache: private"`.
- **Sector:** `lookupCik(ticker)` → `getCompanyProfile(cik).sic`. EDGAR has its own cache and limiter. `sicToSector(sic)` maps SIC to about 12 sectors (Technology, Healthcare, Financials, Energy, Consumer, Industrials, Utilities, Real Estate, Materials, Communication, Other) using 4-digit overrides first (e.g. 2834/2836 → Healthcare, 3570–3579/3674/7370–7379 → Technology), then the 2-digit major group. A coarse SIC division is not enough because "Manufacturing" mixes chips, drugs and food. A valid SIC with no mapping → `"Other"`, a catch-all that is **excluded** from sector warnings, because unrelated companies don't form one concentrated sector. A missing or malformed SIC → `null` = "Unclassified", also excluded (grouping unknowns would produce a false warning). Sector lookup failure degrades to `null` and is logged by error kind.
- **Timestamps:** each row shows `asOf` as a UTC time (`2026-12-02 14:31 UTC`) via a small formatter, and a line "Prices may be delayed" under the table.
- **Finnhub gate:** Finnhub data is only for our own two accounts until approval. New `lib/data/market-access.ts` → `canUseMarketData(userId)`, reading an allowlist env var `MARKET_DATA_USER_IDS` (comma-separated Supabase user ids, trimmed, empty = nobody). Not allowed → no Finnhub call at all; the dashboard shows positions at cost with "Market data isn't enabled for your account yet" and no value/gain/loss. Add the var (empty) to `.env.example`. I will not read `.env.local`; you set the two ids yourselves.
- **Next 16 / cacheComponents:** the portfolio loads inside its own `<Suspense>` in `app/dashboard/page.tsx`, like `Account`. Before writing the component I read `node_modules/next/dist/docs/01-app/` (caching + Suspense) as AGENTS.md requires. No `"use cache"` around per-user data. Server component only, no data API call from client code.
- **No SQL, no new dependency, no schema change.**

## Files

- New: `lib/domain/portfolio.ts`, `lib/domain/sectors.ts`, `lib/domain/format.ts` (+ `.test.ts` each), `lib/data/market-access.ts` (+ test), `lib/db/portfolio-snapshot.ts` (loads positions, quotes, sectors; server-only; test with mocked clients), `app/dashboard/portfolio.tsx`.
- Edited: `app/dashboard/page.tsx` (add the Suspense section), `.env.example`, `docs/plans/dashboard.md`.
- Reused: `listMyPositions`, `getMarketClient`, `getEdgarClient`, `requireUser`, `numberToCents` (unchanged), `positionRowSchema` types.

## TDD sequence (one red/green pair per behaviour; each `test(red):` then `feat(green):`)

1. `formatCents`: whole dollars, thousands separators, cents padding, zero, negative, signed option.
2. `formatBps`: 12.34%, negative, zero, signed.
3. `quantityToMicroShares`: integer, fractional, six decimals, rejects bad strings.
4. `valuePositionCents`: whole shares, fractional shares, half-up rounding at the boundary, overflow throws.
5. `gainLoss`: gain, loss, break-even, zero cost basis → percent null, rounding of bps.
6. `summarizePortfolio`: totals from priced positions, unpriced excluded and listed, all unpriced → no totals, total gain uses priced cost basis only.
7. `sicToSector`: override beats group, group fallback, unknown/blank → null.
8. `allocationWarnings`, position rule: above vs exactly at 25%, none when no priced positions.
9. `allocationWarnings`, sector rule: above vs exactly at 40%, unclassified ignored, sectors summed across positions.
10. Warning wording: factual text only; test over all messages rejects buy/sell/hold/should/recommend.
11. `canUseMarketData`: listed id true, unlisted false, empty/whitespace env false.
12. `portfolio-snapshot` with mocked clients: one quote failure leaves the others, not-allowed user triggers zero quote calls, SIC lookup failure → unclassified, quote `asOf` carried through.
13. UI is a thin render of the snapshot (no logic). Checked by typecheck, lint, build and a manual run, not by asserting on markup.

## Verification

`npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` all pass before the commit. Then `npm run dev` with a seeded account in the allowlist: totals match a hand calculation for 2–3 positions (including a fractional quantity), a bogus ticker shows "price unavailable" plus the exclusion note, an over-limit position/sector shows a warning, and a non-allowlisted account makes no Finnhub requests. Review one commit-per-step history, then stop for you to push.

## Open questions

None blocking. The only assumption to confirm is the proposed thresholds (25% / 40%) and the allowlist env var name.
