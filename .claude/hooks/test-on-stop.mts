import { spawnSync } from "node:child_process";
import { isMainModule, readStdinJson, tailLines, trimOutput } from "./hook-io.mts";

const TEST_TIMEOUT_MS = 100_000;
const OUTPUT_TAIL_LINES = 60;
const RED_COMMIT = /^test\(red\):/;

export type TestRun = { timedOut: boolean; status: number | null; output: string };

export type StopDeps = {
  runTests: () => TestRun;
  latestCommitSubject: () => string;
  isWorkingTreeClean: () => boolean;
};

export type StopResult = { exitCode: 0 | 2; stderr?: string; stdout?: string };

function isExpectedRed(deps: StopDeps): boolean {
  try {
    return RED_COMMIT.test(deps.latestCommitSubject()) && deps.isWorkingTreeClean();
  } catch {
    return false;
  }
}

/** Decide whether Claude may stop: the test suite must pass first. */
export function decideStop(input: { stop_hook_active?: boolean }, deps: StopDeps): StopResult {
  if (input.stop_hook_active) return { exitCode: 0 };

  if (isExpectedRed(deps)) {
    return {
      exitCode: 0,
      stdout: JSON.stringify({
        systemMessage:
          "Latest commit is test(red): and the tree is clean, so failing tests are expected. Tests were not run.",
      }),
    };
  }

  const run = deps.runTests();
  if (run.timedOut) {
    return { exitCode: 0, stderr: "test-on-stop: npm run test timed out, allowing the stop.\n" };
  }
  if (run.status === null) {
    return { exitCode: 0, stderr: "test-on-stop: could not run npm run test, allowing the stop.\n" };
  }
  if (run.status === 0) return { exitCode: 0 };

  const message = `npm run test failed (exit ${run.status}). Fix the failures before finishing:\n${tailLines(run.output, OUTPUT_TAIL_LINES)}\n`;
  return { exitCode: 2, stderr: trimOutput(message) };
}

function git(args: string[]): string {
  const result = spawnSync("git", args, { encoding: "utf8", timeout: 10_000 });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed`);
  return result.stdout.trim();
}

const realDeps: StopDeps = {
  runTests: () => {
    // shell: true so npm.cmd resolves on Windows.
    const result = spawnSync("npm", ["run", "test"], {
      shell: true,
      encoding: "utf8",
      timeout: TEST_TIMEOUT_MS,
      maxBuffer: 20_000_000,
    });
    const timedOut = (result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
    return { timedOut, status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
  },
  latestCommitSubject: () => git(["log", "-1", "--format=%s"]),
  isWorkingTreeClean: () => git(["status", "--porcelain"]) === "",
};

async function main(): Promise<void> {
  try {
    const input = (await readStdinJson()) as { stop_hook_active?: boolean };
    const result = decideStop(input, realDeps);
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.exitCode;
  } catch (error) {
    // A broken hook must never lock anyone out.
    process.stderr.write(`test-on-stop: allowing, hook failed: ${String(error)}\n`);
  }
}

if (isMainModule(import.meta.url)) await main();
