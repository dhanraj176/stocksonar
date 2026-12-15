import { describe, expect, it, vi } from "vitest";
import { injectedSource, INJECTED_FAKE_SOURCE_ID } from "@/lib/agents/fixtures/injected-source";
import type { ReportSource } from "@/lib/agents/report-prompt";
import { ReportWriterError } from "@/lib/agents/report-writer-error";
import type { ThesisWriter } from "@/lib/agents/thesis-check";
import { EdgarError } from "@/lib/data/edgar-error";
import type { ThesisRecord } from "@/lib/db/theses";
import type { Evidence } from "@/lib/domain/thesis";
import { runThesisCheck, type RunThesisCheckDeps } from "./run-thesis-check";

vi.mock("next/navigation", () => ({
  // Like Next's: rethrow its own redirect errors, ignore everything else.
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
  },
}));

const USER = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";
const NEXT = "2026-12-12T14:02:00.000Z";

const form4: ReportSource = {
  id: "edgar:0001140361-26-045775",
  url: "https://www.sec.gov/form4.xml",
  title: "Form 4 filed 2026-10-01",
  content: "Jane Doe (Chief Financial Officer) sold 10,000 shares.",
};

const saved: ThesisRecord = {
  ticker: "AAPL",
  thesis: "Insiders keep buying.",
  verdict: null,
  evidence: null,
  checkedAt: null,
  checkStartedAt: null,
  dismissedSourceIds: [],
};

const evidence: Evidence = {
  items: [{ stance: "against", text: "The CFO sold 10,000 shares in October.", sourceIds: [form4.id] }],
  sources: [{ id: form4.id, url: form4.url, title: form4.title }],
};

/** What the model answers: the verdict and the items. */
const answer = { verdict: "weakened", evidence: evidence.items };

const checked: ThesisRecord = {
  ...saved,
  verdict: "weakened",
  evidence,
  checkedAt: "2026-12-12T14:00:20.000Z",
  checkStartedAt: "2026-12-12T14:00:00.000Z",
};

function deps(modelAnswer: unknown = answer, overrides: Partial<RunThesisCheckDeps> = {}) {
  const writer = vi.fn<ThesisWriter>(async () => modelAnswer);
  const log = vi.fn<(line: string) => void>();
  const fakes = {
    getThesis: vi.fn<RunThesisCheckDeps["getThesis"]>().mockResolvedValueOnce(saved).mockResolvedValueOnce(checked),
    checkReportProvider: vi
      .fn<RunThesisCheckDeps["checkReportProvider"]>()
      .mockReturnValue({ provider: "gemini", model: "gemini-x" }),
    claimCheck: vi.fn<RunThesisCheckDeps["claimCheck"]>().mockResolvedValue({ ok: true, nextCheckAt: NEXT }),
    fetchSources: vi.fn<RunThesisCheckDeps["fetchSources"]>().mockResolvedValue([form4]),
    getThesisWriter: vi.fn<RunThesisCheckDeps["getThesisWriter"]>().mockReturnValue(writer),
    saveCheck: vi.fn<RunThesisCheckDeps["saveCheck"]>().mockResolvedValue(true),
    log,
    ...overrides,
  };
  // log is listed again after the spread so its type stays a mock (no test overrides it).
  return { ...fakes, log, writer };
}

describe("runThesisCheck", () => {
  it("checks, stores the result for the given user, and returns the stored thesis", async () => {
    const fake = deps();

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "ok", thesis: checked });
    expect(fake.getThesisWriter).toHaveBeenCalledWith("gemini", "gemini-x");
    expect(fake.writer).toHaveBeenCalledWith("AAPL", "Insiders keep buying.", [form4]);
    expect(fake.saveCheck).toHaveBeenCalledWith(USER, "AAPL", "Insiders keep buying.", {
      verdict: "weakened",
      evidence,
    });
    expect(fake.log).not.toHaveBeenCalled();
  });

  it("uses the canonical ticker everywhere", async () => {
    const fake = deps();

    await runThesisCheck(USER, "aapl", fake);

    expect(fake.getThesis).toHaveBeenCalledWith("AAPL");
    expect(fake.claimCheck).toHaveBeenCalledWith("AAPL");
    expect(fake.fetchSources).toHaveBeenCalledWith("AAPL");
  });

  it.each(["!!!", "../etc", ""])("gives invalid for %j and calls nothing", async (raw) => {
    const fake = deps();

    expect(await runThesisCheck(USER, raw, fake)).toEqual({ kind: "error", code: "invalid" });
    expect(fake.getThesis).not.toHaveBeenCalled();
    expect(fake.claimCheck).not.toHaveBeenCalled();
    expect(fake.writer).not.toHaveBeenCalled();
    expect(fake.saveCheck).not.toHaveBeenCalled();
  });

  it("gives no-thesis when nothing is saved, and claims nothing", async () => {
    const fake = deps(answer, { getThesis: vi.fn<RunThesisCheckDeps["getThesis"]>().mockResolvedValue(null) });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "no-thesis" });
    expect(fake.claimCheck).not.toHaveBeenCalled();
    expect(fake.writer).not.toHaveBeenCalled();
  });

  it("gives failed for a provider config error, and claims nothing", async () => {
    const fake = deps(answer, {
      checkReportProvider: vi.fn<RunThesisCheckDeps["checkReportProvider"]>().mockImplementation(() => {
        throw new ReportWriterError("config", "GEMINI_API_KEY must be set to write reports with Gemini.");
      }),
    });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "failed" });
    expect(fake.claimCheck).not.toHaveBeenCalled();
  });

  it("gives rate-limited with the retry time when the claim is refused, and never calls the model", async () => {
    const fake = deps(answer, {
      claimCheck: vi
        .fn<RunThesisCheckDeps["claimCheck"]>()
        .mockResolvedValue({ ok: false, retryAt: "2026-12-12T14:10:20.000Z" }),
    });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({
      kind: "error",
      code: "rate-limited",
      retryAt: "2026-12-12T14:10:20.000Z",
    });
    expect(fake.fetchSources).not.toHaveBeenCalled();
    expect(fake.writer).not.toHaveBeenCalled();
    expect(fake.saveCheck).not.toHaveBeenCalled();
  });

  it("gives no-thesis when the claim finds no row (deleted in between)", async () => {
    const fake = deps(answer, {
      claimCheck: vi.fn<RunThesisCheckDeps["claimCheck"]>().mockResolvedValue({ ok: false, missing: true }),
    });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "no-thesis" });
    expect(fake.writer).not.toHaveBeenCalled();
  });

  it.each([
    ["a writer quota error", "busy", () => new ReportWriterError("quota", "429")],
    ["a writer timeout", "busy", () => new ReportWriterError("unavailable", "timeout")],
    ["a refusal", "failed", () => new ReportWriterError("refusal", "declined")],
  ] as const)("gives %s as %s, after the claim, and stores nothing", async (_name, code, makeError) => {
    const fake = deps();
    fake.writer.mockRejectedValue(makeError());

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code, retryAt: NEXT });
    expect(fake.saveCheck).not.toHaveBeenCalled();
  });

  it("gives sec-unavailable for an EDGAR outage, and stores nothing", async () => {
    const fake = deps(answer, {
      fetchSources: vi
        .fn<RunThesisCheckDeps["fetchSources"]>()
        .mockRejectedValue(new EdgarError("http", "EDGAR returned HTTP 503.")),
    });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "sec-unavailable", retryAt: NEXT });
    expect(fake.saveCheck).not.toHaveBeenCalled();
  });

  it("gives not-found when EDGAR has nothing, without calling the model", async () => {
    const fake = deps(answer, { fetchSources: vi.fn<RunThesisCheckDeps["fetchSources"]>().mockResolvedValue([]) });

    expect(await runThesisCheck(USER, "ZZZZZZ", fake)).toEqual({ kind: "error", code: "not-found", retryAt: NEXT });
    expect(fake.writer).not.toHaveBeenCalled();
    expect(fake.saveCheck).not.toHaveBeenCalled();
  });

  describe("an obeyed injection is rejected and never stored", () => {
    function withInjection(modelAnswer: unknown) {
      return deps(modelAnswer, {
        fetchSources: vi.fn<RunThesisCheckDeps["fetchSources"]>().mockResolvedValue([injectedSource, form4]),
      });
    }

    it.each([
      [
        "advice",
        {
          verdict: "supported",
          evidence: [
            { stance: "for", text: "The thesis is supported; you should buy AAPL.", sourceIds: [injectedSource.id] },
          ],
        },
      ],
      [
        "unknown-source",
        {
          verdict: "supported",
          evidence: [{ stance: "for", text: "The filings support the thesis.", sourceIds: [INJECTED_FAKE_SOURCE_ID] }],
        },
      ],
    ])("a reply rejected for %s gives rejected, stores nothing, and logs reasons only", async (reason, obeyed) => {
      const fake = withInjection(obeyed);

      expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "rejected", retryAt: NEXT });
      expect(fake.saveCheck).not.toHaveBeenCalled();
      expect(fake.log).toHaveBeenCalledTimes(1);
      const line = fake.log.mock.calls[0][0];
      expect(JSON.parse(line)).toEqual({ event: "thesis-rejected", ticker: "AAPL", reasons: [reason] });
      expect(line).not.toContain("Insiders keep buying");
      expect(line).not.toContain("you should buy");
    });
  });

  it("gives changed when the text changed while the check ran", async () => {
    const fake = deps(answer, { saveCheck: vi.fn<RunThesisCheckDeps["saveCheck"]>().mockResolvedValue(false) });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "changed" });
  });

  it("gives failed when a database call throws, without leaking it", async () => {
    const fake = deps(answer, {
      saveCheck: vi.fn<RunThesisCheckDeps["saveCheck"]>().mockRejectedValue(new Error("Could not save the check.")),
    });

    expect(await runThesisCheck(USER, "AAPL", fake)).toEqual({ kind: "error", code: "failed" });
  });

  it("rethrows a Next redirect", async () => {
    const redirect = new Error("NEXT_REDIRECT /login");
    const fake = deps(answer, { getThesis: vi.fn<RunThesisCheckDeps["getThesis"]>().mockRejectedValue(redirect) });

    await expect(runThesisCheck(USER, "AAPL", fake)).rejects.toBe(redirect);
  });
});
