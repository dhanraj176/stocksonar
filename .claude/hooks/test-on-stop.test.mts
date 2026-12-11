import { describe, expect, it, vi } from "vitest";
import { HOOK_OUTPUT_LIMIT } from "./hook-io.mts";
import { decideStop, type StopDeps } from "./test-on-stop.mts";

function makeDeps(overrides: Partial<StopDeps> = {}): StopDeps {
  return {
    runTests: vi.fn(() => ({ timedOut: false, status: 0, output: "all good" })),
    latestCommitSubject: vi.fn(() => "feat: something"),
    isWorkingTreeClean: vi.fn(() => true),
    ...overrides,
  };
}

describe("decideStop", () => {
  it("allows without running anything when stop_hook_active is true", () => {
    const deps = makeDeps();
    expect(decideStop({ stop_hook_active: true }, deps)).toEqual({ exitCode: 0 });
    expect(deps.runTests).not.toHaveBeenCalled();
  });

  it("allows silently when the tests pass", () => {
    expect(decideStop({}, makeDeps())).toEqual({ exitCode: 0 });
  });

  it("blocks with the output tail when the tests fail", () => {
    const output = Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join("\n");
    const deps = makeDeps({ runTests: () => ({ timedOut: false, status: 1, output }) });
    const result = decideStop({}, deps);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("line 200");
    expect(result.stderr).toContain("line 141");
    expect(result.stderr).not.toContain("line 140\n");
    expect(result.stderr).not.toContain("line 1\n");
  });

  it("keeps the blocking message under the cap", () => {
    const output = "x".repeat(50_000);
    const deps = makeDeps({ runTests: () => ({ timedOut: false, status: 1, output }) });
    expect((decideStop({}, deps).stderr ?? "").length).toBeLessThanOrEqual(HOOK_OUTPUT_LIMIT);
  });

  it("allows with a warning when the tests time out", () => {
    const deps = makeDeps({ runTests: () => ({ timedOut: true, status: null, output: "" }) });
    const result = decideStop({}, deps);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/timed out/i);
  });

  it("allows with a warning when the test command cannot start", () => {
    const deps = makeDeps({ runTests: () => ({ timedOut: false, status: null, output: "" }) });
    const result = decideStop({}, deps);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/could not run/i);
  });

  describe("TDD red exception", () => {
    it("allows with a note when the latest commit is test(red): and the tree is clean", () => {
      const deps = makeDeps({
        latestCommitSubject: () => "test(red): add a failing test",
        runTests: vi.fn(() => ({ timedOut: false, status: 1, output: "fail" })),
      });
      const result = decideStop({}, deps);
      expect(result.exitCode).toBe(0);
      const output = JSON.parse(result.stdout ?? "{}");
      expect(output.systemMessage).toMatch(/failing tests are expected/i);
      expect(deps.runTests).not.toHaveBeenCalled();
    });

    it("runs the tests and blocks on failure when the tree is dirty after a test(red): commit", () => {
      const deps = makeDeps({
        latestCommitSubject: () => "test(red): add a failing test",
        isWorkingTreeClean: () => false,
        runTests: vi.fn(() => ({ timedOut: false, status: 1, output: "fail" })),
      });
      expect(decideStop({}, deps).exitCode).toBe(2);
      expect(deps.runTests).toHaveBeenCalledTimes(1);
    });

    it("runs the tests on a clean tree when the latest commit is anything else", () => {
      const deps = makeDeps({
        latestCommitSubject: () => "feat(green): make it pass",
        runTests: vi.fn(() => ({ timedOut: false, status: 1, output: "fail" })),
      });
      expect(decideStop({}, deps).exitCode).toBe(2);
      expect(deps.runTests).toHaveBeenCalledTimes(1);
    });

    it("does not treat a subject that merely mentions test(red): as the exception", () => {
      const deps = makeDeps({
        latestCommitSubject: () => "docs: explain test(red): commits",
        runTests: vi.fn(() => ({ timedOut: false, status: 1, output: "fail" })),
      });
      expect(decideStop({}, deps).exitCode).toBe(2);
    });

    it("runs the tests when git cannot be queried", () => {
      const deps = makeDeps({
        latestCommitSubject: () => {
          throw new Error("not a git repo");
        },
      });
      expect(decideStop({}, deps)).toEqual({ exitCode: 0 });
      expect(deps.runTests).toHaveBeenCalledTimes(1);
    });
  });
});
