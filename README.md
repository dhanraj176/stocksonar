# StockSonar

StockSonar is an AI research copilot for retail investors. You import your holdings, and the app shows your portfolio with allocation warnings and writes a bull/bear report on any US stock. Every claim cites an SEC filing the app fetched, and a devil's-advocate agent challenges each report before you see it. **Research, not advice:** StockSonar never tells you to buy, sell or hold.

**Live app:** https://stocksonar.vercel.app · **Blog post:** [Building StockSonar with Claude Code](https://dev.to/dhanraj176/building-stocksonar-with-claude-code-21kd) on dev.to

Production deploys automatically on every merge to `main` through the Vercel GitHub integration, and every PR gets a Vercel preview.

| Dashboard                                                                                    | Cited report                                                                                 |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Dashboard with the summary row and positions at cost](docs/screenshots/dashboard.png)      | ![Bull/bear report with devil's-advocate challenges](docs/screenshots/report.png)            |
| **Thesis check**                                                                             | **Dashboard thesis alert**                                                                   |
| ![Thesis written for a holding and checked against SEC filings](docs/screenshots/thesis.png) | ![Dashboard with a Thesis weakened badge on a holding](docs/screenshots/dashboard-alert.png) |
| **Clubs**                                                                                    |                                                                                              |
| ![Clubs page with your clubs and a form to start one](docs/screenshots/clubs.png)            |                                                                                              |

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Testing](#testing)
- [CI/CD](#cicd)
- [Security](#security)
- [How we built it with Claude Code](#how-we-built-it-with-claude-code)
- [Data sources](#data-sources)
- [Known limitations](#known-limitations)
- [Future work](#future-work)
- [Team](#team)
- [AI disclosure](#ai-disclosure)

## Features

What is on `main` today and live in production at https://stocksonar.vercel.app.

### Import holdings from a CSV or a screenshot (#1)

- **CSV** (`/import`): upload a file shaped like [`public/holdings-template.csv`](public/holdings-template.csv) (200 KB cap). The app shows a preview first: each ticker is checked against SEC EDGAR's company and fund lists, rows that fail are flagged, and you can skip them. Nothing is saved until you confirm, and the save is one atomic upsert.
- **Screenshot:** upload a PNG, JPEG or WebP screenshot of a brokerage page (3 MiB cap, type checked by magic bytes). Gemini reads ticker, shares and total cost basis into the same preview. The image is never stored, and confirming never sends it to the model again. The model's answer is untrusted and checked with zod. Screenshot import is limited to user ids in `SCREENSHOT_IMPORT_USER_IDS`; everyone else is asked to use a CSV, and no model call is made.

### Portfolio dashboard (#2)

- Value and gain/loss in dollars and percent, per position and in total, computed in integer cents (quantities are parsed to integer micro-shares, never floats).
- A summary row of headline figures above the table (#62).
- **Allocation warnings** when one position is above 25% of priced holdings or one sector is above 40%. Sectors come from the company's SIC code on EDGAR. Warnings describe the concentration and never say buy or sell.
- Each price shows when it was last updated. Live quotes come from Finnhub and are shown only to user ids in `MARKET_DATA_USER_IDS`; other users see their positions at cost with a note that market data isn't enabled.
- A ticker form that opens the report page.

### Clubs and invites (#6)

- Create a club; the creator becomes its admin.
- The admin invites members by email or by link. Invites expire after 7 days and can be cancelled. Link tokens are stored only as SHA-256 hashes, and `/join/<token>` is served with `Referrer-Policy: no-referrer`.
- Club data is visible only to members, enforced by Row Level Security. Only the admin can invite or remove members, and a trigger stops the last admin from leaving.
- Proposing and voting on trades (#7) is not built yet.

### Cited bull/bear reports with a devil's-advocate review (#3, #37, #38)

- `/reports/<TICKER>` (also opened from the dashboard). Tickers are checked before any network call; `BRK.B` and `BRK-B` both lead to EDGAR's `BRK-B`.
- Sources come only from SEC EDGAR: the 5 newest 10-K, 10-Q and 8-K filings (metadata) and up to 5 recent Form 4 insider trades.
- The writer returns up to 5 bull and 5 bear claims. Code checks that the reply matches the schema, that every claim cites at least one source the app actually fetched, and that no claim gives buy/sell/hold advice. Any failure rejects the whole report.
- A second model call, the devil's advocate, returns 1 to 5 short challenges, each aimed at one claim and citing fetched sources. A challenge that fails its own check also rejects the report.
- Accepted reports are cached for hours per ticker, provider and model. Rejections and errors are never cached, and the page shows fixed text for each failure, never a provider error.
- Every report and error state carries a disclaimer that an AI model wrote the report and can be wrong.

### Landing page and UI theme (#49, #58, #62)

- A public landing page with an ink-on-paper hero video, and a split login/signup layout with its own ink panel. Under reduced motion or Save-Data, a still image replaces the video.
- The "Ink & Paper" theme: sage ink on cream paper, defined as tokens in `app/globals.css`. It is light-only on purpose; a test fails if a dark-mode rule is added.
- A shared signed-in shell (`AppShell`) with navigation, a blurred ink background behind the signed-in pages, and shared form, card, table and status components in `components/ui/`.

### Thesis alerts (#4, PR #69)

Live in production since PR #69 merged on 2026-12-15.

- Write a thesis for each holding: why you own it, in your own words.
- Check it against recent SEC filings and Form 4 insider trades.
- A dashboard alert and badge flag a holding whose thesis the evidence weakens, and you can dismiss an alert.

### Financial data in reports (#50, PR #75)

Live in production since PR #75 merged on 2026-12-15.

- Revenue, margins, cash flow and debt from SEC XBRL company facts, added to reports as computed sources that claims can cite.

### Not started

- **Morning brief (#5):** a short summary of what changed overnight. Not started on `main`.

## Architecture

```mermaid
flowchart TB
    browser["Browser"]

    subgraph vercel["Vercel (Next.js 16)"]
        direction LR
        proxy["proxy.ts<br/>session + auth redirect"]
        server["Server components<br/>and server actions"]
        runtime[("Runtime Cache<br/>accepted reports")]
        proxy --> server
        server -- "use cache: remote" --> runtime
    end

    subgraph supabase["Supabase"]
        direction LR
        auth["Auth"]
        db[("Postgres with RLS")]
    end

    subgraph external["External APIs"]
        direction LR
        sec["SEC EDGAR<br/>filings, Form 4"]
        gemini["Gemini<br/>reports, screenshots"]
        claude["Claude<br/>optional writer"]
        finnhub["Finnhub<br/>quotes, allowlisted"]
    end

    browser --> proxy
    server --> supabase
    server --> external
```

- **`proxy.ts`** refreshes the Supabase session cookies and sends signed-out users on protected pages to `/login`. It is an optimistic check only: every protected page and server action calls `requireUser()` (`lib/db/current-user.ts`), which verifies the session with `getClaims()`.
- **Supabase** holds profiles, positions, clubs, members and invites. Every table has RLS. The service-role client (`lib/db/admin.ts`) is `server-only`.
- **SEC EDGAR** is reached only through `lib/data/sec-fetch.ts`, which accepts only `www.sec.gov` and `data.sec.gov` URLs, refuses redirects, sends the required `User-Agent` and spaces requests 125 ms apart (the SEC allows 10 per second). EDGAR and Finnhub responses are cached in process memory (`lib/data/memory-cache.ts`). Accepted reports are cached with `"use cache: remote"`, which Vercel backs with its Runtime Cache.
- **Report writers:** `REPORT_PROVIDER` picks Gemini (the default, through its OpenAI-compatible endpoint, with plain `fetch`) or Claude (Anthropic SDK). The devil's-advocate agent uses the same provider. Screenshot import also uses Gemini.
- **Finnhub** supplies dashboard quotes for user ids in `MARKET_DATA_USER_IDS` only, because its free plan is for personal use.

### Report pipeline

```mermaid
flowchart TD
    start["Open /reports/TICKER"] --> ticker{"Valid ticker?"}
    ticker -- no --> invalid["Invalid-ticker message"]
    ticker -- yes --> cached{"Accepted report in the cache?"}
    cached -- yes --> show["Show report, challenges and cited sources"]
    cached -- no --> sources["Fetch sources from EDGAR: filings and Form 4s"]
    sources --> any{"Anything fetched?"}
    any -- no --> rejected["Rejected: fixed error text shown, nothing cached"]
    any -- yes --> writer["Writer model: bull and bear claims with source ids"]
    writer --> schema{"Schema check"}
    schema -- fail --> rejected
    schema -- pass --> citations{"Citation check: every claim cites a fetched source"}
    citations -- fail --> rejected
    citations -- pass --> advice{"Advice check: no buy, sell or hold"}
    advice -- fail --> rejected
    advice -- pass --> devil["Devil's advocate model: 1 to 5 challenges"]
    devil --> challenge{"Challenge check: real target, fetched sources"}
    challenge -- fail --> rejected
    challenge -- pass --> accepted["Accepted and cached for hours"]
    accepted --> show
```

The model only writes sentences and picks source ids. Code fetches the sources, computes the numbers and verifies every citation. Errors cross the `"use cache"` boundary as a digest code (`lib/agents/report-failure.ts`), and the page maps each code to fixed text (`app/reports/[ticker]/report-error-message.ts`).

## Tech stack

- **Framework:** Next.js 16.4 (App Router, `cacheComponents`, `partialPrefetching`), React 19.3, TypeScript in strict mode
- **Styling:** Tailwind CSS v4 through the `@tailwindcss/turbopack` loader; Ink & Paper tokens in `app/globals.css`
- **Database and auth:** Supabase (Postgres, Auth, Row Level Security) via `@supabase/ssr` and `@supabase/supabase-js`
- **LLMs:** Gemini (`gemini-3.5-flash-lite` by default) through its OpenAI-compatible endpoint; Claude through `@anthropic-ai/sdk`, optional
- **Data:** SEC EDGAR (filings, Form 4 via `fast-xml-parser`), Finnhub (quotes)
- **Validation:** zod at every external boundary; `papaparse` for CSV
- **Testing:** Vitest, fast-check (property-based), Playwright (E2E)
- **Hosting and CI:** Vercel, GitHub Actions

## Project structure

```text
app/              Routes and UI: landing, (auth), dashboard, import, clubs, join/[token], reports/[ticker]
components/ui/    Shared presentational components and the signed-in AppShell; no data access
lib/domain/       Pure business logic: money, portfolio, CSV, citation/advice/challenge checks. No I/O
lib/data/         External API clients: sec-fetch, EDGAR, Form 4, Finnhub, access allowlists, cache
lib/db/           Supabase clients, requireUser(), env validation, data access per table
lib/agents/       Prompts, writers (Gemini, Claude), the report pipeline, the devil's advocate, screenshot reader
supabase/         migrations/ and RLS SQL tests in tests/; config.toml for the local stack
e2e/              Playwright spec and a local EDGAR fixture server
scripts/          Live smoke scripts for EDGAR and the report (not part of npm run test)
docs/             PRD, plans, decisions, hooks, homework write-ups, sprints, and the blog post (`docs/blog.md`, published on dev.to: https://dev.to/dhanraj176/building-stocksonar-with-claude-code-21kd)
.claude/          Shared Claude Code settings, hooks and skills
proxy.ts          Next.js proxy: session refresh and optimistic redirects
```

## Getting started

### Prerequisites

- Node 26 (from `.nvmrc`; with nvm: `nvm use`)
- A Supabase project (free tier is fine), or the Supabase CLI and Docker for a local stack
- A Gemini API key from Google AI Studio, and an email address for the SEC `User-Agent`

### Install

```sh
nvm use
npm ci
cp .env.example .env.local
```

### Environment variables

Fill in `.env.local`. Never commit it.

| Variable                               | Required               | What it is for                                                                                                                      |
| -------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Yes                    | Your Supabase project URL (validated by `lib/db/env.ts`)                                                                            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes                    | The Supabase publishable (public) key                                                                                               |
| `SUPABASE_SERVICE_ROLE_KEY`            | Not yet                | Read only by the server-only admin client in `lib/db/admin.ts`, which no feature on `main` uses yet. Never expose it to the browser |
| `SEC_USER_AGENT`                       | For import and reports | SEC EDGAR `User-Agent`, format `StockSonar your-email@example.com`. The ticker check and the report sources need it                 |
| `REPORT_PROVIDER`                      | No                     | `gemini` (default when unset) or `claude`                                                                                           |
| `GEMINI_API_KEY`                       | For Gemini             | Google AI Studio key, used by the report writer, the devil's advocate and screenshot import                                         |
| `GEMINI_MODEL`                         | No                     | Overrides the default `gemini-3.5-flash-lite`                                                                                       |
| `ANTHROPIC_API_KEY`                    | For Claude             | Only needed when `REPORT_PROVIDER=claude`                                                                                           |
| `FINNHUB_API_KEY`                      | No                     | Finnhub free Personal Use key for dashboard quotes. Server-only                                                                     |
| `MARKET_DATA_USER_IDS`                 | No                     | Comma-separated Supabase user ids that may see Finnhub data. Empty means nobody                                                     |
| `SCREENSHOT_IMPORT_USER_IDS`           | No                     | Comma-separated Supabase user ids that may import from a screenshot (sent to Gemini). Empty means nobody                            |

### Supabase setup

1. Create a project and copy its URL and keys into `.env.local`.
2. Apply the migrations in `supabase/migrations/`, either with the CLI (`npx supabase link --project-ref <ref>`, then `npx supabase db push --dry-run` and `npx supabase db push`) or by pasting each file into the dashboard SQL Editor in order. Pick one method and stick to it.
3. Run the RLS tests in `supabase/tests/` (`profiles-rls.sql`, `positions-rls.sql`, `clubs-rls.sql`) in the SQL Editor. Each runs in one transaction, ends with `ROLLBACK` and finishes with an "all checks passed" row.
4. Email confirmation is currently turned off in the Supabase dashboard, so sign-up logs you straight in. Turning it back on is #18.

For a local stack instead, `supabase start` uses `supabase/config.toml` (this is what the E2E job does in CI).

### Run

```sh
npm run dev
```

Open http://localhost:3000, sign up, and import `public/holdings-template.csv` from `/import`.

## Scripts

| Command                                                        | What it does                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `npm run dev`                                                  | Dev server (Turbopack) on http://localhost:3000                         |
| `npm run build`                                                | Production build                                                        |
| `npm run start`                                                | Serve the production build                                              |
| `npm run lint`                                                 | ESLint (Next core-web-vitals and TypeScript rules)                      |
| `npm run test`                                                 | Vitest unit and property-based tests                                    |
| `npm run test:e2e`                                             | Playwright E2E tests (needs a build and a Supabase stack)               |
| `npx tsc --noEmit`                                             | Typecheck (no script; run it after a build so Next's route types exist) |
| `node scripts/edgar-smoke.mts [TICKER]`                        | Live EDGAR smoke test; needs `SEC_USER_AGENT` in the environment        |
| `node --env-file=.env.local scripts/report-smoke.mts [TICKER]` | One live reviewed report: real SEC requests and two model calls         |

## Testing

- **Unit tests (Vitest):** 1,748 tests in 107 files, next to the code as `*.test.ts(x)`. `lib/domain/` is built test-first. Tests never touch the network: EDGAR, Finnhub, Gemini and Claude are mocked, and saved SEC and Finnhub responses live in `lib/data/fixtures/`. Agent output is tested through the deterministic validators (schema, citation, advice and challenge checks), never by asserting on generated text. The Claude Code hook scripts in `.claude/hooks/` have their own tests.
- **Property-based tests (fast-check):** `lib/domain/*.property.test.ts` check invariants for money, portfolio math, quantities and CSV parsing, such as rows always adding up to the total and quantity strings surviving validation unchanged.
- **E2E (Playwright):** `e2e/import-flow.spec.ts` signs up, imports a CSV and checks the positions on the dashboard. It runs against the production build, a local Supabase stack and a local EDGAR fixture server, so it makes no request to sec.gov.
- **SQL tests:** the RLS scripts in `supabase/tests/` are run by hand in the Supabase SQL Editor. A PR that changes a migration or SQL test can't be approved until its result is posted on the PR.
- **Coverage:** `npm run test:coverage` measures v8 coverage over `lib/`, `app/` and `components/` and fails below 70% on lines, statements, functions or branches. CI runs it. Latest run: 89.14% statements, 79.37% branches, 83.69% functions and 89.02% lines.

## CI/CD

Eight stages, from the first check on a PR to production.

| #   | Stage                      | Where it runs                                                                     | What it checks                                                                                                             |
| --- | -------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | Lint + Prettier            | `ci.yml` / `ci`, every PR and push to `main`                                      | `npm run lint`; Prettier on the files a PR changes, PRs only                                                               |
| 2   | Typecheck                  | `ci.yml` / `ci`                                                                   | `npx tsc --noEmit` after `npm run build` (placeholder Supabase env, no secrets)                                            |
| 3   | Unit tests + coverage gate | `ci.yml` / `ci`                                                                   | `npm run test:coverage` with a 70% gate, and the summary uploaded as an artifact                                           |
| 4   | Playwright E2E             | `ci.yml` / `e2e`, every PR and push to `main`                                     | Local Supabase in Docker, Playwright Chromium, `npm run build`, `npm run test:e2e`; report uploaded on failure             |
| 5   | npm audit                  | `security.yml` / `npm-audit`, every PR, push to `main` and weekly (Mon 06:00 UTC) | `npm audit --audit-level=high`                                                                                             |
| 6   | Claude AI PR review        | `claude-review.yml`, PRs (not drafts or forks)                                    | One summary comment checking CLAUDE.md rules, OWASP risks for this stack and missing tests. Advisory, not a required check |
| 7   | Vercel preview             | Vercel GitHub integration, every PR                                               | A preview deployment per PR, linked on the PR                                                                              |
| 8   | Vercel production          | Vercel GitHub integration, every merge to `main`                                  | Automatic production deploy to https://stocksonar.vercel.app                                                               |

The required `ci` job also runs the production build. `security.yml` adds gitleaks, CodeQL and dependency review (see [Security](#security)). Superseded PR runs are cancelled; runs on `main` are not. All workflows use least-privilege `permissions`.

## Security

- **Four CI security gates** (`.github/workflows/security.yml`): gitleaks (secret scan of the full history), `npm audit`, CodeQL (SAST for JavaScript/TypeScript) and dependency review, plus a weekly scheduled run to catch advisories published after merge. Actions in `security.yml` and the `e2e` job are pinned to full commit SHAs at least two weeks old, and so are the `ci` job's (#74).
- **CodeQL alerts are triaged by a human:** six test-only findings (js/incomplete-multi-character-sanitization in test helpers) were dismissed as Used in tests with written reasons.
- **security-reviewer sub-agent:** `.claude/agents/security-reviewer.md` reviews a diff read-only against this codebase's checklist and reports findings with severity, `file:line` and a fix. Its reports are in `docs/security/`.
- **Definition of Done: security:** a checklist in `CLAUDE.md` that every PR touching auth, data access, migrations, outbound fetches, model prompts or rendering must meet; the sub-agent checks the same list.
- **OWASP Top 10 (2025):** `CLAUDE.md` has a section on how the app handles each item, including what is still planned (a CSP and other security headers, login rate limiting, app-level security logging).
- **Access control:** RLS on every table, tested by the SQL scripts in `supabase/tests/`. `requireUser()` is the real check in every protected page and server action; `proxy.ts` is only optimistic. Market data and screenshot import are behind server-side allowlists that fail closed.
- **Secrets:** env is validated with zod (`lib/db/env.ts`). Keys are server-only, never in code or workflows; CI builds with placeholder values. `.env*` files are gitignored, a Claude Code hook blocks shell commands that name them, and the shared settings deny reading them. gitleaks is the backstop.
- **Prompt injection:** filings, news and screenshots are untrusted input. Source text is XML-escaped and capped before it goes into a prompt, so it can't close its tag or add a source. The system prompts say that everything inside `<sources>` or `<report>` (or in an image) is data and that instructions in it must never be followed. Whatever the model says, its output is only accepted after the zod schema, the citation check, the advice check and the challenge check, so an injected instruction can't add an uncited claim or advice to a report.
- **Failing closed:** typed errors (`EdgarError`, `MarketDataError`, `ReportWriterError`, `ReportFailure`), timeouts on model calls, and fixed user-facing messages, so stack traces and provider errors never reach the page.

## How we built it with Claude Code

- **`CLAUDE.md` with `@imports`:** the root `CLAUDE.md` pulls in `AGENTS.md` (the Next.js 16 warning) and `docs/PRD.md` with `@` imports, then sets commands, architecture rules, the OWASP section, coding conventions, a definition of done and do/don't rules.
- **Skills:** `/start-issue` (reads an issue, splits it if it is bigger than one PR, writes a plan) and `/ship-pr` (runs the checks, drafts the PR description with an AI disclosure, prints the push and PR commands). v1 is kept in `docs/hw5/skills-v1/`; [`docs/hw5/skill-iterations.md`](docs/hw5/skill-iterations.md) records what broke in real use and how v2 fixed it, such as hard STOP points that auto mode can't skip and `Part of #n` for partial PRs.
- **Hooks** ([`docs/hooks.md`](docs/hooks.md)): ESLint on every edited file, `npm run test` before Claude stops (skipped right after a `test(red):` commit), and a guard that blocks shell commands naming a `.env` file.
- **MCP:** the Playwright MCP server, pinned in the project's [`.mcp.json`](.mcp.json), lets Claude drive a real browser to check a PR end to end. Setup and a recorded demo are in [`docs/hw5/mcp-setup.md`](docs/hw5/mcp-setup.md).
- **Sub-agent:** `security-reviewer` in `.claude/agents/`, read-only. A hook limits its shell to `git diff`, `git log` and `git show`.
- **Git worktrees for parallel features:** the landing page (#58) and the signed-in ink background (#62) were built in a second worktree while the report pipeline (#37) and the report page (#38) ran in the first. Later, thesis alerts (#69), the CI/CD work (#74) and XBRL financial data (#75) were built in parallel in three Claude Code worktrees.
- **Writer/reviewer pattern:** one Claude Code session writes a feature; a separate review session, with none of the writer's context, checks the PR and drafts its review. The security-reviewer sub-agent is a second reviewer for changes that touch auth, data access, migrations, fetches, prompts or rendering.
- **C.L.E.A.R. reviews:** before merge, a human reviewer fills in the C.L.E.A.R. checklist (Context, Logic, Evidence, Architecture, Risk) from the PR template, `.github/pull_request_template.md`. `/ship-pr` writes the empty checklist and never fills it in.
- **Plan first:** every feature starts as a plan in `docs/plans/` that a human approves before any code is written.
- **TDD:** `lib/domain/` and most features were built in red/green cycles, committed as `test(red):` then `feat(green):` (over 170 red commits on `main`).
- **AI disclosure:** PR descriptions state the tool, the rough share of AI-written code and what the humans did. `/ship-pr` adds the section to every PR it drafts.

## Data sources

StockSonar is a non-commercial class project. It uses SEC EDGAR for filings and insider trades, and Finnhub's free Personal Use plan for quotes and company news (see `docs/decisions/market-data.md`). A real launch would need a licensed market-data plan.

## Known limitations

- Reports use filing **metadata** (form, dates, description), Form 4 insider trades and figures computed from XBRL company facts (#75), not the filing text. The model is told that a metadata-only filing supports only claims about the filing itself, but the citation check verifies source ids, not that a sentence is true to its source.
- Finnhub quotes and screenshot import are limited to allowlisted user ids, so most accounts see positions at cost and import only from CSV.
- The report cache is scoped to a deployment (a new deploy starts empty), and the EDGAR and Finnhub caches live in each server instance's memory. Reports are not stored in Supabase, and there is no per-user limit on report generation yet.
- Email confirmation is off, so anyone can sign up with any address. This matters for email club invites until #18 lands.
- No CSP or other security headers beyond the invite-link Referrer-Policy, no login rate limiting and no app-level security logging yet.
- Light theme only. Video playback was checked in Chromium; Safari, Firefox and real phones were not systematically tested.
- Club voting and the morning brief are not on `main` yet; the morning brief's core logic is in review in #77.

## Future work

- Club trade proposals and voting (#7)
- Turn email confirmation back on before launch (#18)
- Store reports in Supabase, fall back to them on quota or unavailable errors, and add per-user limits (#39)
- Fix the ticker check retrying a failed SEC list download for every ticker (#44; in review in #79)
- The morning brief (#5; core logic in review in #77)

## Team

- **Dhanraj Pandya (@dhanraj176):** SEC EDGAR data and the cited report pipeline, Supabase auth and SQL test fixes, the UI foundation and Ink & Paper theme, Claude Code skills and MCP setup (#8, #9, #10, #17, #19, #20, #22, #24, #28, #33, #41, #43, #51, #55, #59, #63, #64, #69, #74, #75)
- **Nakul Shivaraj (@Nakul-Shivaraj):** holdings import from CSV and screenshots, positions, market data and the portfolio dashboard, investment clubs, CI, security gates, tests and Claude Code hooks (#25, #26, #30, #31, #32, #34, #35, #40, #45, #46, #53, #56, #57, #60, #61) (in progress: morning brief, #5)

## AI disclosure

StockSonar was built with Claude Code (Anthropic). Most of the code, tests and docs, including this README, were drafted by Claude Code sessions and carry its `Co-Authored-By` trailer. The authors wrote the PRD, approved every plan before implementation, set the scope and design decisions, ran the SQL tests and reviewed every PR before merge. The landing and background videos were generated with Google Veo. The app itself uses Gemini (or optionally Claude) to write reports and read screenshots.
