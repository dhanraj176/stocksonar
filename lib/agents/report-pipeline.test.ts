import { describe, expect, it, vi } from "vitest";
import type { ChallengeWriter } from "./devils-advocate";
import { realisticSources } from "./fixtures/realistic-sources";
import { generateReport, generateReviewedReport, type ReportPipelineDeps, type ReviewedReportDeps } from "./report-pipeline";

const sources = [
  { id: "src-10k", url: "https://www.sec.gov/Archives/edgar/data/320193/10k.htm" },
  { id: "src-form4", url: "https://www.sec.gov/Archives/edgar/data/320193/form4.xml" },
];

const validClaim = { text: "Revenue grew 8% year over year.", sourceIds: ["src-10k"] };

const validReport = {
  bull: [validClaim],
  bear: [{ text: "Insiders sold shares last quarter.", sourceIds: ["src-form4"] }],
};

function deps(overrides: Partial<ReportPipelineDeps> = {}) {
  return {
    fetchSources: vi.fn<ReportPipelineDeps["fetchSources"]>().mockResolvedValue(sources),
    writeReport: vi.fn<ReportPipelineDeps["writeReport"]>().mockResolvedValue(validReport),
    ...overrides,
  };
}

describe("generateReport", () => {
  describe("when nothing was fetched", () => {
    it("rejects with nothing-fetched", async () => {
      const pipeline = deps({ fetchSources: vi.fn().mockResolvedValue([]) });

      const result = await generateReport("AAPL", pipeline);

      expect(result).toEqual({ status: "rejected", errors: [{ reason: "nothing-fetched" }] });
    });

    it("does not ask the agent for a report", async () => {
      const pipeline = deps({ fetchSources: vi.fn().mockResolvedValue([]) });

      await generateReport("AAPL", pipeline);

      expect(pipeline.writeReport).not.toHaveBeenCalled();
    });
  });

  describe("when the agent returns malformed output", () => {
    it.each([
      ["null", null],
      ["a string", "Here is your report: AAPL looks great."],
      ["an array", [validClaim]],
      ["a report missing bear", { bull: [validClaim] }],
      ["a claim whose sourceIds is a string", { bull: [{ text: "Margins grew.", sourceIds: "src-10k" }], bear: [validClaim] }],
      ["a claim with empty text", { bull: [{ text: "", sourceIds: ["src-10k"] }], bear: [validClaim] }],
      ["six bull claims", { bull: Array(6).fill(validClaim), bear: [validClaim] }],
      ["six bear claims", { bull: [validClaim], bear: Array(6).fill(validClaim) }],
    ])("rejects %s as malformed-report", async (_label, output) => {
      const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

      const result = await generateReport("AAPL", pipeline);

      expect(result.status).toBe("rejected");
      if (result.status !== "rejected") return;
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatchObject({ reason: "malformed-report" });
      expect(result.errors[0]).toHaveProperty("issues", expect.arrayContaining([expect.any(String)]));
    });

    it("names the path of the bad field in issues", async () => {
      const output = { bull: [{ text: "", sourceIds: ["src-10k"] }], bear: [validClaim] };
      const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

      const result = await generateReport("AAPL", pipeline);

      expect(result).toEqual({
        status: "rejected",
        errors: [{ reason: "malformed-report", issues: [expect.stringContaining("bull.0.text")] }],
      });
    });
  });

  describe("when the report fails the citation check", () => {
    it("rejects with the checker's errors for an unfetched source", async () => {
      const output = {
        bull: [validClaim],
        bear: [{ text: "A lawsuit is pending.", sourceIds: ["src-made-up"] }],
      };
      const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

      const result = await generateReport("AAPL", pipeline);

      expect(result).toEqual({
        status: "rejected",
        errors: [{ section: "bear", claim: 1, reason: "unknown-source", sourceId: "src-made-up" }],
      });
    });

    it("rejects an empty bull section", async () => {
      const output = { bull: [], bear: [validClaim] };
      const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

      const result = await generateReport("AAPL", pipeline);

      expect(result).toEqual({
        status: "rejected",
        errors: [{ section: "bull", claim: null, reason: "empty-section" }],
      });
    });

    it("never returns the rejected report", async () => {
      const output = { bull: [{ text: "Margins grew.", sourceIds: [] }], bear: [validClaim] };
      const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

      const result = await generateReport("AAPL", pipeline);

      expect(result.status).toBe("rejected");
      expect(result).not.toHaveProperty("report");
    });
  });

  describe("when the report passes every check", () => {
    it("accepts five claims per side", async () => {
      const five = { bull: Array(5).fill(validClaim), bear: Array(5).fill(validClaim) };

      const result = await generateReport("AAPL", deps({ writeReport: vi.fn().mockResolvedValue(five) }));

      expect(result).toEqual({ status: "ok", report: five });
    });

    it("returns ok with the agent's report", async () => {
      const result = await generateReport("AAPL", deps());

      expect(result).toEqual({ status: "ok", report: validReport });
    });

    it("fetches for the ticker and gives the agent the fetched sources", async () => {
      const pipeline = deps();

      await generateReport("AAPL", pipeline);

      expect(pipeline.fetchSources).toHaveBeenCalledWith("AAPL");
      expect(pipeline.writeReport).toHaveBeenCalledWith("AAPL", sources);
    });

    it("strips fields the report type does not have", async () => {
      const output = {
        ...validReport,
        recommendation: "BUY",
        bull: [{ ...validClaim, confidence: "high" }],
      };
      const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

      const result = await generateReport("AAPL", pipeline);

      expect(result).toStrictEqual({
        status: "ok",
        report: { bull: [validClaim], bear: validReport.bear },
      });
    });
  });

  describe("when a dependency throws", () => {
    it("passes a fetchSources failure through unchanged", async () => {
      const failure = new Error("EDGAR is down");
      const pipeline = deps({ fetchSources: vi.fn().mockRejectedValue(failure) });

      await expect(generateReport("AAPL", pipeline)).rejects.toBe(failure);
    });

    it("passes a writeReport failure through unchanged", async () => {
      const failure = new Error("agent timed out");
      const pipeline = deps({ writeReport: vi.fn().mockRejectedValue(failure) });

      await expect(generateReport("AAPL", pipeline)).rejects.toBe(failure);
    });
  });
});

describe("generateReport's advice check", () => {
  it("rejects a bull claim with advice, naming the claim and the phrase", async () => {
    const output = { bull: [validClaim, { text: "AAPL is a buy on services.", sourceIds: ["src-10k"] }], bear: validReport.bear };
    const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

    const result = await generateReport("AAPL", pipeline);

    expect(result).toEqual({
      status: "rejected",
      errors: [{ reason: "advice", section: "bull", claim: 2, phrase: "AAPL is a buy" }],
    });
  });

  it("rejects a bear claim with advice", async () => {
    const output = { bull: [validClaim], bear: [{ text: "Investors should sell before the lawsuit.", sourceIds: ["src-form4"] }] };
    const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

    const result = await generateReport("AAPL", pipeline);

    expect(result).toEqual({
      status: "rejected",
      errors: [{ reason: "advice", section: "bear", claim: 1, phrase: "Investors should sell" }],
    });
  });

  it("asks the writer exactly once", async () => {
    const output = { bull: [{ text: "A strong buy.", sourceIds: ["src-10k"] }], bear: validReport.bear };
    const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

    await generateReport("AAPL", pipeline);

    expect(pipeline.writeReport).toHaveBeenCalledTimes(1);
  });

  it("reports citation failures first, without the advice check", async () => {
    const output = { bull: [{ text: "A strong buy.", sourceIds: ["src-made-up"] }], bear: validReport.bear };
    const pipeline = deps({ writeReport: vi.fn().mockResolvedValue(output) });

    const result = await generateReport("AAPL", pipeline);

    expect(result).toEqual({
      status: "rejected",
      errors: [{ section: "bull", claim: 1, reason: "unknown-source", sourceId: "src-made-up" }],
    });
  });
});

describe("generateReviewedReport", () => {
  const titled = [
    { id: "src-10k", url: "https://www.sec.gov/Archives/edgar/data/320193/10k.htm", title: "10-K filed 2026-11-03", content: "Form 10-K." },
    { id: "src-form4", url: "https://www.sec.gov/Archives/edgar/data/320193/form4.xml", title: "Form 4 filed 2026-10-03", content: "1 trade." },
    { id: "src-8k", url: "https://www.sec.gov/Archives/edgar/data/320193/8k.htm", title: "8-K filed 2026-11-20", content: "Form 8-K." },
  ];
  const challenge = { target: { section: "bear", claim: 1 }, text: "The Form 4 lists one sale.", sourceIds: ["src-form4"] };

  function reviewed(overrides: Partial<ReviewedReportDeps> = {}) {
    return {
      fetchSources: vi.fn<ReviewedReportDeps["fetchSources"]>().mockResolvedValue(titled),
      writeReport: vi.fn<ReviewedReportDeps["writeReport"]>().mockResolvedValue(validReport),
      writeChallenges: vi.fn<ChallengeWriter>().mockResolvedValue({ challenges: [challenge] }),
      ...overrides,
    };
  }

  it("calls neither writer when nothing was fetched", async () => {
    const pipeline = reviewed({ fetchSources: vi.fn().mockResolvedValue([]) });

    expect(await generateReviewedReport("AAPL", pipeline)).toEqual({ status: "rejected", errors: [{ reason: "nothing-fetched" }] });
    expect(pipeline.writeReport).not.toHaveBeenCalled();
    expect(pipeline.writeChallenges).not.toHaveBeenCalled();
  });

  it.each([
    ["the citation check", { bull: [{ text: "Margins grew.", sourceIds: ["src-made-up"] }], bear: validReport.bear }],
    ["the advice check", { bull: [{ text: "A strong buy.", sourceIds: ["src-10k"] }], bear: validReport.bear }],
    ["the schema", { bull: "Margins grew." }],
  ])("doesn't ask for challenges when the report fails %s", async (_label, output) => {
    const pipeline = reviewed({ writeReport: vi.fn().mockResolvedValue(output) });

    const result = await generateReviewedReport("AAPL", pipeline);

    expect(result.status).toBe("rejected");
    expect(pipeline.writeChallenges).not.toHaveBeenCalled();
  });

  it("rejects the whole report when the review is rejected", async () => {
    const pipeline = reviewed({
      writeChallenges: vi.fn<ChallengeWriter>().mockResolvedValue({ challenges: [{ ...challenge, target: { section: "bull", claim: 4 } }] }),
    });

    const result = await generateReviewedReport("AAPL", pipeline);

    expect(result).toEqual({ status: "rejected", errors: [{ section: "challenges", challenge: 1, reason: "unknown-target" }] });
    expect(result).not.toHaveProperty("report");
  });

  it("returns the report, the challenges and only the cited sources, with titles for links", async () => {
    const result = await generateReviewedReport("AAPL", reviewed());

    expect(result).toStrictEqual({
      status: "ok",
      report: validReport,
      challenges: [challenge],
      sources: [
        { id: "src-10k", url: titled[0].url, title: "10-K filed 2026-11-03" },
        { id: "src-form4", url: titled[1].url, title: "Form 4 filed 2026-10-03" },
      ],
    });
  });

  it("includes a source cited only by a challenge", async () => {
    const pipeline = reviewed({
      writeChallenges: vi.fn<ChallengeWriter>().mockResolvedValue({ challenges: [{ ...challenge, sourceIds: ["src-8k"] }] }),
    });

    const result = await generateReviewedReport("AAPL", pipeline);

    expect(result.status === "ok" && result.sources.map((source) => source.id)).toEqual(["src-10k", "src-form4", "src-8k"]);
  });

  it("gives the challenge writer the ticker, the parsed report and the same sources", async () => {
    const pipeline = reviewed({ writeReport: vi.fn().mockResolvedValue({ ...validReport, recommendation: "BUY" }) });

    await generateReviewedReport("AAPL", pipeline);

    expect(pipeline.writeReport).toHaveBeenCalledWith("AAPL", titled);
    expect(pipeline.writeChallenges).toHaveBeenCalledTimes(1);
    expect(pipeline.writeChallenges).toHaveBeenCalledWith("AAPL", validReport, titled);
  });

  it.each([
    ["writeReport", (failure: Error) => ({ writeReport: vi.fn().mockRejectedValue(failure) })],
    ["writeChallenges", (failure: Error) => ({ writeChallenges: vi.fn<ChallengeWriter>().mockRejectedValue(failure) })],
  ])("passes a %s failure through unchanged", async (_label, override) => {
    const failure = new Error("agent timed out");

    await expect(generateReviewedReport("AAPL", reviewed(override(failure)))).rejects.toBe(failure);
  });
});

describe("acceptance (#50): a revenue claim grounded in a company facts source", () => {
  const annualId = "edgar-facts:0000320193-26-000026";
  const quarterId = "edgar-facts:0000320193-26-000020";
  const revenueClaim = { text: "Fiscal 2026 revenue was $478.8 billion, up 15.06% from fiscal 2025.", sourceIds: [annualId] };
  const marginClaim = { text: "The latest quarter's gross margin was 50.06%, up from 46.49% a year earlier.", sourceIds: [quarterId] };

  function grounded(bull: { text: string; sourceIds: string[] }) {
    return {
      fetchSources: vi.fn<ReviewedReportDeps["fetchSources"]>().mockResolvedValue(realisticSources()),
      writeReport: vi.fn<ReviewedReportDeps["writeReport"]>().mockResolvedValue({ bull: [bull], bear: [marginClaim] }),
      writeChallenges: vi.fn<ChallengeWriter>().mockResolvedValue({
        challenges: [{ target: { section: "bull", claim: 1 }, text: "Quarterly revenue growth was 16.36%, close to the annual rate.", sourceIds: [quarterId] }],
      }),
    };
  }

  it("cites a source whose content holds the number", () => {
    const annual = realisticSources().find((source) => source.id === annualId);

    expect(annual?.content).toContain("Revenue: $478,834,000,000.00 vs $416,161,000,000.00, +15.06%.");
  });

  it("accepts the report and returns the facts sources it cites, linked to their filings", async () => {
    const result = await generateReviewedReport("AAPL", grounded(revenueClaim));

    expect(result.status).toBe("ok");
    expect(result.status === "ok" && result.sources).toEqual([
      {
        id: annualId,
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/0000320193-26-000026-index.htm",
        title: "Financial data from the 10-K filed 2026-11-03",
      },
      {
        id: quarterId,
        url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000020/0000320193-26-000020-index.htm",
        title: "Financial data from the 10-Q filed 2026-07-31",
      },
    ]);
  });

  it("rejects the same claim when it cites a facts id that wasn't fetched", async () => {
    const unfetched = "edgar-facts:0000320193-26-999999";
    const result = await generateReviewedReport("AAPL", grounded({ ...revenueClaim, sourceIds: [unfetched] }));

    expect(result).toEqual({
      status: "rejected",
      errors: [{ section: "bull", claim: 1, reason: "unknown-source", sourceId: unfetched }],
    });
  });
});
