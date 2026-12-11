import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { HOOK_OUTPUT_LIMIT } from "./hook-io.mts";
import { decideLint, type LintDeps } from "./lint-edited-file.mts";

const projectDir = path.resolve("/repo");
const file = (name: string) => path.join(projectDir, name);

type Message = { severity: 1 | 2; line: number; column: number; ruleId: string | null; message: string };

function eslintJson(filePath: string, messages: Message[]): string {
  return JSON.stringify([{ filePath, messages }]);
}

function makeDeps(overrides: Partial<LintDeps> = {}): LintDeps {
  return {
    fileExists: () => true,
    runEslint: vi.fn(() => ({ timedOut: false, stdout: eslintJson(file("a.ts"), []) })),
    ...overrides,
  };
}

const error: Message = { severity: 2, line: 3, column: 5, ruleId: "no-unused-vars", message: "'x' is unused" };
const warning: Message = { severity: 1, line: 9, column: 1, ruleId: "no-console", message: "Unexpected console" };

describe("decideLint: which files are linted", () => {
  it.each(["a.ts", "a.tsx", "a.js", "a.jsx", "a.mjs", "a.mts", "a.cjs", "sub/dir/A.TS"])(
    "lints %s",
    (name) => {
      const deps = makeDeps();
      decideLint(file(name), projectDir, deps);
      expect(deps.runEslint).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["README.md", "data.json", "style.css", "notes.txt", "Makefile"])("skips %s", (name) => {
    const deps = makeDeps();
    expect(decideLint(file(name), projectDir, deps)).toEqual({ exitCode: 0 });
    expect(deps.runEslint).not.toHaveBeenCalled();
  });

  it("skips a file that no longer exists", () => {
    const deps = makeDeps({ fileExists: () => false });
    expect(decideLint(file("a.ts"), projectDir, deps)).toEqual({ exitCode: 0 });
    expect(deps.runEslint).not.toHaveBeenCalled();
  });

  it("skips a file outside the repo", () => {
    const deps = makeDeps();
    expect(decideLint(path.resolve("/elsewhere/a.ts"), projectDir, deps)).toEqual({ exitCode: 0 });
    expect(deps.runEslint).not.toHaveBeenCalled();
  });

  it("skips a sibling folder that merely shares the repo name as a prefix", () => {
    const deps = makeDeps();
    expect(decideLint(path.resolve("/repo-other/a.ts"), projectDir, deps)).toEqual({ exitCode: 0 });
    expect(deps.runEslint).not.toHaveBeenCalled();
  });

  it("skips when there is no file path", () => {
    const deps = makeDeps();
    expect(decideLint(undefined, projectDir, deps)).toEqual({ exitCode: 0 });
  });
});

describe("decideLint: results", () => {
  it("is silent for a clean file", () => {
    expect(decideLint(file("a.ts"), projectDir, makeDeps())).toEqual({ exitCode: 0 });
  });

  it("exits 2 with the errors on stderr", () => {
    const deps = makeDeps({
      runEslint: () => ({ timedOut: false, stdout: eslintJson(file("a.ts"), [error]) }),
    });
    const result = decideLint(file("a.ts"), projectDir, deps);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("3:5");
    expect(result.stderr).toContain("'x' is unused");
    expect(result.stderr).toContain("no-unused-vars");
    expect(result.stdout).toBeUndefined();
  });

  it("includes warnings in the message when errors are also present", () => {
    const deps = makeDeps({
      runEslint: () => ({ timedOut: false, stdout: eslintJson(file("a.ts"), [error, warning]) }),
    });
    const result = decideLint(file("a.ts"), projectDir, deps);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("'x' is unused");
    expect(result.stderr).toContain("Unexpected console");
  });

  it("exits 0 with additionalContext for warnings only", () => {
    const deps = makeDeps({
      runEslint: () => ({ timedOut: false, stdout: eslintJson(file("a.ts"), [warning]) }),
    });
    const result = decideLint(file("a.ts"), projectDir, deps);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBeUndefined();
    const output = JSON.parse(result.stdout ?? "{}");
    expect(output.hookSpecificOutput.hookEventName).toBe("PostToolUse");
    expect(output.hookSpecificOutput.additionalContext).toContain("Unexpected console");
  });

  it("trims very long output under the cap", () => {
    const many = Array.from({ length: 2000 }, (_, i) => ({ ...error, line: i + 1 }));
    const deps = makeDeps({
      runEslint: () => ({ timedOut: false, stdout: eslintJson(file("a.ts"), many) }),
    });
    const result = decideLint(file("a.ts"), projectDir, deps);
    expect(result.exitCode).toBe(2);
    expect((result.stderr ?? "").length).toBeLessThanOrEqual(HOOK_OUTPUT_LIMIT);
  });

  it("allows with a warning on timeout", () => {
    const deps = makeDeps({ runEslint: () => ({ timedOut: true, stdout: "" }) });
    const result = decideLint(file("a.ts"), projectDir, deps);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/timed out/i);
  });

  it("allows with a warning when ESLint output is not JSON", () => {
    const deps = makeDeps({ runEslint: () => ({ timedOut: false, stdout: "boom" }) });
    const result = decideLint(file("a.ts"), projectDir, deps);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/could not parse/i);
  });
});
