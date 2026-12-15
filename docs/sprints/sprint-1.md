# Sprint 1

- **Dates:** 2026-11-24 to 2026-12-02 (agreed in Slack on 2026-11-26; milestone "Sprint 1", due 2026-12-02)
- **Goal:** Ship the foundation (#11–#16) so the user stories can start.

## Planning

Issues in the Sprint 1 milestone (10, all closed). Owner is the issue assignee; estimate and status come from the StockSonar project board (project 2), read on 2026-12-12.

| Issue | Title                                                                     | Owner   | Estimate | Final status | Closed     |
| ----- | ------------------------------------------------------------------------- | ------- | -------- | ------------ | ---------- |
| #11   | Foundation: Supabase project and email auth                               | Dhanraj | 2        | Done         | 2026-11-26 |
| #12   | Foundation: positions table with owner-only RLS                           | Nakul   | 1        | Done         | 2026-11-27 |
| #13   | Foundation: GitHub Actions CI                                             | Nakul   | 1        | Done         | 2026-11-27 |
| #14   | Foundation: EDGAR client                                                  | Dhanraj | 2        | Done         | 2026-11-26 |
| #15   | Foundation: Claude report writer                                          | Dhanraj | 2        | Done         | 2026-11-26 |
| #16   | Foundation: choose a market-data and news provider, then build the client | Nakul   | 2        | Done         | 2026-11-27 |
| #21   | Foundation: free LLM provider for reports (OpenAI-compatible writer)      | Dhanraj | 2        | Done         | 2026-11-26 |
| #23   | Claude Code skills: /start-issue and /ship-pr                             | Dhanraj | 2        | Done         | 2026-12-06 |
| #27   | Fix report-provider.test.ts timeout flake                                 | Dhanraj | 1        | Done         | 2026-11-27 |
| #29   | CI follow-ups from the #26 review                                         | Nakul   | 1        | Done         | 2026-12-02 |

**Planned:** 16 story points across 10 issues (Dhanraj 11, Nakul 5). #21, #23, #27 and #29 were added during the sprint.

#23 stayed open past the sprint: v1 of the skills merged in #24 on 2026-11-27, and v2 closed it in #41 on 2026-12-06.

### Planning evidence

From the Slack DM between Dhanraj and Nakul (times as shown in Dhanraj's Slack; screenshots are in the P3 submission):

- **2026-11-24, 6:16 AM (Nakul):** `sprint-1-issues.md`, with six foundation issues (F1–F6) to unblock stories #1–#7, in the Sprint 1 milestone. They became #11 to #16.
- **2026-11-26, 9:00 AM (Dhanraj):** the plan that proposed the sprint dates (Sprint 1 ends Dec 2, Sprint 2 runs Dec 3–13) and the split of issues between us, with the rubric gaps it covers.

## What shipped

| PR  | What                                                                | Issue           | Merged     |
| --- | ------------------------------------------------------------------- | --------------- | ---------- |
| #8  | Citation checker                                                    | part of #3      | 2026-11-24 |
| #9  | Report pipeline (first version)                                     | part of #3      | 2026-11-24 |
| #17 | Supabase project and email auth (login, signup, dashboard routes)   | #11             | 2026-11-26 |
| #19 | EDGAR client                                                        | #14             | 2026-11-26 |
| #20 | Claude report writer                                                | #15             | 2026-11-26 |
| #22 | Free LLM provider for reports (Gemini)                              | #21             | 2026-11-26 |
| #24 | Claude Code skills v1: /start-issue and /ship-pr                    | part of #23     | 2026-11-27 |
| #25 | Positions table with owner-only RLS                                 | #12             | 2026-11-27 |
| #26 | GitHub Actions CI workflow                                          | #13             | 2026-11-27 |
| #28 | Fix the report-provider.test.ts timeout flake                       | #27             | 2026-11-27 |
| #30 | Finnhub market-data client                                          | #16             | 2026-11-27 |
| #31 | Import holdings from a CSV                                          | part of #1      | 2026-12-02 |
| #32 | Investment clubs with invites and member-only data                  | #6              | 2026-12-02 |
| #33 | Fix SQL tests that never ran; require SQL test runs before approval | follow-up to #6 | 2026-12-02 |
| #34 | CI: cancel superseded runs on PRs only; drop stale CI notes         | #29             | 2026-12-02 |

Before the sprint, #10 (the HW4 write-up) merged on 2026-11-22. #31 and #32 delivered Sprint 2 stories (#1, #6) early.

## Lessons (facts only)

- All 10 milestone issues closed, and two Sprint 2 stories landed early: CSV import (#31, part of #1) and clubs (#32, #6).
- Each foundation PR started from an approved plan in `docs/plans/`.
- The report writer is behind `REPORT_PROVIDER`, so moving from Claude to a free Gemini writer (#22) needed env changes only.
- The market-data decision (`docs/decisions/market-data.md`) was researched and written down before any client code. It includes the Finnhub terms risk that led to the allowlist.
- **CI timeout flake.** Under the full parallel suite, 1 to 4 tests in `lib/agents/report-provider.test.ts` timed out at 5 s on Nakul's Windows machine, and #25 and #26 were opened with a known red test. The cause was a `vi.resetModules()` before every test, which reloaded the module graph inside the test's time budget. #28 loaded the modules once per file instead, and no assertions changed (`docs/plans/report-provider-timeout-flake.md`).
- **Stacked PRs.** #20 was stacked on #19, and #22 on #20. Each base had to merge first, and later PRs needed `origin/main` merged back in.
- **Merge conflicts on shared docs.** #33 and #34 both edited `CLAUDE.md` close together, so whichever merged second needed a manual merge.
- **SQL tests that never ran.** The clubs RLS script's final check could never pass on any database, and the positions script had a delimiter problem. Neither had been run before review. #33 fixed both and added a rule to `CLAUDE.md`'s Definition of done: run every SQL test against the database and post the result on the PR before approval.
- **A Gemini 400 on first contact.** The first live Gemini call returned HTTP 400 because that model doesn't support `reasoning_effort: "minimal"`, so the field was dropped (`docs/plans/free-llm-writer.md`).
- Skills v2 (#41) checks what already exists (a pushed branch, an open PR, a partial issue) before acting.

## Retro

Each of us writes our own. These are opinions, so Claude doesn't draft them.

<!-- An earlier Claude draft of this section included these opinions and suggestions. Reuse or delete them:
- Plan first kept the foundation PRs reviewable.
- Change next sprint: run every SQL test against the database and post the result on the PR before approval.
- Change next sprint: fix a flaky test at its cause, in its own issue, instead of opening PRs on top of a red suite.
- Change next sprint: keep stacks short, and say in the PR body when another open PR touches the same file.
- Change next sprint: make the skills check what already exists (pushed branch, open PR, partial issue) before acting.
-->

### Dhanraj

- **Went well:** auth, the EDGAR client and both AI writers landed early, with plans and red/green tests, which unblocked Nakul.
- **Didn't go well:** I stacked PRs (#20 on #19, #22 on #20), so reviews piled up, and our SQL RLS tests had never actually run.
- **Change next:** smaller independent PRs; run SQL tests before approving.

### Nakul

- **Went well:** plans before code caught problems early, and the foundation PRs stayed small and reviewable.
- **Didn't go well:** our SQL tests merged without ever running, and the timeout flake sat red too long.
- **Change next:** run every SQL test before approval, and fix a flaky test at its cause straight away.

## Standups

Async, in our Slack DM.

Source: Slack DM between Dhanraj and Nakul; times as shown in Dhanraj's Slack. Screenshots are in the P3 submission.

### Dhanraj

| Date       | Time     | What the message says                                                                                                                                                                                                                                                                                                                                              |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-11-26 | 5:52 AM  | F1–F6 created as #11–#16 with estimates and on the board. Supabase project created. #11 in progress: plan done, draft PR #17, email confirmation off with a follow-up issue. Needs: who writes #12's migration; move #1 and #2 to Sprint 2.                                                                                                                        |
| 2026-11-26 | 9:00 AM  | A $0 AI-cost plan: Gemini through developer credits, the Claude writer kept as an option, a free OpenAI-compatible writer. Status: #11 done (PR #17, RLS test passed), #14 done (PR #19, live-tested on SEC data), #15 built (PR #20). Asked for C.L.E.A.R. reviews. Proposed that Sprint 1 ends Dec 2 and Sprint 2 runs Dec 3–13. Listed rubric gaps and a split. |
| 2026-11-26 | 10:39 AM | Sprint 1 foundation done and waiting on review, in order #17 → #19 → #20 → #22. Nakul's #13 can start, #12 after #17, and the #16 provider to choose together. Local setup steps. Decisions needed.                                                                                                                                                                |
| 2026-11-27 | 1:10 PM  | PR #28 (timeout flake fix) ready, with a 3-run Windows test as the acceptance check. #29 assigned to Nakul.                                                                                                                                                                                                                                                        |

### Nakul

| Date       | Time     | What the message says                                                                                                                                                                                                                                                                        |
| ---------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-24 | 6:16 AM  | Shared `sprint-1-issues.md`: six foundation issues (F1–F6) to unblock stories #1–#7, milestone Sprint 1. Plus Supabase setup advice.                                                                                                                                                         |
| 2026-11-26 | 2:12 PM  | Reviewed and approved all open PRs, ready to merge.                                                                                                                                                                                                                                          |
| 2026-11-27 | 12:24 PM | Done: all 5 review items on PR #25 (#12, positions table) fixed; PR #26 up for #13 (CI, passed in 44 s). Next: #16, the market-data provider comparison in `docs/decisions/market-data.md`. Needs: migrations applied and the positions RLS test run; a review of #26 and branch protection. |
| 2026-11-27 | 1:26 PM  | PR #30 for #16 (Finnhub client) up. Emailed Finnhub for written approval; only our two accounts use it meanwhile. All Sprint 1 issues covered.                                                                                                                                               |
