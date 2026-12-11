import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { isMainModule, readStdinJson, trimOutput } from "./hook-io.mts";

const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|mts|cjs)$/i;
const ESLINT_TIMEOUT_MS = 25_000;

export type EslintRun = { timedOut: boolean; stdout: string };

export type LintDeps = {
  fileExists: (filePath: string) => boolean;
  runEslint: (filePath: string) => EslintRun;
};

export type LintResult = { exitCode: 0 | 2; stderr?: string; stdout?: string };

type EslintMessage = {
  severity: number;
  line: number;
  column: number;
  ruleId: string | null;
  message: string;
};

function isInside(dir: string, filePath: string): boolean {
  const relative = path.relative(dir, filePath);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function format(messages: EslintMessage[]): string {
  return messages
    .map((m) => `${m.line}:${m.column}  ${m.severity === 2 ? "error" : "warning"}  ${m.message}  ${m.ruleId ?? ""}`.trimEnd())
    .join("\n");
}

/** Decide what the PostToolUse lint hook should report for one edited file. */
export function decideLint(
  filePath: string | undefined,
  projectDir: string,
  deps: LintDeps,
): LintResult {
  if (!filePath || !CODE_FILE.test(filePath)) return { exitCode: 0 };
  const absolute = path.resolve(projectDir, filePath);
  if (!isInside(projectDir, absolute) || !deps.fileExists(absolute)) return { exitCode: 0 };

  const run = deps.runEslint(absolute);
  if (run.timedOut) {
    return { exitCode: 0, stderr: "lint-edited-file: ESLint timed out, skipping the check.\n" };
  }

  let messages: EslintMessage[];
  try {
    const parsed = JSON.parse(run.stdout) as { messages: EslintMessage[] }[];
    messages = parsed.flatMap((entry) => entry.messages);
  } catch {
    return { exitCode: 0, stderr: "lint-edited-file: could not parse ESLint output, skipping the check.\n" };
  }

  const errors = messages.filter((m) => m.severity === 2);
  if (errors.length > 0) {
    const body = `ESLint found problems in ${path.relative(projectDir, absolute)}. Fix them:\n${format(messages)}\n`;
    return { exitCode: 2, stderr: trimOutput(body) };
  }
  if (messages.length > 0) {
    const context = `ESLint warnings in ${path.relative(projectDir, absolute)}:\n${format(messages)}`;
    return {
      exitCode: 0,
      stdout: JSON.stringify({
        hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: trimOutput(context) },
      }),
    };
  }
  return { exitCode: 0 };
}

function realDeps(projectDir: string): LintDeps {
  return {
    fileExists: existsSync,
    runEslint: (filePath) => {
      const result = spawnSync(
        process.execPath,
        [
          path.join(projectDir, "node_modules", "eslint", "bin", "eslint.js"),
          "--cache",
          "--no-warn-ignored",
          "--format",
          "json",
          filePath,
        ],
        { cwd: projectDir, encoding: "utf8", timeout: ESLINT_TIMEOUT_MS, maxBuffer: 10_000_000 },
      );
      const timedOut = (result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
      return { timedOut, stdout: result.stdout ?? "" };
    },
  };
}

async function main(): Promise<void> {
  try {
    const input = (await readStdinJson()) as { tool_input?: { file_path?: unknown } };
    const filePath = input.tool_input?.file_path;
    const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    const result = decideLint(typeof filePath === "string" ? filePath : undefined, projectDir, realDeps(projectDir));
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.exitCode;
  } catch (error) {
    // A broken hook must never lock anyone out.
    process.stderr.write(`lint-edited-file: allowing, hook failed: ${String(error)}\n`);
  }
}

if (isMainModule(import.meta.url)) await main();
