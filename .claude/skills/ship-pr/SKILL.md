---
name: ship-pr
description: Ships the current branch's PR for an issue. Formats the branch's changed files with Prettier (format:changed), then runs test, lint, tsc and build and stops on any failure, checks no .env files are staged, detects an already pushed branch or existing PR, saves the PR description to a gitignored draft file (with an AI disclosure and a C.L.E.A.R. review checklist the reviewer fills in), asks whether the PR completes the issue (Closes #n) or only part of it (Part of #n), and prints only the push and PR commands still needed. After the user confirms, it updates the PR body, then waits for a yes before marking the PR ready and requesting review from Nakul-Shivaraj, and again before any board move. The issue moves to In review only when the PR completes it; a partial PR's issue is kept or set back to In progress. Use when the user runs /ship-pr <issue-number>.
argument-hint: "[issue-number]"
disable-model-invocation: true
allowed-tools: Bash(npm run format:changed) Bash(npm run test) Bash(npm run lint) Bash(npx tsc --noEmit) Bash(npm run build) Bash(git status *) Bash(git diff *) Bash(git log *) Bash(git rev-parse *) Bash(git branch --show-current) Bash(gh issue view *) Bash(gh pr view *) Bash(gh pr list *) Bash(gh project field-list *) Bash(gh project item-list *) Bash(gh project view *)
---

# /ship-pr $ARGUMENTS

Version: v4

Ship the PR for issue #$0 in the StockSonar repo (dhanraj176/stocksonar), from the current branch. Do the steps in order and stop wherever a step says to.

## Rules

- Never push, never merge a PR (`git push`, `gh pr merge`). The user pushes and merges.
- Never read `.env*` files: no Read, `cat`, `grep`, `source` or similar. The one exception is `.env.example`, the committed template of variable names. Checking file _names_ (step 2) is fine.
- Don't change code to make a check pass. Report the failure and stop.
- Report results faithfully. If something was skipped or failed, say so.
- If the branch needs changes from main, merge `origin/main` into it (`git fetch origin`, then `git merge origin/main`). Never rebase, and never suggest a rebase or a force-push.

## STOP points

Some steps are marked **STOP**. At a STOP:

1. Show exactly what you are about to do: the commands and what they change.
2. End your turn. Run nothing else.
3. Go on only if the user's next message is `yes`. Anything else (silence, a question, "looks good, but…") is not a yes: answer it and ask again.

Auto mode does not remove these stops. In auto mode or any other permission mode, a STOP still ends the turn and waits for `yes`. The STOP actions are: `gh pr ready`, and moving a card on the board.

## 1. Checks

- If `$0` isn't a number, ask for the issue number and stop.
- Run `git branch --show-current`. If it's `main`, stop.
- Run `npm run format:changed` first. It runs Prettier only on the files this branch changes (never the whole repo) and CI fails a PR whose changed files aren't formatted. If it rewrites any file, list the files from `git status --porcelain`, ask the user to review and commit them, and stop. Don't commit them yourself.
- Then run each of these, with output:
  - `npm run test`
  - `npm run lint`
  - `npx tsc --noEmit`
  - `npm run build`
- If any fails, stop. Show the failing command and the relevant output, and do nothing else.
- Record the test count from the test output (e.g. "345 tests in 23 files").

## 2. Nothing secret going out

- Run `git status --porcelain`. If there are uncommitted or untracked changes (ignored files don't count), list them and ask whether to continue. Don't commit them yourself.
- Staged `.env` files: run `git diff --cached --name-only`.
- `.env` files committed on the branch: run `git diff --name-only <base>...HEAD`, where `<base>` is the PR's base branch, or `origin/main` if there's no PR yet.
- If either lists a path matching `(^|/)\.env` other than `.env.example`, stop and tell the user. Only check names; never open those files.

## 3. What already exists

Don't assume nothing has been pushed. Check:

- **PR:** `gh pr list --head <branch> --state all --json number,state,isDraft,baseRefName,url`. If the PR is merged or closed, say so and stop.
- **Remote branch:** `git fetch origin <branch>` (if it fails, the branch isn't pushed), then compare `git rev-parse HEAD` with `git rev-parse origin/<branch>`. The result is one of: not pushed, pushed and up to date, or local commits not yet pushed.
- Remember the result. Later steps skip what's already done: no push command if it's up to date, no `gh pr create` if a PR exists, no `gh pr ready` if the PR isn't a draft.

## 4. Draft the description

The draft lives in a file, never only in the session, so a `/clear` can't lose it.

- File: `.claude/drafts/pr-<branch with / replaced by ->.md` (gitignored; check with `git check-ignore <file>`, and stop if it isn't ignored).
- **If the file exists**, read it, tell the user it's being reused, and update it (test count, new commits, the user's earlier corrections) instead of starting over.
- **Otherwise** read the issue (`gh issue view $0`), the branch's commits (`git log <base>..HEAD`) and the diff stat. A plan in `docs/plans/` is optional: if one belongs to this branch (same slug, or it mentions #$0), use it. If there's none, summarize from the commits and the issue, and don't mention a missing plan as a problem.
- Write the file with these sections:
  - **## Summary**: what the PR adds and why, in a few bullets.
  - **## How to test**: the exact commands, plus any manual or live steps.
  - **Test count**: the number from step 1.
  - **## Known gaps**: what isn't done or isn't verified, honestly. For a partial PR, list the parts of the issue it leaves for later.
  - **## AI disclosure**:
    - Tool: Claude Code.
    - Model: the model this session runs on, with its exact ID.
    - Rough % of the diff AI-generated: estimate it from the commits with an AI Co-Authored-By trailer and from this session.
    - What was human-reviewed: propose this, for the user to confirm.
  - **## C.L.E.A.R. review (reviewer fills in)**: the human review before merge, with the same five boxes as `.github/pull_request_template.md`. Five unticked boxes, each followed by a notes line marked for the reviewer:

    ```
    - [ ] **Context:** fits the existing codebase and conventions; reuses existing helpers instead of rewriting them
      - Notes: _reviewer fills in_
    - [ ] **Logic:** correct, including edge cases, not only the happy path
      - Notes: _reviewer fills in_
    - [ ] **Evidence:** tests check what the code should do (not just what it does), and CI ran them
      - Notes: _reviewer fills in_
    - [ ] **Architecture:** respects the layers (lib/domain, lib/data, lib/db, lib/agents, app/); no business logic in routes or components
      - Notes: _reviewer fills in_
    - [ ] **Risk:** security (auth checks, RLS, IDOR, XSS, secrets), data loss, performance
      - Notes: _reviewer fills in_
    ```

    Never tick a box or write a note, here or on the PR: only the human reviewer fills this in.

  - The issue line, as `Part of #$0` until the user answers the question below.
  - Then the PR attribution line this session uses.
- Save the file before showing anything to the user.

## 5. Questions, then hand over the push

Show the user, in one message:

- **Does this PR complete issue #$0?** List the acceptance criteria and which ones the PR covers. Use `Closes #$0` only if the user answers yes. Otherwise keep `Part of #$0`. Update the draft file with the answer.
- the AI disclosure numbers, asking them to confirm or correct the percentage and the human-reviewed list;
- only the commands still needed, from step 3:
  - not pushed: `git push -u origin <branch>`; local commits not pushed: `git push`; up to date: nothing to push;
  - no PR: `gh pr create --draft --base <base> --head <branch> --title "<issue title>" --body-file <draft file>`, where `<base>` is `main`, or the parent branch for a PR stacked on another open PR;
  - a PR exists: say so, with its number and URL.

Then **stop and wait** for the user's answers and, if anything needed pushing, their confirmation that they pushed (and created the PR).

## 6. Update the PR, then STOP before marking it ready

- Run `git fetch origin <branch>`, then check that `git rev-parse HEAD` equals `git rev-parse origin/<branch>`. If they differ, say so and stop.
- Find the PR number again. Apply the user's answers to the draft file (issue line, AI disclosure), then run `gh pr edit <pr> --body-file <draft file>`.
- If the PR is already ready (not a draft), skip to the reviewer request.
- Otherwise show: `gh pr ready <pr>` and `gh pr edit <pr> --add-reviewer Nakul-Shivaraj`. **STOP.**
- After `yes`: run `gh pr ready <pr>`, then `gh pr edit <pr> --add-reviewer Nakul-Shivaraj` (skip the reviewer if they're already requested).

## 7. Board status

The board's own automation can move the issue when the PR is marked ready (it moved #23 to In review for the partial PR #24), so read the status before changing anything. The board is project 2, owner `dhanraj176`.

1. Project id: `gh project view 2 --owner dhanraj176 --format json --jq .id`
2. Status field and option ids: `gh project field-list 2 --owner dhanraj176 --format json --jq '.fields[] | select(.name=="Status")'`
3. Item id and current status: `gh project item-list 2 --owner dhanraj176 --format json --limit 500 --jq '.items[] | select(.content.number==$0) | {id, status}'`

The target status depends on the answer in step 5:

- the PR completes the issue (`Closes #$0`): **In review**;
- a partial PR (`Part of #$0`): **In progress**, even if the automation already moved it to In review.

If the current status already matches the target, say so and don't change it. Otherwise show the current and target status. **STOP.** After `yes`, set it with `gh project item-edit --project-id <project> --id <item> --field-id <field> --single-select-option-id <target option>`, then re-read the item.

## 8. Report

- Check the result with `gh pr view <pr> --json isDraft,reviewRequests,body,url` and by re-reading the board item.
- Report: the PR URL, ready (not draft), the reviewer requested, `Closes` or `Part of`, the issue's status, the test count, and the draft file path (the user can delete it after the merge).
