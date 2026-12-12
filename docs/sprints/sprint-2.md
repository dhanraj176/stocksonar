# Sprint 2

- **Dates:** 2026-12-03 to 2026-12-13 (milestone "Sprint 2", due 2026-12-13)
- **Goal:** turn the foundation into the PRD user stories: import, the dashboard, clubs, cited reports with a devil's-advocate review, then the thesis alerts, the morning brief and club voting. Plus the course requirements: UI polish, security gates, hooks, property-based tests, an E2E test in CI and deployment.

<!-- TODO: confirm the start date and the goal wording. The milestone has no description or start date; 2026-12-03 is the day after Sprint 1's due date. -->

## Planning

Issues in the Sprint 2 milestone (18: 9 closed, 9 open). Owner is the issue assignee; estimate and status come from the StockSonar project board (project 2). **Status as of 2026-12-12, one day before the milestone is due.**

| Issue | Title | Owner | Estimate | Status | Closed |
| --- | --- | --- | --- | --- | --- |
| #1 | Import holdings from CSV or screenshot | Nakul | 2 | Done | 2026-12-11 |
| #2 | Portfolio dashboard with value, gain/loss and allocation warnings | Nakul | 1 | Done | 2026-12-04 |
| #3 | Cited bull/bear stock report with devil's-advocate review | Dhanraj | — | In progress | open |
| #4 | Record my investment thesis and get alerted when news weakens it | Dhanraj | 2 | Backlog | open |
| #5 | Morning brief of overnight changes | Nakul | 1 | Backlog | open |
| #6 | Create a club and invite members | Nakul | 1 | Done | 2026-12-02 |
| #7 | Propose and vote on club trades | Dhanraj | 2 | Backlog | open |
| #18 | Turn email confirmation back on before launch | Dhanraj | 1 | Backlog | open |
| #37 | Report pipeline: EDGAR sources, devil's-advocate agent and advice check | Dhanraj | 2 | Done | 2026-12-09 |
| #38 | Report page: /reports/[ticker] and a dashboard ticker form | Dhanraj | 2 | Done | 2026-12-11 |
| #39 | Store reports in Supabase and fall back to them on quota or unavailable errors | unassigned | 2 | Backlog | open |
| #42 | Playwright MCP + .mcp.json (HW5 Part 2) | unassigned (PR by Dhanraj) | — | Done | 2026-12-06 |
| #44 | Ticker check retries a failed SEC list download for every ticker | Nakul | 1 | Backlog | open |
| #48 | Deploy to Vercel: preview per PR + production on merge | Dhanraj | 1 | Backlog | open |
| #49 | UI foundation: shared layout, navigation and consistent styling | Dhanraj | — | Done | 2026-12-09 |
| #50 | EDGAR XBRL company facts as computed report sources | unassigned | 2 | Backlog | open |
| #52 | Clubs pages read the clock while prerendering (Cache Components error) | Nakul | 1 | Done | 2026-12-11 |
| #54 | Playwright E2E test in CI | Nakul | — | Done | 2026-12-11 |

**Estimated:** 21 points on the 14 issues that have an estimate; 6 of those issues, worth 9 points, are done (#1, #2, #6, #37, #38, #52). #37 and #38 are sub-issues of #3, and #39 was created with them on 2026-12-04 but is not linked as a sub-issue. #6 was closed by #32 on Sprint 1's last day.

<!-- TODO: state the unit of the Estimate field, and update the statuses after the sprint ends on 2026-12-13. #4 shows Backlog on the board although work on it has started on a feature branch; #3 shows In progress although both of its finished sub-issues (#37, #38) are merged. -->

Done during the sprint without a milestone: #36 (CSV ticker check called Finnhub outside the allowlist, Nakul), #58 (landing page and login hero) and #62 (blurred ink background and summary row). Opened without a milestone: #65 (Dependabot updates), #66 (complete CI/CD) and #67 (these docs).

## What shipped

| PR | What | Issue | Merged |
| --- | --- | --- | --- |
| #35 | Portfolio dashboard | #2 | 2026-12-04 |
| #41 | Skills v2: /start-issue and /ship-pr | #23 | 2026-12-06 |
| #43 | Playwright MCP with a project `.mcp.json` | #42 | 2026-12-06 |
| #40 | Check import tickers against EDGAR companies and funds, drop Finnhub | #36 | 2026-12-06 |
| #45 | Show the chosen file's name in the import preview | part of #1 | 2026-12-06 |
| #51 | UI foundation: shared layout, navigation and the Ink & Paper theme | #49 | 2026-12-09 |
| #55 | Report pipeline: EDGAR sources, devil's-advocate agent and advice check | #37 | 2026-12-09 |
| #59 | Landing page and login hero with ink video | #58 | 2026-12-10 |
| #63 | Report page: `/reports/[ticker]` and a dashboard ticker form | #38 | 2026-12-11 |
| #64 | Blurred ink background and summary row in the signed-in app | #62 | 2026-12-11 |
| #53 | Render clubs pages at request time with `connection()` | #52 | 2026-12-11 |
| #56 | Security gates (npm audit, gitleaks, CodeQL, dependency review), npm audit fix, OWASP Top 10 in `CLAUDE.md` | — | 2026-12-11 |
| #60 | fast-check property tests for money, portfolio and quantities | — | 2026-12-11 |
| #61 | A Playwright E2E test and an E2E CI job | #54 | 2026-12-11 |
| #57 | Lint, test-on-stop and env-guard Claude Code hooks | — | 2026-12-11 |
| #46 | Import holdings from a screenshot | #1 | 2026-12-11 |

## Retro

### Went well

- The report feature works end to end: EDGAR sources, the writer, the schema, citation and advice checks, the devil's advocate and its challenge check (#55), and a page with fixed error text and a disclaimer (#63).
- **Cycle 0 caught a framework surprise before any code depended on it.** The #38 plan started with a spike: an error thrown from a `"use cache"` function comes back with its `digest` but loses its class and message. Report failures were designed to carry their code in the digest, and that held in dev and production (`docs/plans/report-page.md`).
- **Parallel work in git worktrees:** #58 and #62 were built in a second worktree while #37 and #38 ran in the first.
- **A separate review session catches real problems.** The #35 review found that the CSV ticker check called Finnhub for users outside the allowlist (#36), and the #49 screenshots surfaced the clubs prerender error (#52).
- The course requirements all landed: security gates (#56), hooks (#57), property-based tests (#60) and an E2E job running against a local Supabase in CI (#61).

### Didn't go well

- **Gemini schema 400.** Screenshot import sends a strict JSON schema to Gemini, which rejected `maxItems` and `maxLength` with HTTP 400 ("too many states"). The fix strips those keys from the schema sent to Gemini and keeps zod enforcing the limits on the reply.
- **Stacked PRs and merge conflicts.** #59 was stacked on #51, #64 on #59 and #63 on #55. Eight PRs then merged within about 26 minutes on 2026-12-11 (#63, #64, #53, #56, #60, #61, #57, #46), so #46, #57 and #64 each needed `origin/main` merged in, and #46's new "Preview screenshot" button broke the E2E test's `Preview` selector from #61 (fixed in `2920232`).
- **The Safari dark-mode false alarm.** During the #59 review, Dhanraj checked the Vercel preview on his Mac and a dark-mode problem in Safari was reported. Ink & Paper is light-only, and a guard test already fails if `app/globals.css` gains a dark-mode rule. The investigation found nothing to fix in the app, and the guard test was kept.
  <!-- TODO: add what the Safari report actually turned out to be (device setting, cached build, extension?). -->
- **Hooks slowed turns down.** After #57, every edit runs ESLint on the edited file and every stop runs the full test suite (documented as about 2 s in `docs/hooks.md`, and it grows with the suite).
  <!-- TODO: add a measured number if you have one, and say whether either of you turned hooks off locally. -->
- **Stories left open:** thesis alerts (#4), the morning brief (#5) and club voting (#7) were not finished, and deployment (#48) and email confirmation (#18) are still open one day before the milestone is due.

### Change next

- Merge smaller PRs as soon as they're approved instead of batching them at the end, and keep stacks to one level.
- After merging `main` into a branch, run the E2E test as well as the unit tests.
- Before building on a provider feature (strict schemas, reasoning settings), make one live smoke call to check the provider accepts it.
- Reproduce a bug report in the named browser and device before changing code.
- Measure the hooks' cost per turn and scope the Stop hook if it gets slow.
- Finish deployment (#48) before adding features, so every PR gets a preview.

## Standups

Async, in our Slack DM. To be filled in by each of us.

### Dhanraj

| Date | Yesterday | Today | Blockers |
| --- | --- | --- | --- |
| <!-- TODO --> | | | |
| <!-- TODO --> | | | |
| <!-- TODO --> | | | |

### Nakul

| Date | Yesterday | Today | Blockers |
| --- | --- | --- | --- |
| <!-- TODO --> | | | |
| <!-- TODO --> | | | |
| <!-- TODO --> | | | |
