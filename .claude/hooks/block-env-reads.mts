import { isMainModule, readStdinJson } from "./hook-io.mts";

export type EnvReadDecision = { deny: false } | { deny: true; reason: string };

const ENV_FILE_FLAG = /--env-file(?:=|\s+)(?:"[^"]*"|'[^']*'|\S+)/g;
const ENV_NAME = /^\.env(\..+)?$/i;
const SAFE_SUFFIX = /\.(example|sample|template)$/i;

/** Deny a Bash command that names a real `.env` file (secrets). */
export function decideEnvRead(command: string): EnvReadDecision {
  // `node --env-file=.env.local script` loads variables without printing them.
  const stripped = command.replace(ENV_FILE_FLAG, " ");
  const tokens = stripped.split(/[\s"'`;|&()<>=@,]+/);
  for (const token of tokens) {
    const name = token.split(/[\\/]/).pop() ?? "";
    if (ENV_NAME.test(name) && !SAFE_SUFFIX.test(name)) {
      return {
        deny: true,
        reason: `Blocked: this command touches ${name}, which holds secrets. Don't read .env files (CLAUDE.md). Use .env.example for variable names, or node --env-file=... to load them.`,
      };
    }
  }
  return { deny: false };
}

async function main(): Promise<void> {
  try {
    const input = (await readStdinJson()) as { tool_input?: { command?: unknown } };
    const command = input.tool_input?.command;
    const decision = decideEnvRead(typeof command === "string" ? command : "");
    if (decision.deny) {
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
  } catch (error) {
    // A broken hook must never lock anyone out.
    process.stderr.write(`block-env-reads: allowing, hook failed: ${String(error)}\n`);
  }
}

if (isMainModule(import.meta.url)) await main();
