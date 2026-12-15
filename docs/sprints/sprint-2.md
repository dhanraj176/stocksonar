# Sprint 2

- **Milestone:** "Sprint 2" (milestone 2), created 2026-11-22, due 2026-12-13. GitHub stores no start date and no description for it.
- **Dates:** 2026-12-03 to 2026-12-13 (agreed in Slack on 2026-11-26).
- **Goal:** Ship the core stories (#1, #2, #3, #4, #6) and the P3 production work: deploy, CI/CD, security gates, hooks, E2E.

## Planning

Issues in the Sprint 2 milestone: 18 (14 closed, 4 open). **As of 2026-12-15, two days after the milestone's due date (2026-12-13).** #4, #5, #44 and #50 closed on 2026-12-15, after the due date. Assignee, estimate and status come from GitHub and the StockSonar board (project 2). "PR" is the PR that closed the issue.

| Issue | Title                                                                          | Assignee   | Estimate | Status      | PR                                                                                                                   | Closed     |
| ----- | ------------------------------------------------------------------------------ | ---------- | -------- | ----------- | -------------------------------------------------------------------------------------------------------------------- | ---------- |
| #1    | Import holdings from CSV or screenshot                                         | Nakul      | 2        | Done        | #46 (Nakul), merged 2026-12-11; earlier parts #31 (2026-12-02) and #45 (2026-12-06)                                  | 2026-12-11 |
| #2    | Portfolio dashboard with value, gain/loss and allocation warnings              | Nakul      | 1        | Done        | #35 (Nakul), merged 2026-12-04                                                                                       | 2026-12-04 |
| #3    | Cited bull/bear stock report with devil's-advocate review                      | Dhanraj    | —        | In progress | No closing PR. Its sub-issues closed through #55 (#37) and #63 (#38)                                                 | open       |
| #4    | Record my investment thesis and get alerted when news weakens it               | Dhanraj    | 2        | Done        | #69 (Dhanraj), merged 2026-12-15                                                                                     | 2026-12-15 |
| #5    | Morning brief of overnight changes                                             | Nakul      | 1        | Done        | Logic shipped in #77 (Nakul), merged 2026-12-15; the /brief page is future work (#80). Closed by hand, no closing PR | 2026-12-15 |
| #6    | Create a club and invite members                                               | Nakul      | 1        | Done        | #32 (Nakul), merged 2026-12-02                                                                                       | 2026-12-02 |
| #7    | Propose and vote on club trades                                                | Dhanraj    | 2        | Backlog     | none                                                                                                                 | open       |
| #18   | Turn email confirmation back on before launch                                  | Dhanraj    | 1        | Backlog     | none                                                                                                                 | open       |
| #37   | Report pipeline: EDGAR sources, devil's-advocate agent and advice check        | Dhanraj    | 2        | Done        | #55 (Dhanraj), merged 2026-12-09                                                                                     | 2026-12-09 |
| #38   | Report page: /reports/[ticker] and a dashboard ticker form                     | Dhanraj    | 2        | Done        | #63 (Dhanraj), merged 2026-12-11                                                                                     | 2026-12-11 |
| #39   | Store reports in Supabase and fall back to them on quota or unavailable errors | unassigned | 2        | Backlog     | none                                                                                                                 | open       |
| #42   | Playwright MCP + .mcp.json (HW5 Part 2)                                        | unassigned | —        | Done        | #43 (Dhanraj), merged 2026-12-06                                                                                     | 2026-12-06 |
| #44   | Ticker check retries a failed SEC list download for every ticker               | Nakul      | 1        | Done        | #79 (Nakul), merged 2026-12-15                                                                                       | 2026-12-15 |
| #48   | Deploy to Vercel: preview per PR + production on merge                         | Dhanraj    | 1        | Done        | No PR: set up through the Vercel GitHub integration, closed with a comment                                           | 2026-12-12 |
| #49   | UI foundation: shared layout, navigation and consistent styling                | Dhanraj    | —        | Done        | #51 (Dhanraj), merged 2026-12-09                                                                                     | 2026-12-09 |
| #50   | EDGAR XBRL company facts as computed report sources                            | unassigned | 2        | Done        | #75 (Dhanraj), merged 2026-12-15                                                                                     | 2026-12-15 |
| #52   | Clubs pages read the clock while prerendering (Cache Components error)         | Nakul      | 1        | Done        | #53 (Nakul), merged 2026-12-11                                                                                       | 2026-12-11 |
| #54   | Playwright E2E test in CI                                                      | Nakul      | —        | Done        | #61 (Nakul), merged 2026-12-11                                                                                       | 2026-12-11 |

**Estimates:** 21 story points on the 14 issues that have one. 11 of them, worth 16 points, are done (#1, #2, #4, #5, #6, #37, #38, #44, #48, #50, #52); #4 and #50 (2 points each) and #5 and #44 (1 point each) were finished on 2026-12-15, after the due date. #37 and #38 are sub-issues of #3. #39 was created with them on 2026-12-04 but isn't linked as a sub-issue. #6 was closed by #32 on Sprint 1's last day.

Done during the sprint without a milestone: #36 (CSV ticker check called Finnhub outside the allowlist, Nakul), #58 (landing page and login hero) and #62 (blurred ink background and summary row). Opened without a milestone: #65 (Dependabot updates, 2026-12-10), then on 2026-12-12 #66 (complete CI/CD), #67 (these docs), #68 (whole-repo Prettier reformat after #4 and #5 merge) and #70, #71 and #72 (findings from the security-reviewer's report-page review). As of 2026-12-15: #66 (by #74), #67 (by #73) and #71 (by #75) are closed, and #65 was closed by hand, all on 2026-12-15; #68, #70 and #72 are open.

### Planning evidence

From the Slack DM between Dhanraj and Nakul (times as shown in Dhanraj's Slack; screenshots are in the P3 submission):

- **2026-12-08, 5:02 AM (Nakul):** a rubric check against our state (risks, what we have) and a proposed split of the remaining work.
- **2026-12-12, 2:36 AM:** a scope cut: #4 as an MVP, and #7, #18 and #44 proposed for future work.

## What shipped

PRs merged during the sprint (2026-12-03 to 2026-12-13), then the six merged on 2026-12-15, after the due date. The four PRs merged on 2026-12-02 (#31, #32, #33, #34) are in Sprint 1.

| PR  | What                                                                                                        | Author  | Issue      | Merged     |
| --- | ----------------------------------------------------------------------------------------------------------- | ------- | ---------- | ---------- |
| #35 | Portfolio dashboard                                                                                         | Nakul   | #2         | 2026-12-04 |
| #41 | Skills v2: /start-issue and /ship-pr                                                                        | Dhanraj | #23        | 2026-12-06 |
| #43 | Playwright MCP with a project `.mcp.json`                                                                   | Dhanraj | #42        | 2026-12-06 |
| #40 | Check import tickers against EDGAR companies and funds, drop Finnhub                                        | Nakul   | #36        | 2026-12-06 |
| #45 | Show the chosen file's name in the import preview                                                           | Nakul   | part of #1 | 2026-12-06 |
| #51 | UI foundation: shared layout, navigation and the Ink & Paper theme                                          | Dhanraj | #49        | 2026-12-09 |
| #55 | Report pipeline: EDGAR sources, devil's-advocate agent and advice check                                     | Dhanraj | #37        | 2026-12-09 |
| #59 | Landing page and login hero with ink video                                                                  | Dhanraj | #58        | 2026-12-10 |
| #63 | Report page: `/reports/[ticker]` and a dashboard ticker form                                                | Dhanraj | #38        | 2026-12-11 |
| #64 | Blurred ink background and summary row in the signed-in app                                                 | Dhanraj | #62        | 2026-12-11 |
| #53 | Render clubs pages at request time with `connection()`                                                      | Nakul   | #52        | 2026-12-11 |
| #56 | Security gates (npm audit, gitleaks, CodeQL, dependency review), npm audit fix, OWASP Top 10 in `CLAUDE.md` | Nakul   | —          | 2026-12-11 |
| #60 | fast-check property tests for money, portfolio and quantities                                               | Nakul   | —          | 2026-12-11 |
| #61 | A Playwright E2E test and an E2E CI job                                                                     | Nakul   | #54        | 2026-12-11 |
| #57 | Lint, test-on-stop and env-guard Claude Code hooks                                                          | Nakul   | —          | 2026-12-11 |
| #46 | Import holdings from a screenshot                                                                           | Nakul   | #1         | 2026-12-11 |
| #74 | Complete CI/CD: coverage gate, Prettier, Claude PR review, security sub-agent                               | Dhanraj | #66        | 2026-12-15 |
| #75 | EDGAR XBRL company facts as computed report sources (also closed #71)                                       | Dhanraj | #50        | 2026-12-15 |
| #69 | Record my investment thesis and get alerted when news weakens it                                            | Dhanraj | #4         | 2026-12-15 |
| #73 | P3 docs: README with architecture, sprint docs, blog draft                                                  | Dhanraj | #67        | 2026-12-15 |
| #77 | Morning brief core logic and event gathering                                                                | Nakul   | part of #5 | 2026-12-15 |
| #79 | Stop retrying a failed SEC ticker list for every ticker                                                     | Nakul   | #44        | 2026-12-15 |

## Process changes

- **C.L.E.A.R. reviews, adopted 2026-12-12:** a new `.github/pull_request_template.md` with a C.L.E.A.R. checklist (Context, Logic, Evidence, Architecture, Risk) that the human reviewer fills in before merge. `/ship-pr` v4 writes the same empty checklist and never fills it in, and CLAUDE.md's Definition of done requires the review. All three are in #74 (commit `63fff79`), so they take effect when it merges.
- **Human CodeQL triage:** six `js/incomplete-multi-character-sanitization` alerts were dismissed on 2026-12-12 as "Used in tests", each with a written reason. #1 to #4 are in `app/page.test.tsx` (two), `app/reports/disclaimer.test.tsx` and `app/reports/[ticker]/report-view.test.tsx`. #5 and #6 came from PR #69: `app/dashboard/thesis-alert-notice.test.tsx` and `app/reports/[ticker]/thesis-result.test.tsx`.
- **security-reviewer sub-agent (#74):** `.claude/agents/security-reviewer.md` reviews a diff read-only, and a hook limits its shell to `git diff`, `git log` and `git show`. It has two reports in `docs/security/`:
  - the report page (#63): 1 Medium and 2 Low, opened as #70, #71 and #72;
  - the theses migration on `feat/thesis-alerts`: 1 High and 1 Medium among others. Its Outcome section says both were fixed on that branch.
- **Worktrees for parallel features:** #69, #74 and #75 were built in parallel in three Claude Code worktrees. Earlier in the sprint, #58 and #62 were built in a second worktree while #37 and #38 ran in the first.

## Lessons (facts only)

- **Clock reads during prerender with Cache Components.** `Date.now()` or `new Date()` read while Next.js prerenders a route is reported as an error.
  - Clubs (#52, found while taking the #49 screenshots): fixed in #53 with `await connection()`, merged 2026-12-11. The dashboard had hit the same pattern in #35 (commit `3a68fd3`).
  - The thesis section on `/reports/[ticker]` (#69): fixed with `await connection()` in `ThesisSection` (`550c9e8` red, `a527daa` green), and checked after a dev server restart.
- **A stale dev server served old CSS (2026-12-10 to 2026-12-12).** After the Ink & Paper theme work (#59, #64), Safari showed black pages on localhost. A dev server started before the theme was still serving the old default dark CSS, and restarting it fixed the problem. No extension was involved: the only one installed was Rakuten. This was also the Safari dark-mode report mentioned on #59. Ink & Paper is light-only, a guard test fails if `app/globals.css` gains a dark-mode rule, and nothing in the app needed to change.
- **Testing the wrong worktree (2026-12-12).** While #75 was being checked live, the dev server on port 3002 had been started from the #69 worktree. So the report had no financial data, which looked like a regression. Tab 3 traced it to the wrong folder and added a warning, logged on the server, when a report has no company-facts sources (`bf60f03` red, `b91a2c2` green, on `feat/xbrl-facts`).
- **CodeQL flags test-only tag strippers.** Test helpers that strip tags from `renderToStaticMarkup` output of our own components, with fixed fixtures, match `js/incomplete-multi-character-sanitization`. Six alerts came from these helpers (see Process changes).
- **Gemini schema 400.** Screenshot import sent a strict JSON schema to Gemini, which rejected `maxItems` and `maxLength` with HTTP 400 ("too many states"). The fix strips those keys from the schema sent to Gemini and keeps zod enforcing the limits on the reply.
- **Stacked PRs and a batch of merges.** #59 was stacked on #51, #64 on #59, and #63 on #55. Eight PRs merged within about 26 minutes on 2026-12-11 (#63, #64, #53, #56, #60, #61, #57, #46). #46, #57 and #64 each needed `origin/main` merged in. #46's new "Preview screenshot" button broke the `Preview` selector in #61's E2E test (fixed in `2920232`).
- **`"use cache"` errors keep only the digest.** The #38 plan started with a spike: an error thrown from a `"use cache"` function comes back with its `digest` but loses its class and message. So report failures carry their code in the digest, and that worked in dev and production (`docs/plans/report-page.md`).
- **Separate review sessions found bugs.** The #35 review found that the CSV ticker check called Finnhub for users outside the allowlist (#36). The #49 screenshots showed the clubs prerender error (#52).
- **Hooks run on every turn.** Since #57, every edit runs ESLint on the edited file and every stop runs the full unit test suite (`docs/hooks.md` gives about 2 s, and the time grows with the suite).

## Retro

Each of us writes our own. These are opinions, so Claude doesn't draft them.

<!-- An earlier Claude draft of this section had these suggestions under "Change next". Reuse or delete them:
- Merge smaller PRs as soon as they're approved instead of batching them at the end, and keep stacks to one level.
- After merging `main` into a branch, run the E2E test as well as the unit tests.
- Before building on a provider feature (strict schemas, reasoning settings), make one live smoke call to check the provider accepts it.
- Reproduce a bug report in the named browser and device before changing code.
- Measure the hooks' cost per turn and scope the Stop hook if it gets slow.
- Finish deployment (#48) before adding features, so every PR gets a preview.
-->

### Dhanraj

- **What went well:** three features in parallel worktrees (#69, #74, #75), full CI/CD with the Claude review, and C.L.E.A.R. reviews that caught real bugs (#77).
- **What didn't go well:** we found the full rubric late, so 8 PRs merged in under an hour on Dec 12, and I once tested from the wrong worktree.
- **What I'll change:** read the rubric on day one; check folder, branch and port before live tests.

### Nakul

- **What went well:** CI, security gates, hooks, E2E and property tests all landed, and C.L.E.A.R. reviews caught real bugs (Finnhub outside the allowlist, the brief starvation).
- **What didn't go well:** we found the full rubric late, so a lot landed in the last days in one big batch of merges.
- **What I'll change:** read the whole rubric on day one, and merge smaller PRs sooner instead of stacking them.

## Standups

Async, in our Slack DM.

Source: Slack DM between Dhanraj and Nakul; times as shown in Dhanraj's Slack. Screenshots are in the P3 submission.

### Dhanraj

| Date       | Time     | What the message says                                                                                                                                                                                                           |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-03 | 8:04 AM  | Reviewed #35: replayed the red commits, and the cents math checks out. Asked for `await connection()` in `Portfolio`. Opened an issue about the CSV ticker check calling Finnhub for all users, suggesting EDGAR's ticker list. |
| 2026-12-09 | 8:50 AM  | Vercel set up (#48): live at stocksonar.vercel.app, a preview per PR, production on merge, env vars set, screenshot import off in production, Supabase Auth URLs updated. Tested login, CSV import and the dashboard live.      |
| 2026-12-10 | 10:30 AM | PR #59 (landing page and ink video panels) ready for review. Starting #38 (report page).                                                                                                                                        |
| 2026-12-12 | 2:15 AM  | All 8 PRs merged (#63, #64, #53, #56, #60, #61, #57, #46). `main` green with 1,325 tests. The 4 security jobs are now required. Fixed the E2E selector on #46.                                                                  |

### Nakul

| Date       | Time     | What the message says                                                                                                                                                                                                                               |
| ---------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-03 | 4:27 AM  | #33 merged. Asked for reviews of #34 (CI concurrency fix, stale docs, the Windows `$$` rule) and #35 (dashboard, tested by hand). The Test Club invite flow worked across both laptops (result on #32).                                             |
| 2026-12-08 | 5:02 AM  | A rubric check against our state: risks (not deployed, C.L.E.A.R. letters unknown, no hooks, sub-agents or worktrees yet), what we have, and a proposed split.                                                                                      |
| 2026-12-09 | 12:55 PM | Hooks PR #57 up (lint, tests on stop, `.env` guard). Opened #54 for E2E with EDGAR stubbed. Waiting on Dhanraj for the #46 re-test, the #53 dev check and #56's dependency-graph setting.                                                           |
| 2026-12-10 | 2:29 AM  | Done: #36 and #45 merged; #46 fixed; #53, #56, #57, #60 and #61 up; reviewed and merged #51 and #55. Next: README diagram, reflection, #5 once #4 lands. Blocked: reviews on #46, #53, #56, #57, #60 and #61; the dependency-graph setting for #56. |
