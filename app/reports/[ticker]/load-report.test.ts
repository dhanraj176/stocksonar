import { describe, expect, it, vi } from "vitest";
import type { AcceptedReport } from "@/lib/agents/accepted-report";
import { ReportWriterError } from "@/lib/agents/report-writer-error";
import { loadReport, type LoadReportDeps } from "./load-report";

vi.mock("next/navigation", () => ({
  // Like Next's: rethrow its own redirect errors, ignore everything else.
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
  },
}));

const accepted: AcceptedReport = {
  ticker: "AAPL",
  report: { bull: [{ text: "Filed a 10-K.", sourceIds: ["src-10k"] }], bear: [{ text: "Filed a Form 4.", sourceIds: ["src-4"] }] },
  challenges: [{ target: { section: "bull", claim: 1 }, text: "Only a filing date.", sourceIds: ["src-10k"] }],
  sources: [
    { id: "src-10k", url: "https://www.sec.gov/a.htm", title: "10-K filed 2026-11-03" },
    { id: "src-4", url: "https://www.sec.gov/b.xml" },
  ],
};

function deps(overrides: Partial<LoadReportDeps> = {}) {
  return {
    checkReportProvider: vi.fn<LoadReportDeps["checkReportProvider"]>().mockReturnValue({ provider: "gemini", model: "gemini-x" }),
    getAcceptedReport: vi.fn<LoadReportDeps["getAcceptedReport"]>().mockResolvedValue(accepted),
    ...overrides,
  };
}

function digestError(digest: string): Error {
  return Object.assign(new Error("An error occurred in the Server Components render."), { digest });
}

describe("loadReport", () => {
  it.each([["!!!"], ["../etc"], [""], ["A B"]])("gives invalid for %j without calling the provider or the report", async (raw) => {
    const fake = deps();

    expect(await loadReport(raw, fake)).toEqual({ kind: "invalid" });
    expect(fake.checkReportProvider).not.toHaveBeenCalled();
    expect(fake.getAcceptedReport).not.toHaveBeenCalled();
  });

  it.each([
    ["brk.b", "BRK-B"],
    ["aapl", "AAPL"],
  ])("redirects %s to the canonical %s without calling the provider or the report", async (raw, ticker) => {
    const fake = deps();

    expect(await loadReport(raw, fake)).toEqual({ kind: "redirect", ticker });
    expect(fake.checkReportProvider).not.toHaveBeenCalled();
    expect(fake.getAcceptedReport).not.toHaveBeenCalled();
  });

  it("gets the report with the provider and model checkReportProvider named", async () => {
    const fake = deps();

    expect(await loadReport("AAPL", fake)).toEqual({ kind: "ok", data: accepted });
    expect(fake.getAcceptedReport).toHaveBeenCalledExactlyOnceWith("AAPL", "gemini", "gemini-x");
  });

  it("gives failed for a config error, without asking for the report", async () => {
    const fake = deps({
      checkReportProvider: vi.fn<LoadReportDeps["checkReportProvider"]>().mockImplementation(() => {
        throw new ReportWriterError("config", "GEMINI_API_KEY is not set.");
      }),
    });

    expect(await loadReport("AAPL", fake)).toEqual({ kind: "error", code: "failed", ticker: "AAPL" });
    expect(fake.getAcceptedReport).not.toHaveBeenCalled();
  });

  it("gives the code from the digest of an error thrown by the report cache", async () => {
    const fake = deps({ getAcceptedReport: vi.fn<LoadReportDeps["getAcceptedReport"]>().mockRejectedValue(digestError("stocksonar-report:not-found")) });

    expect(await loadReport("ZZZZZZ", fake)).toEqual({ kind: "error", code: "not-found", ticker: "ZZZZZZ" });
  });

  it("gives failed for any other thrown value", async () => {
    const fake = deps({ getAcceptedReport: vi.fn<LoadReportDeps["getAcceptedReport"]>().mockRejectedValue(new Error("https://x?key=1")) });

    expect(await loadReport("AAPL", fake)).toEqual({ kind: "error", code: "failed", ticker: "AAPL" });
  });

  it("rethrows a Next redirect", async () => {
    const redirect = new Error("NEXT_REDIRECT /login");
    const fake = deps({ getAcceptedReport: vi.fn<LoadReportDeps["getAcceptedReport"]>().mockRejectedValue(redirect) });

    await expect(loadReport("AAPL", fake)).rejects.toBe(redirect);
  });
});
