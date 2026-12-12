// PreToolUse hook for the security-reviewer sub-agent (#66). The agent's `tools:` list can only
// grant Bash as a whole, so this hook narrows it to one read-only command at a time:
// `git diff`, `git log` or `git show`. Unlike block-env-reads it fails closed: if the hook
// itself breaks, the command is denied.
import { decideEnvRead } from "./block-env-reads.mts";
import { isMainModule, readStdinJson } from "./hook-io.mts";

export type ReadonlyGitDecision = { deny: boolean; reason?: string };

const SUBCOMMANDS = new Set(["diff", "log", "show"]);
// Chaining, pipes, redirects, substitution, expansion, escapes and newlines.
const SHELL_SYNTAX = /[;&|<>`$\\\n\r]/;
// Write files, run external diff or textconv programs, or read files outside the repo.
// git accepts unambiguous prefixes of long options (`--outp`), so prefixes are denied too.
const DENIED_OPTIONS = ["--output", "--output-directory", "--ext-diff", "--textconv", "--no-index"];

const ALLOWED =
  "Only one `git diff`, `git log` or `git show` command is allowed, without pipes, redirects or chaining.";

function deny(why: string): ReadonlyGitDecision {
  return { deny: true, reason: `Blocked: ${why} ${ALLOWED}` };
}

/** Allow a single read-only git command and deny everything else. */
export function decideReadonlyGit(command: string): ReadonlyGitDecision {
  if (SHELL_SYNTAX.test(command)) return deny("shell syntax is not allowed.");
  const tokens = command.replace(/["']/g, "").trim().split(/\s+/);
  if (tokens[0] !== "git" || !SUBCOMMANDS.has(tokens[1] ?? "")) return deny("this is not a read-only git command.");
  for (const token of tokens.slice(2)) {
    if (!token.startsWith("--")) continue;
    const name = token.split("=")[0];
    if (name.length > 2 && DENIED_OPTIONS.some((option) => option.startsWith(name))) {
      return deny(`${name} can write files, run programs or read outside the repo.`);
    }
  }
  // `git show REV:path` names a file after a colon, which decideEnvRead doesn't split on.
  const env = decideEnvRead(command.replace(/:/g, " "));
  if (env.deny) return deny(env.reason ?? ".env files hold secrets.");
  return { deny: false };
}

function writeDecision(decision: ReadonlyGitDecision): void {
  if (!decision.deny) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: decision.reason,
      },
    }),
  );
}

async function main(): Promise<void> {
  try {
    const input = (await readStdinJson()) as { tool_input?: { command?: unknown } };
    const command = input.tool_input?.command;
    writeDecision(decideReadonlyGit(typeof command === "string" ? command : ""));
  } catch (error) {
    // This hook is a security boundary, so a failure denies instead of allowing.
    writeDecision({ deny: true, reason: `Blocked: the readonly-git hook failed (${String(error)}).` });
  }
}

if (isMainModule(import.meta.url)) await main();
