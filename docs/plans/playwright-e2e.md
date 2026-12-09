# Plan: Playwright e2e test in CI

Follows `docs/plans/ci.md` (which listed Playwright as out of scope) and `docs/hw5/mcp-setup.md`.

## Context

Unit tests mock Supabase and EDGAR, so nothing in CI proves that sign-up, CSV import and the dashboard work together, or that a prefetch error like #35 (`Date.now()`) stays fixed. HW5 covered this by hand with Playwright MCP. This adds one Playwright test to CI. One PR, branch `chore/e2e-tests`.

## Decisions

- **DB: local Supabase in Docker** on the runner. No hosted project, no DB secrets, no cleanup (the VM is discarded).
- **EDGAR: stubbed** with the saved fixtures in `lib/data/fixtures/edgar/`, so the test makes no live SEC calls and doesn't depend on SEC uptime or rate limits. See "Stubbing EDGAR" below. `getEdgarClient()` throws without `SEC_USER_AGENT`, so the `e2e` job sets a dummy value (`StockSonar e2e@example.com`). No GitHub secret is needed. `retries: 1` stays for flakiness.
- Tracked in issue #54.
- **Trigger: every PR** (and push to main, like `ci`). Not a required check yet.
- **A separate parallel `e2e` job in `ci.yml`.** The existing `ci` job and its name stay untouched.
- **Run against `next build && next start`** (production), so Link prefetch happens.
- **Pins, at least 2 weeks old (cutoff 2026-11-23):** `@playwright/test` 1.65.1 (published 2026-11-13) and Supabase CLI 3.2.0 (2026-11-16). 3.3.0 is from 2026-11-23, too borderline. Re-check with `npm view <pkg> time --json` on the day of implementation.

## Finding: `supabase/config.toml` does not exist

`supabase/` has only `migrations/` (profiles, set_updated_at, positions, clubs) and `tests/` (RLS SQL). `supabase start` needs a config, so the PR adds it with `supabase init` (CLI 3.2.0), then trims it. Local defaults already have email confirmation off, which sign-up needs (`app/(auth)/actions.ts` returns "Check your email" otherwise). The migrations apply on `supabase start`.

## Stubbing EDGAR

EDGAR is called from the Next.js server (the import server action via `getEdgarClient()`), not from the browser, so Playwright's `page.route` can't intercept it. The URLs are also hardcoded constants in `lib/data/edgar.ts` (`TICKERS_URL`, `FUND_TICKERS_URL`, `https://data.sec.gov/submissions/...`, `https://www.sec.gov/Archives/...`).

Approach:
- Add an optional `EDGAR_BASE_URL` env var read by the EDGAR client. When set, requests for `www.sec.gov` and `data.sec.gov` paths go to that origin instead, keeping the path. Unset means today's behavior. Validate it with zod: `https` anywhere, `http` only for `localhost` / `127.0.0.1`. TDD: failing tests first for the URL mapping, the unset default and the rejected values.
- `e2e/edgar-fixture-server.mts`: a tiny `node:http` server (no new dependency) on a fixed local port that serves `company-tickers.json`, `company-tickers-mf.json`, `submissions-aapl.json` and the Form 4 XML from `lib/data/fixtures/edgar/`. Unknown paths return 404.
- `playwright.config.ts` starts it as a second `webServer` entry. The app's `webServer` gets `EDGAR_BASE_URL=http://localhost:<port>` and the dummy `SEC_USER_AGENT`.
- The import needs only the ticker lookup. `company-tickers.json` already has `AAPL` and `BRK-B`. Check how the import maps `BRK.B` to `BRK-B` and that the dashboard shows the spelling the test asserts.

Alternative if the env override proves too invasive: inject a `fetch` into `createEdgarClient` through a test-only entry. That would need the app built differently for e2e, which defeats running the production build, so the env override is preferred.

## Files in the PR

- `lib/data/edgar.ts` (+ test): the `EDGAR_BASE_URL` override.
- `e2e/edgar-fixture-server.mts`: the fixture server (above).
- `package.json` / `package-lock.json`: `@playwright/test` exact (`npm i -D -E`) at 1.65.1, and a `test:e2e` script (`playwright test`). Why the dependency: real-browser coverage that unit tests and the MCP demo can't give in CI.
- `playwright.config.ts`: `testDir: "e2e"`, `retries: process.env.CI ? 1 : 0`, chromium only, `trace: "retain-on-failure"`, `webServer: { command: "npm run start", url: "http://localhost:3000" }` (the build is a separate CI step).
- `e2e/import-flow.spec.ts`: the test (below).
- `supabase/config.toml`: from `supabase init`.
- `vitest.config.mts`: add `test.exclude: [...configDefaults.exclude, "e2e/**"]`, because Vitest's default include also matches `*.spec.ts`. `npm run test` is otherwise unchanged.
- `.gitignore`: `/test-results/` and `/playwright-report/`. `eslint.config.mjs`: add both to `globalIgnores`.
- `.github/workflows/ci.yml`: the new `e2e` job (below).

## The test

1. Collect `console` messages of type `error` and `pageerror` for the whole test.
2. `/signup`: email `e2e-<runId>-<random>@example.com`, password from `crypto.randomUUID()` (never logged or committed). Click "Create account". Expect `/dashboard` and "No positions yet".
3. Click "Import holdings from a CSV". Upload `public/holdings-template.csv` to the input labeled "CSV file". Click "Preview". Expect "2 ready to import". Click "Import". Expect "Imported 2 positions."
4. Click the "Back to dashboard" link (not `goto`). Expect the at-cost table: AAPL / 10 / $1,500.00 and BRK.B / 2.5 / $1,000.50. `MARKET_DATA_USER_IDS` stays unset so no market-data API is needed.
5. Assert the collected error list is empty. No allowlist at first.

Use auto-waiting `expect` only, with no fixed sleeps (the portfolio streams in behind Suspense).

## CI job `e2e` (parallel to `ci`)

Same triggers, concurrency and `NEXT_TELEMETRY_DISABLED`. `runs-on: ubuntu-latest`. Steps:

1. `actions/checkout`, `actions/setup-node` (`.nvmrc`, `cache: npm`), `npm ci`.
2. `supabase/setup-cli` with `version: 3.2.0`, then `supabase start -x <unneeded services>` (studio, storage, realtime, imgproxy, edge-runtime, mailpit, logs, vector, pooler; confirm which names are valid for 3.2.0).
3. Read the API URL and publishable key from `supabase status -o env` into `$GITHUB_ENV` (local demo keys, not secrets).
4. Cache `~/.cache/ms-playwright` keyed on the lockfile; `npx playwright install --with-deps chromium`.
5. `npm run build` with the local `NEXT_PUBLIC_SUPABASE_*` values. They are inlined at build time, so the `ci` job's placeholder build can't be reused.
6. `npm run test:e2e` with `SEC_USER_AGENT: StockSonar e2e@example.com` (dummy, no secret) and `EDGAR_BASE_URL` pointing at the fixture server.
7. On failure, upload `playwright-report/` and `test-results/`. Traces hold the throwaway credentials, which is fine against a local DB.

No GitHub secrets are used, so the job also runs on fork PRs.

## Timing (estimates, to be measured on the first run)

Chromium and deps 30-60 s, a second build about the same as `ci`'s, `supabase start` 1-2 min, the test 10-30 s. The job runs in parallel, so wall-clock cost is roughly 0-3 min over `ci`; runner minutes per PR roughly double.

## Out of scope

Screenshot import, market data, clubs, login and logout flows, a required status check, Firefox and WebKit, live EDGAR calls, stubbing other APIs (market data, Gemini), deleting `hw5-demo-1207`.

## Verification (for the implementation PR)

- `npm run test` (e2e files not collected), `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- Locally: `supabase start`, build with the local env, `npm run test:e2e` passes; break the AAPL assertion once to see it fail.
- On GitHub (a human pushes): the `e2e` job is green, the `ci` job is unchanged, and retries and artifacts work.
- The test makes no request to sec.gov (the fixture server logs the paths it served).
