# Plan: CSV import ticker check without Finnhub (issue #36)

## Context
`app/import/actions.ts` builds ticker-check deps with `getMarketClient()`, so every signed-in user's import can call Finnhub `getQuote` on EDGAR misses. Finnhub is allowlisted (`MARKET_DATA_USER_IDS`, see `lib/data/market-access.ts`) for two accounts while written approval is pending. Goal: the import never calls Finnhub for anyone, so the allowlist is never needed here. One PR, ends with `Closes #36`.

## Finding (verified live)
| file | SPY | QQQ | VOO | IVV | VTI | BND |
|---|---|---|---|---|---|---|
| `company_tickers.json` (already used) | yes | no | no | no | no | no |
| `company_tickers_mf.json` (funds/ETFs) | no | yes | yes | yes | yes | yes |

The union covers all of them. `company_tickers_mf.json` shape: `{ "fields": ["cik","seriesId","classId","symbol"], "data": [[2110,"S000009184","C000024954","LACAX"], ...] }`, about 1.2 MB.

**Decision: check EDGAR companies + EDGAR funds, and remove Finnhub from the import entirely.** The allowlist fallback branch is not needed. `market-access.ts` and `canUseMarketData` stay untouched.

## Design
- `lib/data/edgar.ts`: add `isFundTicker(ticker): Promise<boolean>` to `EdgarClient`. Zod-validates the mf shape at the boundary, caches a normalized symbol list (key `edgar:fund-tickers`, 24h TTL like `TICKERS_TTL_MS`), reuses `normalizeTicker` and `createSecFetcher`. Kept separate from `lookupCik` so reports never treat a fund as an operating company.
- `lib/data/ticker-check.ts`: deps become `Pick<EdgarClient, "lookupCik" | "isFundTicker">`; drop `market` and `MAX_FINNHUB_LOOKUPS`. Per distinct ticker: company hit or fund hit is `known`; both answered "no" is `unknown`; any lookup threw and no hit is `unverified`.
- `app/import/actions.ts`: `tickerCheckDeps()` returns `{ edgar: getEdgarClient() }`; remove the `getMarketClient` import. Only `SEC_USER_AGENT` can now be "not set up".
- Unverified message: confirm the wording in `lib/domain/import-preview.ts` is clear (not a Finnhub reference). Change only if it isn't.
- Reuse: `fakeFetch`, `forbidGlobalFetch`, `readFixture` in `lib/data/fixtures/edgar/fixtures.ts`.

## Fixtures (saved, no network in tests)
jq is not on the Windows machine, so fixtures are written by a one-line node command run once from the repo root with `--env-file=.env.local` (Claude never reads `.env.local`). It writes `lib/data/fixtures/edgar/company-tickers-mf.json` (real shape `{fields, data}`, rows for QQQ, VOO, VTI) and updates `company-tickers.json` by keeping every existing entry untouched and only adding SPY (reads the current fixture, fetches live, appends SPY under the next free key, so no existing test loses a ticker). The exact command is handed over at the start of step 4, after the branch exists.
- `fetch-fixtures.sh` stays in sync for the Mac: step 1 keeps the existing three tickers and adds `SPY` to its jq `IN(...)` list, and a new step fetches `company_tickers_mf.json` and runs `jq '.data |= map(select(.[3] | IN("QQQ","VOO","VTI")))'` into `company-tickers-mf.json`. Both paths must produce equivalent files (same ticker sets, 2-space JSON).
- Add `FUND_TICKERS_URL` to `fixtures.ts`; update the fixtures README.

## TDD order (one `test(red):` + `feat(green):` per behaviour)
1. `edgar.isFundTicker` returns true for QQQ, VOO (fixture) and normalizes case and whitespace.
2. `isFundTicker` is false for a ticker not in the file; dot normalization is consistent with `lookupCik`.
3. `isFundTicker` caches (a second call makes no second fetch); a malformed SEC response throws `EdgarError` (invalid-response).
4. `checkTickers`: company hit is known, no fund lookup needed (real client over fixtures: SPY known).
5. `checkTickers`: company miss + fund hit is known (QQQ, VOO via real client over fixtures).
6. `checkTickers`: both miss is unknown.
7. `checkTickers`: lookup error with no hit is unverified (company error + fund miss; fund error + company miss); a hit on the other source still wins.
8. `checkTickers`: de-duplicates tickers (each looked up once).
9. Remove obsolete Finnhub and cap tests in `ticker-check.test.ts` inside the green commits (behaviour removed, not weakened to pass).
10. `actions.ts`: the import path never constructs or calls the market client, even with `MARKET_DATA_USER_IDS` set to the user's id (mock `@/lib/data/market` with a throwing `getMarketClient` and assert not called). Update `actions.test.ts`: drop `getQuote`/`marketError` mocks and the `FINNHUB_API_KEY` row of the not-set-up table; add an `isFundTicker` mock.
11. Refactor only if needed (e.g. share the cached-load helper).

## Docs
Update `docs/plans/import-csv.md` lines 40-43, 66, 100-105, 129 (Finnhub fallback and cap are gone), and note in `docs/plans/market-data.md` that import no longer uses Finnhub. No new dependency.

## Verification
`npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`. `grep -rn "market" app/import lib/data/ticker-check.ts` shows no Finnhub reference. Optional manual: import a CSV with SPY, QQQ, VOO, AAPL, NOPE as a non-allowlisted user; expect 4 known, NOPE unknown, no Finnhub traffic.
