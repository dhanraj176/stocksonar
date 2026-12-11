import { describe, expect, it, vi } from "vitest";
import { EdgarError } from "@/lib/data/edgar-error";
import { createAcceptedReport, type AcceptedReportDeps } from "./accepted-report";
import type { ChallengeWriter } from "./devils-advocate";
import { ReportFailure } from "./report-failure";
import type { ReportSource } from "./report-prompt";
import type { ReportWriter } from "./report-writer";
import { ReportWriterError } from "./report-writer-error";

const sources: ReportSource[] = [
  { id: "src-10k", url: "https://www.sec.gov/Archives/edgar/data/320193/10k.htm", title: "10-K filed 2026-11-03", content: "Form 10-K." },
  { id: "src-form4", url: "https://www.sec.gov/Archives/edgar/data/320193/form4.xml", title: "Form 4 filed 2026-10-03", content: "1 trade." },
  { id: "src-8k", url: "https://www.sec.gov/Archives/edgar/data/320193/8k.htm", title: "8-K filed 2026-11-20", content: "Form 8-K." },
];

const report = {
  bull: [{ text: "The company filed its annual report on 2026-11-03.", sourceIds: ["src-10k"] }],
  bear: [{ text: "An insider filed a Form 4 on 2026-10-03.", sourceIds: ["src-form4"] }],
};

const challenge = { target: { section: "bear", claim: 1 }, text: "The Form 4 lists one trade only.", sourceIds: ["src-form4"] };

function deps(overrides: { fetchSources?: AcceptedReportDeps["fetchSources"]; writeReport?: ReportWriter } = {}) {
  const writeReport = overrides.writeReport ?? vi.fn<ReportWriter>().mockResolvedValue(report);
  const writeChallenges = vi.fn<ChallengeWriter>().mockResolvedValue({ challenges: [challenge] });
  return {
    fetchSources: overrides.fetchSources ?? vi.fn<AcceptedReportDeps["fetchSources"]>().mockResolvedValue(sources),
    getWriters: vi.fn<AcceptedReportDeps["getWriters"]>().mockReturnValue({ writeReport, writeChallenges }),
    log: vi.fn<(line: string) => void>(),
  };
}

async function failureOf(promise: Promise<unknown>): Promise<ReportFailure> {
  const error = await promise.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(ReportFailure);
  return error as ReportFailure;
}

describe("createAcceptedReport", () => {
  it("returns the ticker, the report, its challenges and the cited sources", async () => {
    const accepted = await createAcceptedReport(deps())("AAPL", "gemini", "gemini-3.5-flash-lite");

    expect(accepted).toEqual({
      ticker: "AAPL",
      report,
      challenges: [challenge],
      sources: [
        { id: "src-10k", url: sources[0].url, title: "10-K filed 2026-11-03" },
        { id: "src-form4", url: sources[1].url, title: "Form 4 filed 2026-10-03" },
      ],
    });
  });

  it("builds its writers from exactly the provider and model it was given", async () => {
    const fake = deps();

    await createAcceptedReport(fake)("AAPL", "claude", "claude-model-x");

    expect(fake.getWriters).toHaveBeenCalledExactlyOnceWith("claude", "claude-model-x");
  });

  it("throws not-found when nothing was fetched, and logs the reasons", async () => {
    const fake = deps({ fetchSources: vi.fn<AcceptedReportDeps["fetchSources"]>().mockResolvedValue([]) });

    const failure = await failureOf(createAcceptedReport(fake)("ZZZZZZ", "gemini", "m"));

    expect(failure.code).toBe("not-found");
    expect(fake.log).toHaveBeenCalledOnce();
    expect(JSON.parse(fake.log.mock.calls[0][0])).toEqual({
      event: "report-rejected",
      ticker: "ZZZZZZ",
      reasons: ["nothing-fetched"],
    });
  });

  it("throws rejected for a citation failure, and logs the reasons", async () => {
    const uncited = { bull: [{ text: "Margins grew.", sourceIds: [] }], bear: report.bear };
    const fake = deps({ writeReport: vi.fn<ReportWriter>().mockResolvedValue(uncited) });

    const failure = await failureOf(createAcceptedReport(fake)("AAPL", "gemini", "m"));

    expect(failure.code).toBe("rejected");
    expect(JSON.parse(fake.log.mock.calls[0][0])).toEqual({
      event: "report-rejected",
      ticker: "AAPL",
      reasons: ["no-sources"],
    });
  });

  it("throws busy when the writer is over quota, keeping the cause", async () => {
    const quota = new ReportWriterError("quota", "429 from the provider", { status: 429 });
    const fake = deps({ writeReport: vi.fn<ReportWriter>().mockRejectedValue(quota) });

    const failure = await failureOf(createAcceptedReport(fake)("AAPL", "gemini", "m"));

    expect(failure.code).toBe("busy");
    expect(failure.cause).toBe(quota);
    expect(fake.log).not.toHaveBeenCalled();
  });

  it("throws sec-unavailable when EDGAR fails", async () => {
    const edgar = new EdgarError("http", "503 from sec.gov", { status: 503 });
    const fake = deps({ fetchSources: vi.fn<AcceptedReportDeps["fetchSources"]>().mockRejectedValue(edgar) });

    const failure = await failureOf(createAcceptedReport(fake)("AAPL", "gemini", "m"));

    expect(failure.code).toBe("sec-unavailable");
  });
});
