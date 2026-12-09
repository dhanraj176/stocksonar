# Claude Code hooks

Three shared hooks live in `.claude/settings.json`. Each runs a TypeScript script in `.claude/hooks/` through `node` in exec form (`"command": "node"` plus `args`), so no shell is involved and the same config works on macOS and Windows, including the space in `C:\AI Project 3`. Node 26 (see `.nvmrc`) runs `.mts` files directly.

Every script exports a pure decision function (tested with Vitest, no Claude needed) and runs its stdin/exit-code wrapper only when executed directly. A hook that crashes or can't parse its input allows the action and warns on stderr, so a broken hook never locks anyone out.

| Hook | Event / matcher | Timeout | What it does |
| --- | --- | --- | --- |
| `lint-edited-file.mts` | PostToolUse `Edit\|Write` | 30 s | Runs ESLint on the edited code file (`.ts .tsx .js .jsx .mjs .mts .cjs`). Errors: stderr plus exit 2, so Claude fixes them (warnings are included in that message). Warnings only: exit 0 with `additionalContext`. Skips other file types, missing files and files outside the repo. |
| `test-on-stop.mts` | Stop | 120 s (100 s inside) | Runs `npm run test` before Claude finishes. Failure: last ~60 lines on stderr, exit 2, so Claude keeps working. Skips when `stop_hook_active` is true (loop guard). **TDD exception:** if the latest commit starts with `test(red):` and `git status --porcelain` is empty, the stop is allowed with a note, because failing tests are expected. |
| `block-env-reads.mts` | PreToolUse `Bash` | 10 s | Denies any Bash command naming a `.env` file (`.env`, `.env.local`, `.env.production`, any case, any path prefix). `.env.example`, `.env.sample`, `.env.template` are allowed. `--env-file=<path>` is stripped first, so `node --env-file=.env.local scripts/report-smoke.mts` still works. |

Shared helpers (stdin parsing, output trimming to the 10,000-character cap) are in `hook-io.mts`.

## Run a hook by hand

Hooks read the hook JSON from stdin. From the repo root:

```sh
export CLAUDE_PROJECT_DIR="$PWD"    # PowerShell: $env:CLAUDE_PROJECT_DIR = $PWD.Path
echo '{"tool_input":{"command":"ls"}}' | node .claude/hooks/block-env-reads.mts
echo '{"tool_input":{"file_path":"<absolute path to a .ts file>"}}' | node .claude/hooks/lint-edited-file.mts
echo '{"stop_hook_active":false}' | node .claude/hooks/test-on-stop.mts
```

Use a native absolute path for `file_path` (on Windows `C:\...`, not Git Bash's `/c/...`, which resolves outside the repo and is skipped). Check the exit code with `echo $?`.

## Known limits

- The env guard matches filenames in the command text. It can't catch built-up paths such as `cat .e""nv`, and it covers Bash only (the `Read(...)` deny rules in `permissions` cover the Read tool).
- A command that merely contains a `.env` filename, even inside an `echo`, is blocked.
- `lint-edited-file` lints one file at a time, so it won't catch type errors (`npx tsc --noEmit`) or cross-file problems.
- The stop hook adds ~2 s to every stop outside the `test(red):` exception.

## Disable a hook locally

Don't edit `.claude/settings.json`. Override in `.claude/settings.local.json` (not shared), for example to turn off all hooks:

```json
{ "disableAllHooks": true }
```

`disableAllHooks` also turns off a custom status line and a custom `@` file suggestion command. To turn hooks off for one run only, pass `--settings '{"disableAllHooks": true}'`.

There is no way to disable a single hook while keeping it in the configuration. Hook entries from user, project and local settings are merged, so a local file can't remove one that `.claude/settings.json` defines. Your options are `disableAllHooks`, or deleting the entry from `.claude/settings.json`, which changes it for everyone.

`disableAllHooks` set in user, project or local settings can't disable hooks from managed policy settings. Only the managed level can.

Source: <https://code.claude.com/docs/en/hooks.md> ("Disable or remove hooks" and "Hook locations").

## Tests

`.claude/hooks/*.test.mts` run with `npm run test` (Vitest picks up the dot-folder) and are typechecked by `npx tsc --noEmit` (`tsconfig.json` lists `.claude/hooks/**/*.mts` explicitly, and enables `allowImportingTsExtensions` for the `.mts` imports).
