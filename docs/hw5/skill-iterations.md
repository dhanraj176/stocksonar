# Skill iterations: /start-issue and /ship-pr (#23)

v1 is kept unchanged in [`skills-v1/`](skills-v1/) and tagged `skills-v1` (the merge commit of PR #24). v2 is the live `.claude/skills/start-issue/SKILL.md`. `/ship-pr` is at v4 (see [v2 → v3](#v2--v3-ship-pr-formats-changed-files-66) and [v3 → v4](#v3--v4-ship-pr-writes-the-clear-review-checklist-66) below).

## v1 → v2 in three lines
1. v1 assumed a fresh start: nothing pushed, no PR yet, a plan on file, one PR per issue. v2 checks what already exists and adapts.
2. v1 treated "ask first" as a suggestion, and auto mode ran past it. v2 makes branch creation, issue creation, board moves and `gh pr ready` hard STOPs that wait for `yes`.
3. v1 kept state only in the session and hard-coded choices (`feat/`, `Closes`, In review). v2 saves drafts to gitignored files and takes these choices from labels, the user's answer and the board's actual status.

## Findings

| Finding | Evidence (PR, issue or date) | v2 change | Why |
|---|---|---|---|
| `/ship-pr` always wrote `Closes #n`, even for a PR that did only part of the issue | PR #24 did part of #23 and had to say `Part of #23` | `/ship-pr` asks whether the PR completes the issue and uses `Closes #n` only on yes, otherwise `Part of #n`. `/start-issue` prints `Part of #n` in its `gh pr create` | `Closes` closes the issue on merge, so a partial PR would close unfinished work |
| Both skills assumed nothing had been pushed | PR #24 already had a draft PR when `/ship-pr 23` ran; `/start-issue` printed `gh pr create` for #27 although PR #28 existed | Both check the remote branch (`git ls-remote` / `git fetch`) and the PR (`gh pr list --head <branch>`), and skip the push, `gh pr create` and `gh pr ready` steps that are already done | Printing commands for work that exists confuses the user and can create a duplicate PR |
| `/ship-pr` expected a plan in `docs/plans/` | #23 had no plan | The plan is optional. Without one, the description is summarized from the commits and the issue | Small chores and docs work don't need a plan, and the skill shouldn't fail or invent one |
| The PR description lived only in the session | A `/clear` lost the PR #24 draft | The draft is saved to `.claude/drafts/pr-<branch>.md` (gitignored, checked with `git check-ignore`) before it's shown, and reused if it exists. Sub-issue drafts get the same treatment | Session context is temporary; the file survives a `/clear` and isn't committed by accident |
| `/ship-pr` moved the issue to In review even for partial PRs, and the board automation moves it too | #23 for PR #24; #1 sat in In review on 2026-12-03 | After `gh pr ready`, `/ship-pr` reads the board status. A partial PR's issue goes back to In progress; a complete one goes to In review; no change if it already matches | The board should show the real state, and the automation can't tell partial from complete |
| `/start-issue` always used `feat/` | Bug fix #27 got `feat/report-provider-timeout-flake` | Prefix from the labels, first match wins: `bug` → `fix/`, `documentation`/`docs` → `docs/`, `chore`/`foundation` → `chore/`, else `feat/` | Branch names should match the conventional-commit type; `bug` wins over `foundation` (#27 has both) |
| In auto mode the "ask first" steps ran without asking | `/start-issue 3` created the branch and moved the card without a yes | Branch creation, issue creation, board moves and `gh pr ready` are STOP points: end the turn and wait for `yes`. Each skill says auto mode doesn't remove them | These actions are visible to the team or hard to undo, so they need explicit consent whatever the permission mode |
| Large issues were planned as one PR | `/start-issue 3` needed splitting into sub-issues | `/start-issue` judges size from the acceptance criteria. If it's more than one PR, it shows sub-issue drafts first (STOP), creates and links them on yes, and stops before planning | Planning an oversized issue wastes the plan and produces an unreviewable PR |
| The plan proposed a rebase | `/start-issue 3` plan | Rule in both skills: merge `origin/main` into the branch, never rebase or force-push | Rebasing a pushed branch rewrites shared history and needs a force-push, which humans own |

The `/ship-pr` frontmatter description was updated to match v2: it moves the issue to In review only when the PR completes it, and keeps a partial PR's issue in In progress. The rest of the frontmatter is unchanged.

Unchanged on purpose: the never push / never merge / never read `.env*` rules (with the `.env.example` exception), and the empty C.L.E.A.R. review section, whose letters are still to be defined.

## v2 → v3: `/ship-pr` formats changed files (#66)

Only `/ship-pr` changes; `/start-issue` stays at v2.

| Finding | Evidence (PR, issue or date) | v3 change | Why |
|---|---|---|---|
| CI now fails a PR whose changed files aren't Prettier-formatted, and `/ship-pr` had no formatting step | #66 adds the `Prettier (changed files)` step to the `ci` job, 2026-12-12 | Step 1 runs `npm run format:changed` before test, lint, tsc and build. If it rewrites files, the skill lists them, asks the user to review and commit, and stops. `Bash(npm run format:changed)` is added to `allowed-tools`, and the description mentions the step | Formatting before the checks means the checks run on the code that will be pushed, and the PR doesn't go red on formatting alone |
| A whole-repo reformat would conflict with in-progress work | #4 and #5 were in progress on 2026-12-12 | `format:changed` touches only files changed since the merge base with `origin/main`, never the whole repo | A repo-wide reformat is a separate follow-up issue, for after #4 and #5 merge |

Unchanged on purpose: the skill still never commits for the user. Formatted files go through the same "uncommitted changes" check as any other edit.

## v3 → v4: `/ship-pr` writes the C.L.E.A.R. review checklist (#66)

Only `/ship-pr` changes; `/start-issue` stays at v2.

| Finding | Evidence (PR, issue or date) | v4 change | Why |
|---|---|---|---|
| The rubric requires a C.L.E.A.R. review on every PR, but the skill wrote only an empty heading, because the letters weren't defined yet | v2 and v3 left the section as `_To be completed by the reviewer._`; letters confirmed from the Week 11 lecture on 2026-12-12: Context, Logic, Evidence, Architecture, Risk | The draft's `## C.L.E.A.R. review (reviewer fills in)` section has five unticked boxes, one per letter, each with its criterion and a notes line marked `_reviewer fills in_`. The text is copied from the new `.github/pull_request_template.md`, so PRs opened by hand and by the skill get the same checklist. The description mentions the checklist | C.L.E.A.R. is the human review step before merge in the writer/reviewer pattern. Giving the reviewer the five criteria makes the review concrete and checkable, and keeping one source (the template) stops the two from drifting |
| The writer must not review its own work | Writer/reviewer pattern (Week 11) | The skill never ticks a box or writes a note, in the draft or on the PR | A review filled in by the agent that wrote the PR isn't a human review |

CLAUDE.md's Definition of done now says every PR gets a human C.L.E.A.R. review before merge, pointing to the PR template.
