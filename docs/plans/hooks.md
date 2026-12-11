# Plan: Claude Code hooks (shared project settings)

One PR on branch `chore/hooks`. Hooks live in `.claude/settings.json` so Dhanraj (macOS) and Nakul (Windows, Git Bash) get the same behaviour. Based on the Claude Code hooks docs (reference and guide) and the existing `.claude/settings.json`. No `.env*` file was read.

## Design

- **Exec form.** Each hook is `"command": "node"` with `"args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/<script>.mts"]`. No shell is involved, so the OS shell does not matter, and the space in `C:\AI Project 3` needs no quoting.
- **TypeScript scripts (`.mts`).** Node 26 (`.nvmrc`) runs them directly with type stripping; they stay strict-typed and covered by `tsc` and ESLint.
- **Layout** in `.claude/hooks/`:
  - `lint-edited-file.mts`, `test-on-stop.mts`, `block-env-reads.mts`
  - `hook-io.mts` (shared: read stdin JSON, write output, trim to the 10,000-character cap)
  - a `*.test.mts` beside each script
- Each script exports a pure decision function. The stdin/exit-code wrapper runs only when the file is executed directly, so tests never spawn Claude.
- **No new dependencies.** `package.json` is not touched.
- **Failure policy.** A hook that crashes or cannot parse its input allows the action and warns on stderr. A broken hook must never lock anyone out.
- **Explicit timeouts** in settings (the documented default is 600 s).

## The three hooks

### 1. PostToolUse, matcher `Edit|Write`: lint the edited file

- Read `tool_input.file_path`. Skip non-code files (anything but `.ts .tsx .js .jsx .mjs .mts .cjs`), missing files and files outside the repo.
- Run `node node_modules/eslint/bin/eslint.js --cache --no-warn-ignored --format json <file>` (no `npx`, for speed). Parse the JSON result.
- **Errors:** print them to stderr and exit 2, so Claude fixes them. If the same run also has warnings, they are included in that message.
- **Warnings only:** information, not a block. Exit 0 with JSON `hookSpecificOutput.additionalContext` listing the warnings.
- Clean file: exit 0, no output.
- Timeout 30 s; on timeout allow with a warning.

### 2. Stop: run the tests before finishing

- If `stop_hook_active` is true, exit 0 immediately (loop guard). Claude Code also caps consecutive stop-blocks at 8.
- **Always run the tests** (no skip rule; the suite takes ~2 s): `npm run test`, spawned with `shell: true` so `npm.cmd` works on Windows.
- **TDD red exception.** If the latest commit's subject starts with `test(red):` and the working tree is clean (`git status --porcelain` is empty), allow the stop and print a note (JSON `systemMessage`) saying the failing tests are expected. A dirty tree means work happened after the red commit, so the tests run as normal.
- Pass: exit 0. Fail: print the last ~60 lines of output (trimmed under the cap) and exit 2 to block the stop.
- Internal timeout 100 s inside a 120 s settings timeout; on timeout allow the stop with a warning.

### 3. PreToolUse, matcher `Bash`: block `.env` reads

- First strip `--env-file=<path>` and `--env-file <path>`. `CLAUDE.md` documents `node --env-file=.env.local scripts/report-smoke.mts`, which loads variables without printing them.
- Then deny if any token still names a `.env` file: `.env`, `.env.local`, `.env.production` and so on, case-insensitive, with or without a path prefix. `.env.example`, `.env.sample` and `.env.template` are allowed.
- Matching the filename instead of a command list covers `cat`, `type`, `Get-Content`/`gc`, `head`, `tail`, `grep`, `rg`, `Select-String`, `cp`, `curl -d @.env` and similar. It does not match `process.env.X` or `$env:X`.
- Deny with JSON `hookSpecificOutput.permissionDecision: "deny"` plus a reason (the docs say deny applies in every permission mode).
- Known limits, documented in `docs/hooks.md`: it cannot catch built-up paths such as `cat .e""nv`, and it covers Bash only.

## Tests (Vitest, written first)

- **Lint hook:** file-type filter; errors give exit 2; warnings only give exit 0 with `additionalContext`; clean file is silent; output trimmed; ESLint spawn mocked.
- **Stop hook:**
  - `stop_hook_active` allows without running tests
  - tests pass: allow
  - tests fail: block
  - timeout: allow
  - **latest commit `test(red):` with a clean tree: allow with a note**
  - `test(red):` commit with a dirty tree: tests run and a failure blocks
  - clean tree with any other commit subject: tests run (no skip rule)
  - the `npm` and `git` spawns are mocked
- **Env guard:** table of allowed and denied commands (`cat`, `type`, `Get-Content`, quoted and path-prefixed names, `--env-file`, `.env.example`, `process.env`, case variants).
- **Settings:** `.claude/settings.json` parses, each hook points at an existing script, and the existing `permissions` block is unchanged.

## Docs and settings

- `docs/hooks.md`: what each hook does, how to run a script by hand with sample stdin, the limits above, and how to disable one locally via `.claude/settings.local.json`.
- `.claude/settings.json`: add a `hooks` block next to the current `permissions`.

## To verify during implementation

- Exit 2 from a PostToolUse command hook feeds stderr back to Claude (the docs are ambiguous). Test live; if not, switch to JSON `decision: "block"` with `reason`.
- `${CLAUDE_PROJECT_DIR}` expands inside `args` on Windows. If not, fall back to shell form with `"shell": "bash"` and a quoted path.
- Vitest picks up tests under the dot-folder `.claude/`; otherwise add an `include` entry in `vitest.config.mts`.
- `tsc` and ESLint cover the new `.mts` files.

## Out of scope

- Hooks for `Read` or other tools, brokerage or CI changes, pushing and opening the PR (humans push).

## Implementation steps (after this plan is merged or approved)

1. Red: write the hook tests (`test(red):` commits).
2. Green: write `hook-io.mts` and the three scripts.
3. Add the `hooks` block to `.claude/settings.json`; test each hook live.
4. Write `docs/hooks.md`. Run `npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
