import { describe, expect, it, vi } from "vitest";
import type { ThesisWriter } from "@/lib/agents/thesis-check";
import type { ThesisRecord } from "@/lib/db/theses";
import { runThesisCheck, type RunThesisCheckDeps } from "./run-thesis-check";

vi.mock("next/navigation", () => ({
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
  },
}));

const USER = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";

const saved: ThesisRecord = {
  ticker: "AAPL",
  thesis: "Insiders keep buying.",
  verdict: null,
  evidence: null,
  checkedAt: null,
  checkStartedAt: null,
  dismissedSourceIds: [],
};

describe("runThesisCheck and the per-user daily cap", () => {
  it("gives daily-limit with the next allowed time, and makes no fetch, model call or save", async () => {
    const writer = vi.fn<ThesisWriter>();
    const fake: RunThesisCheckDeps = {
      getThesis: vi.fn<RunThesisCheckDeps["getThesis"]>().mockResolvedValue(saved),
      checkReportProvider: () => ({ provider: "gemini", model: "gemini-x" }),
      claimCheck: vi
        .fn<RunThesisCheckDeps["claimCheck"]>()
        .mockResolvedValue({ ok: false, retryAt: "2026-12-13T09:15:00.000Z", limitedBy: "daily" }),
      fetchSources: vi.fn<RunThesisCheckDeps["fetchSources"]>(),
      getThesisWriter: vi.fn<RunThesisCheckDeps["getThesisWriter"]>().mockReturnValue(writer),
      saveCheck: vi.fn<RunThesisCheckDeps["saveCheck"]>(),
      log: vi.fn(),
    };

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({
      kind: "error",
      code: "daily-limit",
      retryAt: "2026-12-13T09:15:00.000Z",
    });
    expect(fake.fetchSources).not.toHaveBeenCalled();
    expect(writer).not.toHaveBeenCalled();
    expect(fake.saveCheck).not.toHaveBeenCalled();
  });
});
