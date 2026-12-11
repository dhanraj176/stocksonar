# Plan: report page, /reports/[ticker] and a dashboard ticker form (#38)

Part of #3. Branch `feat/report-page`, from `main` at `aedd969`. The PR targets `main`.

## Context
The pipeline from #37 (PR #55) is merged. `generateReviewedReport(ticker, deps)` (`lib/agents/report-pipeline.ts`) fetches EDGAR sources, gets the bull/bear report, and runs the schema, citation and advice checks and then the devil's-advocate review. It returns `{ status: "ok", report, challenges, sources }` or `{ status: "rejected", errors }`. `getReportSources()` and `getAgentWriters(provider, model)` build its real dependencies, and `checkReportProvider()` names the provider and model from env without sending anything. The UI foundation (#49, PR #51) is merged too: `components/ui/` (AppShell, Card, Field, Button, StatusMessage, Notice, linkClasses) and the Ink & Paper tokens.

#38 adds the page that shows a report and a form on the dashboard to open one. Acceptance criteria:
- A signed-in user enters a ticker on the dashboard and lands on `/reports/<TICKER>`. Signed-out users are sent to login by the existing proxy.
- `BRK.B` and `BRK-B` are both accepted and map to EDGAR's `BRK-B`.
- The page shows the bull case, the bear case and the challenges. Every claim and challenge links to its cited EDGAR sources.
- A rejected report is never shown (nothing fetched, malformed output, citation failure, advice hit). The user sees an error. EDGAR and model errors also show an error, without internal details.
- An invalid ticker in the URL shows an error without calling EDGAR or the model.
- A fixed "Research, not advice" disclaimer on every report and every error state, rendered by the page, never by the model.
- Accepted reports are cached per ticker for a few hours with `"use cache"` + `cacheLife`. The key is only ticker, provider and model; the cached function reads no cookies, session or user data. Rejections and errors are thrown, not cached.
- Generation streams in behind `<Suspense>`.

## Decisions
Carried over from the approved #3 plan (`docs/plans/cited-stock-report.md`):
- **Cache** with `"use cache: remote"` and `cacheLife("hours")` (stale 5 min, revalidate 1 h, expire 1 day). The issue says `"use cache"`; the remote variant is the user's change on 2026-12-10, see "Remote cache" below. `getAcceptedReport(ticker, provider, model)` takes all three as arguments and builds its writers with `getAgentWriters(provider, model)`, so the key and the model that runs can't disagree. It reads no cookies, headers or session. `requireUser()` runs outside it.
- **Share classes:** `BRK.B` and `BRK-B` both become `BRK-B`. A non-canonical URL (`/reports/brk.b`) redirects to `/reports/BRK-B`, so a club shares one URL per company (confirmed 2026-12-10). The redirect streams from inside `<Suspense>`, and `loadReport` returns it before any EDGAR or model call.
- **The disclaimer is fixed page text.**
- **Never rebase.** If the branch needs changes from main, merge `origin/main` into it (`git fetch origin`, then `git merge origin/main`).
- **Checks:** `npm run test`, `npm run lint`, `npx tsc --noEmit` and `npm run build` pass before each green commit.

New in this plan:
- **Remote cache** (the user's decision, 2026-12-10, from Vercel's docs). `getAcceptedReport` uses `"use cache: remote"`:
  - On Vercel, Next.js backs `"use cache: remote"` with Vercel's Runtime Cache API, which is available on all plans. So an accepted report is shared across serverless instances, where the plain `"use cache"` in-memory store is per instance.
  - Runtime Cache entries are scoped to a build: **a new deployment starts with an empty cache**, and the first request for each ticker after a deploy spends the model calls again.
  - Locally (`npm run dev`, `next start`) there is no `cacheHandlers` config, so Next falls back to its in-memory store and dev and tests don't change.
  - No new dependency and no `next.config.ts` change.
- **Errors cross the cache boundary by `digest`, not by class.** Next renders a `"use cache"` (or `"use cache: remote"`) function into an RSC stream. An error it throws comes back to the caller as a new object: in production its message is replaced and its class is lost, but a `digest` the error already carries is kept (`createReactServerErrorHandler` in `next/dist/server/app-render/create-error-handler.js`: "If the error already has a digest, respect the original digest"). So:
  - Inside the cached function, every failure is rethrown as `ReportFailure(code)`, whose `digest` is `stocksonar-report:<code>` and whose message is the code only. The original error is its `cause`, for the server log.
  - Outside, `readFailureCode(error)` reads that digest and checks the code against the list, and any other error is `failed`. It never reads `error.message`.
  - Codes: `not-found` (nothing fetched), `rejected` (malformed report, citation or advice failure, bad challenges), `busy` (provider quota or unavailable), `sec-unavailable` (an `EdgarError` of kind `http` or `invalid-response`), `failed` (everything else, including writer config, refusal, truncated and api errors, and an `EdgarError` of kind `config`).
  - An `EdgarError` of kind `config` (no `SEC_USER_AGENT`) is `failed`, not `sec-unavailable`: the fault is our setup, not EDGAR, so "SEC EDGAR didn't respond" would mislead (decided in cycle 2, b14ce9e).
  - Cycle 0 confirmed it on 2026-12-10 (a cached function that throws an error with a digest, called three times):

    | | Digest | Class (`instanceof`) | Name and message | Cached? |
    | --- | --- | --- | --- | --- |
    | `npm run dev` | kept | lost | kept | no, the function ran on every request |
    | `next build` + `next start` | kept | lost | `Error` and Next's generic "omitted in production" text | no, the function ran on every request |

    A successful value from the same kind of function ran once and was served from the cache after that. Production also logs the original error, with its digest, on the server.

    Repeated the same day with `"use cache: remote"` (locally the in-memory fallback): the same results in dev and in production, with the digest kept, the class lost and errors not cached.
- **The user text depends only on the code**, never on the error: `reportErrorMessage(code, ticker)` returns fixed text, so nothing internal can leak. The ticker in it is the canonical one, which passed `parseTicker`.

  | Code | Text |
  | --- | --- |
  | `invalid` (URL ticker) | "That isn't a valid ticker. Use a symbol like AAPL or BRK.B." |
  | `not-found` | "We couldn't find SEC filings for {TICKER}. Check the ticker and try again." |
  | `rejected` | "This report didn't pass our checks, so we're not showing it. Try again later." |
  | `busy` | "The report service is busy. Try again in a few minutes." |
  | `sec-unavailable` | "SEC EDGAR didn't respond. Try again in a few minutes." |
  | `failed` | "We couldn't build this report. Try again later." |
- **Rejection reasons go to the server log**, as one JSON line (`{"event":"report-rejected","ticker":…,"reasons":[…]}`, reasons only), so a rejected report can be debugged without being shown.
- **The page's flow is a tested function.** `loadReport(rawTicker, deps)` returns `{ kind: "invalid" } | { kind: "redirect", ticker } | { kind: "ok", data } | { kind: "error", code, ticker }`. It runs `parseTicker` first, so an invalid ticker never reaches `checkReportProvider` or `getAcceptedReport`. A test checks that with fakes. The page component only renders the result.
- **The cached core is tested without Next.** `createAcceptedReport({ fetchSources, getWriters, log })` in `lib/agents/accepted-report.ts` holds the logic (run the pipeline, throw `ReportFailure`, log rejections). `app/reports/[ticker]/report-data.ts` only adds `"use cache: remote"` and `cacheLife("hours")` around it, with the real dependencies.
- **Stricter ticker rule than the prompt's.** `parseTicker` trims, upper-cases and maps `.` to `-`, then needs 1–10 characters of letters and digits in groups split by single `.` or `-`: `^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$`. `BRK-` and `A--B` are rejected. Everything it accepts also passes the prompt's `normalizeTicker`.
- **Citations link only to https URLs.** Every source URL comes from the EDGAR client (`sec.gov`), but the view renders a link only for `https://` URLs, as defense in depth; any other URL shows its label without a link. Links open in a new tab with `rel="noopener noreferrer"`, and each carries visually hidden text, `<span className="sr-only"> (opens in a new tab)</span>`, so screen readers announce the new tab (the user's request, 2026-12-10). The label is the source's title, or its id when there's none.
- **Each challenge names its target:** "Challenges bull claim 2". Claims are numbered in the view, so the target can be found.
- **No `<Link prefetch={true}>` to a report.** With partial prefetching, such a link resolves cached URL content during the prefetch, which could start a report (two model calls) on hover. The dashboard opens reports through a server action and a redirect, and nothing else links to `/reports/…` yet.
- **Layout:** `app/reports/layout.tsx` renders `<AppShell>` with no `active` section (as the #49 plan said), and `app/reports/template.tsx` adds the `PageTransition` like the other sections.
- **Smallest dashboard diff** (the user's request, 2026-12-10). `feat/app-ink-background` (in the `stocksonar-ui` worktree) adds a summary row above "Your positions" and restyles `Card` and `AppShell`. So `app/dashboard/page.tsx` gets only one import and the report form's card right under the account card. `Card`, `AppShell` and `app/globals.css` don't change on this branch.
- **Dashboard form:** a `Card` titled "Research a stock" with a `Field` labeled "Ticker" (hint "For example AAPL or BRK.B"), a `StatusMessage`, and an "Open report" `Button` ("Opening…" while pending). The `openReport` action re-checks `requireUser()`, then redirects to `/reports/<TICKER>` or returns `{ error: "Enter a ticker like AAPL or BRK.B." }`. The new texts go in the PR for Nakul's E2E test.

## Out of scope
- Supabase report storage, the quota/unavailable fallback to a stored report, and a per-user daily limit: #39.
- Real financial numbers from XBRL company facts: #50.
- Showing when a report was generated, a "regenerate" button, and links to reports from the portfolio table.
- Playwright E2E tests (Nakul's separate work).

## Files
New:
- `lib/domain/ticker.ts` (+ test): `parseTicker(input): string | null`.
- `lib/agents/report-failure.ts` (+ test): `ReportFailureCode`, `ReportFailure` (with `digest`), `failureCodeOf(error)` for errors inside the cache, `rejectionCode(errors)`, and `readFailureCode(error)` for the caller.
- `lib/agents/accepted-report.ts` (+ test): `AcceptedReport = { ticker; report; challenges; sources }` and `createAcceptedReport(deps)`.
- `app/reports/[ticker]/report-data.ts` (`server-only`): `getAcceptedReport(ticker, provider, model)` with `"use cache: remote"` and `cacheLife("hours")`.
- `app/reports/[ticker]/load-report.ts` (+ test): `loadReport(rawTicker, deps)`.
- `app/reports/[ticker]/report-error-message.ts` (+ test): `reportErrorMessage(code, ticker)`.
- `app/reports/[ticker]/report-view.tsx` (+ test): bull, bear and challenges, with citation links.
- `app/reports/disclaimer.tsx` (+ test): the fixed disclaimer. `ReportError` (the error state: a `Notice` with the message, then the disclaimer) lives next to it.
- `app/reports/[ticker]/page.tsx`: the static shell (heading, Suspense fallback "Building the report… this can take a minute."), and a `Report` component inside `<Suspense>` that awaits `params`, calls `requireUser()`, then `loadReport`, and redirects or renders.
- `app/reports/layout.tsx`, `app/reports/template.tsx`.
- `app/dashboard/actions.ts` (+ test): `openReport`.
- `app/dashboard/report-form.tsx` (client): the ticker form with `useActionState`.

Changed:
- `app/dashboard/page.tsx`: one import, and `<ReportForm />` right under the `<Suspense>` with the account card. `ReportForm` renders its own `Card`, so the page needs no other change.
- `CLAUDE.md`: the Status line mentions the report page, and the devil's-advocate agent is no longer "planned".

## TDD cycles
Commits end with `(#38)`. After each step, `npm run test` and `npm run lint`; before each green commit, also `npx tsc --noEmit` and `npm run build`.

0. **Spike: errors thrown from `"use cache"`** (no commit; done 2026-12-10, see Decisions). A temporary change to `app/page.tsx`, which is public, so no sign-in is needed: a cached function that throws an error with a `digest`, called inside a `try/catch`. Check, in `npm run dev` and in `npm run build && npm run start`:
   - the caught error keeps the digest, and whether it keeps its class and message;
   - a second request runs the function again (the error wasn't cached);
   - the function's console log shows it ran each time.
   Then `git restore app/page.tsx`. If the digest is lost, stop and revise this plan with the user before cycle 2.
1. **`parseTicker`.**
   - `brk.b`, `BRK-B` and ` brk-b ` give `BRK-B`; ` aapl ` gives `AAPL`; `BF.B` gives `BF-B`.
   - `null` for `""`, `"   "`, `../etc`, `A B`, `BRK-`, `-A`, `A--B`, `<script>`, and an 11-character input.
2. **`report-failure`.**
   - `ReportFailure("busy")` has `digest` `stocksonar-report:busy` and message `busy`, and keeps its `cause`.
   - `failureCodeOf`: `ReportWriterError` quota and unavailable give `busy`; config, refusal, truncated, invalid-input and api give `failed`; an `EdgarError` of kind `http` or `invalid-response` gives `sec-unavailable`, and one of kind `config` gives `failed`; a plain `Error` and a string give `failed`; a `ReportFailure` keeps its code.
   - `rejectionCode`: `[{ reason: "nothing-fetched" }]` gives `not-found`; malformed, citation, advice and challenge errors give `rejected`.
   - `readFailureCode`: reads the code from a digest-only object (like the one Next hands back), gives `failed` for an unknown code (`stocksonar-report:nope`), another digest, no digest, or `null`. An error whose message contains a URL and a key gives `failed`, and the result holds neither.
3. **`createAcceptedReport`.**
   - An ok pipeline result returns `{ ticker, report, challenges, sources }`.
   - `getWriters` is called with exactly the provider and model it was given.
   - Nothing fetched throws a `ReportFailure` with code `not-found`; a citation rejection throws `rejected`. Each logs one `report-rejected` line with the reasons.
   - A writer `ReportWriterError("quota")` throws `busy`; an `EdgarError` from `fetchSources` throws `sec-unavailable`.
4. **`reportErrorMessage`.** Each code gives its fixed text from the table; `not-found` includes the ticker.
5. **`loadReport`.**
   - `!!!`, `../etc` and an empty string give `invalid`, and neither `checkReportProvider` nor `getAcceptedReport` is called.
   - `brk.b` gives `{ kind: "redirect", ticker: "BRK-B" }` without calling either.
   - `AAPL` calls `getAcceptedReport("AAPL", provider, model)` with what `checkReportProvider` returned, and gives `ok`.
   - A config error from `checkReportProvider` gives `error` with code `failed`, and `getAcceptedReport` isn't called.
   - A digest-only error with `stocksonar-report:not-found` gives `error` with that code; any other thrown value gives `failed`.
   - A Next redirect error (from `requireUser` in a caller, or anywhere) is rethrown (`unstable_rethrow`), with `next/navigation` mocked as in `app/clubs/actions.test.ts`.
6. **`ReportView`** (rendered with `renderToStaticMarkup`).
   - Bull and bear claims appear in order, numbered, each with links to its sources: the `href` is the source URL, with `target="_blank"` and `rel="noopener noreferrer"`, labeled with the title (or the id when there's none).
   - Each new-tab link holds visually hidden text: `<span class="sr-only"> (opens in a new tab)</span>`.
   - Each challenge says "Challenges bull claim 2" (its target) and links its sources.
   - A source whose URL isn't `https://` (for example `javascript:alert(1)`) renders its label with no link.
   - Model text such as `<img src=x onerror=alert(1)>` is escaped, not markup.
7. **`Disclaimer` and `ReportError`.** The disclaimer text is present on its own and inside `ReportError`, with the message from `reportErrorMessage`.
8. **`openReport` action** (mocked `requireUser` and `redirect`, as in the clubs tests).
   - `brk.b` redirects to `/reports/BRK-B`; ` aapl ` to `/reports/AAPL`.
   - `!!!` and an empty field return `{ error }` without redirecting.
   - `requireUser` runs first: when it redirects to `/login`, the action rethrows that redirect and never parses the ticker.
9. `feat:` the page, `report-data.ts`, the layout, the template, the dashboard form and the dashboard change (no unit tests: they're server and client components and a `"use cache: remote"` wrapper; covered by the build and the checks below).
10. `docs:` the CLAUDE.md Status line.

## Verification
- `npm run test`, `npm run lint`, `npx tsc --noEmit` and `npm run build` are clean.
- `git log` shows red/green pairs, and main came in only through merge commits.
- `git diff main -- '*.test.ts' '*.test.tsx'` shows only new test files.
- Live, in `npm run dev` while signed in (the user runs these; each new ticker spends two Gemini calls):
  - The dashboard form with `brk.b` lands on `/reports/BRK-B`. `/reports/brk.b` typed in the address bar redirects there too.
  - The fallback shows first, then the report streams in.
  - Every citation opens an `sec.gov` URL in a new tab.
  - The disclaimer shows on the report and on every error state.
  - `/reports/!!!` shows the invalid-ticker error, and the dev log has no EDGAR request and no usage lines.
  - `/reports/ZZZZZZ` shows the not-found error, with no usage lines.
  - Opening `/reports/AAPL` again within the hour logs no new usage lines (a cache hit).
  - With `GEMINI_API_KEY` unset, the page shows the `failed` error without internals. With the key restored, the next request builds the report (the error wasn't cached).
  - Signed out, `/reports/AAPL` goes to `/login?next=%2Freports%2FAAPL`.
- **`"use cache: remote"`**: the bundled Next docs leave the handler to the host ("hosting providers should typically provide this automatically"), with an in-memory fallback when none is configured. Vercel's docs, per the user, say Vercel provides it through the Runtime Cache API. See "Remote cache" in Decisions.
- **Known limits, for the PR:**
  - Rejected reports aren't cached, so retrying one spends the model calls again (#39).
  - There's no per-user daily limit yet (#39).
  - A new deployment starts with an empty report cache (Vercel Runtime Cache is scoped to a build).
