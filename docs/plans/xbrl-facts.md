# Plan: EDGAR XBRL company facts as computed report sources (#50)

Branch `feat/xbrl-facts`, from `origin/main` at `81bbdad`. One PR, `Part of #50` until it's reviewed. MVP target: ships by 2026-12-15.

## Context

Report sources for 10-K, 10-Q and 8-K filings carry only metadata, and the grounding rule (#37) forbids any fact that a cited source's content doesn't hold. So reports, and the thesis check on `feat/thesis-alerts` (#4, which takes its sources from `getReportSources`), can't say anything about revenue, profit, margins, cash or debt.

The SEC's XBRL company facts (`https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json`) hold every us-gaap value a company has filed, tagged with its period, form, accession number and filing date. This PR fetches them, picks a fixed set of metrics in pure code, computes growth and margins exactly, and turns them into report sources whose content is short, code-written lines, like the Form 4 sources. The model never does arithmetic and never sees raw JSON.

What exists today:
- `lib/data/sec-fetch.ts`: the only way to reach the SEC. Host allow-list (`www.sec.gov`, `data.sec.gov`), 125 ms spacing, required `User-Agent`, `redirect: "error"`, and the `EDGAR_BASE_URL` override for e2e.
- `lib/data/edgar.ts`: `lookupCik`, `getRecentFilings`, `getInsiderTrades`, all through one fetcher and a `Cache` (`cached(key, ttl, schema, load)`, re-validated on read).
- `lib/agents/insider-sources.ts` + `lib/domain/insider-summary.ts`: the pattern to copy (pure summary in `lib/domain`, line formatting in `lib/agents`).
- `lib/agents/report-sources.ts`: `createReportSourceFetcher({ edgar })` returns filings + Form 4 sources; `getReportSources()` is what the report page (and the thesis check) call.
- Prompt budgets: `PROMPT_BUDGET_CHARS = 13_350` (`report-prompt.ts`) and `CHALLENGE_PROMPT_BUDGET_CHARS = 16_800` (`challenge-prompt.ts`), both tested against `fixtures/realistic-sources.ts`.

## Decisions

### Metrics (fixed list, us-gaap only)

Each metric accepts concepts in order; the first concept that has the needed facts **in that filing** wins (companies switch concepts over time, so the choice is per filing).

| Metric | Concepts, in order | Unit | Kind |
| --- | --- | --- | --- |
| Revenue | `Revenues`, `RevenueFromContractWithCustomerExcludingAssessedTax`, `SalesRevenueNet` | USD | duration |
| Gross profit | `GrossProfit` | USD | duration |
| Operating income | `OperatingIncomeLoss` | USD | duration |
| Net income | `NetIncomeLoss` | USD | duration |
| Diluted EPS | `EarningsPerShareDiluted` | USD/shares | duration |
| Operating cash flow | `NetCashProvidedByUsedInOperatingActivities` | USD | duration |
| Cash and cash equivalents | `CashAndCashEquivalentsAtCarryingValue` | USD | instant |
| Long-term debt | `LongTermDebtNoncurrent`, then `LongTermDebt` | USD | instant |

Computed, never fetched: revenue growth and the growth of every other duration metric, and gross, operating and net margin (each over revenue for the same period in the same filing).

This covers the issue's list (operating cash flow and long-term debt included) plus gross profit, the `SalesRevenueNet` fallback and margins from the MVP brief. Order for long-term debt follows the brief (`LongTermDebtNoncurrent` first), which reverses the issue's order.

### Periods: 2 annual values, 4 quarterly values

`fy` and `fp` in company facts describe the **filing**, not the fact's period, so periods are classified from the dates:
- **Annual:** a duration of 350 to 380 days (52/53-week years included).
- **Quarter:** a duration of 80 to 100 days. Year-to-date values in a 10-Q (6 and 9 months) fall outside this range and are ignored.
- **Instant:** no `start` (balance-sheet values).
- **Year-ago match:** a period whose end is 350 to 380 days before the current one's.

**Forms:** only `10-K` and `10-Q`. Amendments (`10-K/A`, `10-Q/A`) are skipped, as Form 4 amendments are. 20-F and 40-F filers report in `ifrs-full` and simply get no lines.

**Every number in a source comes from that source's filing.** A filing reports its own period and the year-ago comparative, so grouping by accession needs no cross-filing joins and each citation link opens the document behind every number in the line.
- **Annual (2 values):** the latest 10-K by `filed`. Its current fiscal year is the latest annual period in that filing; the prior year is the annual period in the same filing that matches the year-ago rule.
- **Quarterly (4 values):** the latest 4 10-Qs by `filed`. Each gives its own quarter (the latest quarter period in the filing) and, from the same filing, the year-ago quarter. Fiscal Q4 has no 10-Q and is **not derived** (FY minus 9 months is out of scope), so the 4 quarters can skip a Q4. That still covers the issue's "latest quarter against the same quarter a year earlier".
- **Instants in a 10-Q:** the balance at the quarter end and the comparative the filing gives (usually the prior fiscal year end), each with its date. In a 10-K: the two fiscal year ends.
- **Duplicates:** within one filing, keep one fact per (concept, start, end): the one with a `frame`, else the latest `filed`. Across filings there's nothing to merge, because a source uses only its own filing's facts.

### Exact numbers

- **Money is integer cents** (as everywhere else). A USD `val` must be a safe integer or a decimal with at most 2 places; it's converted through its digits (`String(val)`), never by `val * 100`. If the cents aren't a safe integer (`Number.MAX_SAFE_INTEGER`, about $90 trillion), the fact is **dropped**: fail closed, fewer lines, no error. Negative values are allowed (losses, cash burn).
- **Diluted EPS** is also cents per share (at most 2 decimals; anything else is dropped).
- **Growth** in basis points: `(current - prior) * 10000 / prior` with BigInt, rounded half away from zero (as `gainLoss` in `lib/domain/portfolio.ts`). Only when `prior > 0`; a change from a loss or from zero is shown without a percentage. A result past `MAX_SAFE_INTEGER` is omitted.
- **Margins** in basis points: `part * 10000 / revenue` with BigInt, same rounding, only when revenue `> 0`.
- Formatting reuses `formatCents` and `formatBps` (`lib/domain/format.ts`).

### Source shape

One `ReportSource` per filing: up to 1 annual (10-K) + 4 quarterly (10-Q) = **at most 5 sources**.
- `id`: `edgar-facts:<accession>`. Distinct from the filing metadata source `edgar:<accession>`, which can be the same 10-K, so the two never collide.
- `url`: the filing index, `https://www.sec.gov/Archives/edgar/data/<cik>/<accession without dashes>/<accession>-index.htm` (the same fallback `toFiling` uses). Company facts carry no primary document name.
- `title`: `Financial data from the 10-Q filed 2026-08-01`.
- `content`: a header with the accession number, then one line per metric that has data. Shape (made-up numbers):

  ```
  10-Q filed 2026-08-01, accession 0000320193-26-000073. Quarter ended 2026-06-27 vs quarter ended 2025-06-28.
  Revenue: $94,036,000,000.00 vs $85,777,000,000.00, +9.63%.
  Gross profit: $43,718,000,000.00 vs $39,678,000,000.00, +10.18%. Gross margin 46.49% vs 46.26%.
  Net income: $2,400,000,000.00 vs -$1,200,000,000.00. Net margin 2.55% vs -1.40%.
  Cash and cash equivalents: $36,269,000,000.00 at 2026-06-27 vs $29,943,000,000.00 at 2025-09-27.
  ```

  The net-income line has no growth percentage because the prior value is a loss.
- **Provenance is stated once per source** (form, filed date, accession in the title and header), not on every line: the source is the citation unit, its link is the filing, and repeating it on ~8 lines would cost about 60 characters each. See open question 2.
- Nothing free-text from company facts (`label`, `description`, `entityName`) reaches the prompt: the schema drops those fields, and lines are built only from numbers, dates, the form and the accession.

### Data client: `getCompanyFacts(cik)`

- New method on `EdgarClient`, through the same `sec` fetcher (so the allow-list, spacing, User-Agent and `EDGAR_BASE_URL` override apply unchanged; `data.sec.gov` is already allowed).
- **Validate only what's used:** for each of the 10 concepts, read `facts["us-gaap"][concept].units.USD` (or `USD/shares`), validate each fact on its own (`end`, optional `start`, `val`, `accn`, `form`, `filed`, optional `frame`), drop invalid facts, drop forms other than 10-K/10-Q. A missing `us-gaap` object or a missing concept gives an empty list for it, never an error.
- **Cache** the trimmed value (only those concepts and forms, a few KB instead of several MB) under `edgar:companyfacts:<cik>` with the submissions TTL (10 minutes), re-validated on read like the other entries.
- **404 means no facts** (funds, some foreign filers): return `null`, and the fetcher adds no sources.
- **Other failures propagate** (5xx, timeouts, a non-JSON body), as every other EDGAR call does, so the report fails with "SEC EDGAR didn't respond" instead of being built and **cached for hours** without its financial data. See open question 1.
- One more SEC request per uncached report (about 9 instead of 8).

### Wiring

`createReportSourceFetcher` returns `[...filings, ...companyFactSources, ...form4s]`. `getReportSources()` doesn't change shape, so the report page and the thesis check both get the new sources with no call-site change.

### Prompt budgets

`realisticSources()` gains the fact sources built from the AAPL fixture through `companyFactSources`, so the sample always matches the real line format. `PROMPT_BUDGET_CHARS` and `CHALLENGE_PROMPT_BUDGET_CHARS` are raised **by exactly the measured growth**, rounded up to the next 50, and their comments get the new measured totals. Rough estimate: about 3,500 to 5,000 characters for 5 sources; the real number comes from the test. The system-prompt budgets don't change.

### Fixtures

- `lib/data/fixtures/edgar/companyfacts-aapl.json` (CIK 0000320193) and `companyfacts-brk-b.json` (CIK 0001067983), trimmed with `jq` to the 10 concepts, units `USD` and `USD/shares`, forms 10-K and 10-Q, and facts filed since 2024-01-01, keeping the real shape (`label`/`description` kept in the file so the tests prove they're dropped).
- Fetched by a new script, `lib/data/fixtures/edgar/fetch-company-facts.sh`, so the existing fixtures (and the literal values their tests check) stay untouched. **A human runs it**, because it needs `SEC_USER_AGENT` and Claude doesn't read env files. Implementation stops at that step.
- BRK-B covers missing concepts (an insurer: no `GrossProfit`, and its EPS may not be tagged as diluted). IFRS-only, empty and broken inputs are built inside the tests, as the README says.
- **e2e fixture server:** no change. The e2e test signs up, imports a CSV and checks the dashboard; it never opens a report, so it never requests company facts.

## Conflict risk with `feat/thesis-alerts`

Checked against that branch at `40f8de1` (30 commits ahead of `main`).
- **No textual conflicts expected.** It doesn't touch `lib/data/edgar.ts`, `lib/agents/report-sources.ts` (or its test), `report-prompt.ts`, `challenge-prompt.ts` or `fixtures/realistic-sources.ts`. This PR doesn't touch the files it changes (`report-provider.ts`, `openai-compat-shared.ts`, `screenshot-reader.ts`, `report-data.ts` and others).
- **One semantic conflict, certain:** its `THESIS_PROMPT_BUDGET_CHARS = 14_300` is tested against `realisticSources()`. Once both are on `main`, that test fails until the thesis budget is raised by the same measured delta. The PR description will state the exact delta so whichever branch merges second raises it in the merge commit.
- **Behaviour change for #4:** the thesis check gets up to 5 more sources with real numbers, through `getReportSources`, with no code change on its side. Its citation validator accepts any fetched id, so `edgar-facts:` ids work as they are.
- **`EdgarClient` gains a required method.** The only full fake is `fakeEdgar` in `lib/agents/report-sources.test.ts`, which the thesis branch doesn't change. Other code uses `Pick<EdgarClient, …>` or mocks `getEdgarClient`.

## Out of scope

- Deriving fiscal Q4 (FY minus 9 months), TTM figures, per-share values other than diluted EPS, ratios beyond the three margins.
- IFRS (`ifrs-full`) and non-USD filers; 10-K/A and 10-Q/A restatements.
- `companyconcept` (one request per metric) instead of `companyfacts`.
- Storing facts in Supabase (#39) or any UI change. Sources show on the report page through the existing citation links.
- Changing the citation check (it verifies ids, as today).

## Files

| File | New / changed | What |
| --- | --- | --- |
| `lib/domain/company-facts.ts` (+ test) | new | Types for validated facts, cents conversion, period classification, per-filing selection with concept fallback and dedupe, growth and margins with BigInt. Pure. |
| `lib/data/edgar.ts` (+ `edgar.test.ts`) | changed | `getCompanyFacts(cik)`: URL, per-concept zod, form filter, 404 → `null`, cache. |
| `lib/data/fixtures/edgar/fixtures.ts` | changed | `AAPL_COMPANY_FACTS_URL`, `BRK_B_COMPANY_FACTS_URL`. |
| `lib/data/fixtures/edgar/companyfacts-aapl.json`, `companyfacts-brk-b.json` | new | Trimmed real responses (fetched by a human). |
| `lib/data/fixtures/edgar/fetch-company-facts.sh` | new | Fetch and trim script; needs `curl` and `jq`. |
| `lib/data/fixtures/edgar/README.md` | changed | The two files, the script, the trimming, the fetch date. |
| `lib/agents/company-fact-sources.ts` (+ test) | new | `companyFactSources(cik, facts)`: one `ReportSource` per filing with the lines. |
| `lib/agents/report-sources.ts` (+ test) | changed | Adds the fact sources between filings and Form 4s; `fakeEdgar` gains `getCompanyFacts`. |
| `lib/agents/fixtures/realistic-sources.ts` | changed | Includes the AAPL fact sources. |
| `lib/agents/report-prompt.ts`, `challenge-prompt.ts` | changed | Budgets raised by the measured growth; comments updated. |
| `lib/agents/report-pipeline.test.ts` | changed | Acceptance: an AAPL revenue claim citing a fact source passes. |
| `CLAUDE.md` | changed | One line under `lib/data/` if needed to mention company facts. |

## TDD cycles

Each pair is `test(red): … (#50)` then `feat(green): … (#50)`, with `npm run test` and `npm run lint` after each.

0. **Fixtures (STOP for a human).** Commit `fetch-company-facts.sh` and the README section (`test: add the company facts fixture script (#50)`). A human runs `SEC_USER_AGENT="StockSonar you@example.com" bash lib/data/fixtures/edgar/fetch-company-facts.sh`; then commit the two JSON files (`test: add AAPL and BRK-B company facts fixtures (#50)`). I read both files before committing them.
1. **Cents:** `factCents(val)` accepts safe integers and up to 2 decimals, signed; returns `null` for 3+ decimals, exponents, `NaN`, and cents past `MAX_SAFE_INTEGER`.
2. **Growth and margin:** `growthBps(current, prior)` and `marginBps(part, whole)`: exact BigInt results with half-away-from-zero rounding (including values above 2^53 / 10000), `null` for `prior <= 0`, `whole <= 0` and overflow.
3. **Periods:** `classifyPeriod` (annual 350 to 380 days, quarter 80 to 100, instant, else `null`) and the year-ago match, with 52/53-week edges.
4. **Annual selection:** from AAPL, the latest 10-K gives the current and prior fiscal year for each metric, from that accession only; the duplicate rule (frame, then latest filed); amendments ignored; revenue falls back through the three concepts per filing.
5. **Quarterly selection:** the latest 4 10-Qs, each with its quarter and year-ago quarter from the same filing; 6- and 9-month values ignored; no Q4 derived.
6. **Missing data:** BRK-B gives fewer metrics and no gross margin; a facts object with only `ifrs-full`, an empty `us-gaap`, or a dropped unsafe value give fewer lines, never a throw.
7. **`getCompanyFacts`:** requests the companyfacts URL through the fetcher (and through `baseUrl` when set); keeps only the 10 concepts, the two units and the two forms; drops invalid facts; drops `label`/`description`; returns `null` on 404; propagates 503; caches and re-validates the trimmed value.
8. **`companyFactSources`:** ids `edgar-facts:<accession>`, index URLs, titles, the header line, one line per metric with computed growth and margins, and no fact text in the content. Lines are asserted exactly against hand-checked values from the fixtures.
9. **Wiring:** `createReportSourceFetcher` returns filings, then fact sources, then Form 4s; `null` facts add nothing; a facts error propagates.
10. **Budgets:** red: `realisticSources()` includes the AAPL fact sources and the two budget tests fail by a measured amount; green: raise both budgets by that amount (rounded up to 50) and update the comments.
11. **Acceptance:** `generateReviewedReport` with the AAPL fixture sources and fake writers: a bull claim stating the fixture's revenue and citing the 10-K's `edgar-facts:` id is accepted; the same claim citing an unfetched id is rejected.

If any of these needs code from `main` that lands meanwhile, merge `origin/main` into the branch (never rebase).

## Verification

- `npm run test`, `npm run lint`, `npx tsc --noEmit` (after the build) and `npm run build` are clean.
- The citation check, prompt budget and injection tests stay green; the two budgets grow only by the measured amount.
- No test makes a network request (fixtures and `fakeFetch` only; `forbidGlobalFetch` in the data tests).
- Manual, by a human (two model calls, costs credits): `node --env-file=.env.local scripts/report-smoke.mts AAPL`, checking that a revenue claim cites an `edgar-facts:` source whose content holds that number (acceptance criterion 1 on live data). Same for `BRK-B`, which should show fewer metrics.
- The PR description gives the measured budget delta for the thesis branch.

## Open questions

1. **A company facts failure other than 404** (5xx, timeout): fail the report (planned, because a report built without the numbers would be cached for hours), or build it without fact sources?
2. **Provenance on every line or once per source?** Planned: once per source (title and header), since the source is what a claim cites and links to. Every line would add about 60 characters × up to 40 lines to the prompt budget.
3. **Fixture fetch:** OK for you to run `fetch-company-facts.sh` with your `SEC_USER_AGENT` at step 0, or would you rather I write it as a Node script run with `node --env-file=.env.local`, which I can run without reading the file?

## Implementation notes (added after the cycles)

Answers at approval: fail the report on company-facts errors other than 404 (they map to `sec-unavailable`), with a timeout; provenance once per source; fixtures through a Node script run with `node --env-file`, trimmed to about 3 fiscal years.

- **Timeout in `sec-fetch` for every SEC request (fixes #71).** `createSecFetcher` takes `timeoutMs` (default 20 s). One `AbortController` covers the fetch and the body read; a timeout becomes `EdgarError("timeout")`, which `failureCodeOf` maps to `sec-unavailable` like other EDGAR errors. It uses `setTimeout` rather than `AbortSignal.timeout` so fake timers can test the default.
- **Fixture script:** `lib/data/fixtures/edgar/fetch-company-facts.mts` (Node, no shell script), run with `node --env-file`. It keeps the 11 concepts (8 metrics with fallbacks), `USD` and `USD/shares`, and facts filed in the 3 years before the newest filing. AAPL 77 KB, BRK-B 36 KB. Fetched 2026-12-12.
- **No red commit for two cycles.** Cycle 6 (missing data) and cycle 11 (acceptance) passed on the code from earlier cycles, so they were committed as `test:` coverage, not as red/green pairs.
- **One red test fixed in its green commit:** the cycle 7 cache test wired its wrapper cache to the real clock instead of the manual clock, so expiry could never be observed. The wiring was fixed; the assertion is unchanged (see `c939b6b`).
- **Measured prompt growth: +4,864 characters** for AAPL's 5 company facts sources. `PROMPT_BUDGET_CHARS` 13,350 → 18,250 (measured 10,662 → 15,526) and `CHALLENGE_PROMPT_BUDGET_CHARS` 16,800 → 21,700 (measured 13,437 → 18,301).
- **For `feat/thesis-alerts`:** its `THESIS_PROMPT_BUDGET_CHARS` test reads `realisticSources()`, so it will fail after both branches are on `main` until it is raised by the same 4,864 (14,300 → 19,200 rounded up to 50; measured 11,423 → about 16,287).
- **`CLAUDE.md` not changed here:** its `lib/data/` line is being corrected in PR #73, so editing it here would conflict.
- **e2e:** no fixture server change; the e2e test never opens a report.
