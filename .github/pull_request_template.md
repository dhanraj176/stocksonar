## Summary

<!-- What this PR adds and why, in a few bullets. -->

-

## Changes

<!-- The main changes, grouped by area. Note any differences from the plan in docs/plans/. -->

-

## How to test

<!-- The exact commands, plus any manual or live steps. -->

```
npm run test
npm run lint
npx tsc --noEmit
npm run build
```

**Test count:** <!-- e.g. 1380 tests in 87 files, all passing -->

<!-- A PR that adds or changes a migration or SQL test: post the result of running the SQL test against the database. -->

## Known gaps

<!-- What isn't done or isn't verified. For a partial PR, list the parts of the issue it leaves for later. -->

-

## AI disclosure

- Tool:
- Model:
- Rough % of the diff AI-generated:
- What was human-reviewed:

## C.L.E.A.R. review (reviewer fills in)

<!-- The human review before merge (Context, Logic, Evidence, Architecture, Risk). Tick each box and add notes. -->

- [ ] **Context:** fits the existing codebase and conventions; reuses existing helpers instead of rewriting them
  - Notes:
- [ ] **Logic:** correct, including edge cases, not only the happy path
  - Notes:
- [ ] **Evidence:** tests check what the code should do (not just what it does), and CI ran them
  - Notes:
- [ ] **Architecture:** respects the layers (lib/domain, lib/data, lib/db, lib/agents, app/); no business logic in routes or components
  - Notes:
- [ ] **Risk:** security (auth checks, RLS, IDOR, XSS, secrets), data loss, performance
  - Notes:

<!-- Closes #n if this PR completes the issue, otherwise Part of #n. -->

Closes #
