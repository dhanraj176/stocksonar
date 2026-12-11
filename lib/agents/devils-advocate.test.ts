import { describe, expect, it, vi } from "vitest";
import type { Report } from "@/lib/domain/citation-check";
import { reviewReport, type ChallengeWriter } from "./devils-advocate";

const sources = [
  { id: "src-10k", url: "https://www.sec.gov/10k.htm" },
  { id: "src-form4", url: "https://www.sec.gov/form4.xml" },
];

const report: Report = {
  bull: [{ text: "The 10-K was filed on time.", sourceIds: ["src-10k"] }],
  bear: [{ text: "Insiders sold more than they bought.", sourceIds: ["src-form4"] }],
};

const validChallenge = { target: { section: "bear", claim: 1 }, text: "The Form 4 shows only one sale.", sourceIds: ["src-form4"] };

function words(count: number): string {
  return Array.from({ length: count }, (_, index) => `word${index}`).join(" ");
}

function writer(output: unknown) {
  return vi.fn<ChallengeWriter>().mockResolvedValue(output);
}

async function review(output: unknown) {
  return reviewReport("AAPL", report, sources, writer(output));
}

describe("reviewReport", () => {
  describe("the challenges schema", () => {
    it.each([
      ["no challenges", { challenges: [] }],
      ["six challenges", { challenges: Array(6).fill(validChallenge) }],
      ["a challenge of 40 words", { challenges: [{ ...validChallenge, text: words(40) }] }],
      ["null", null],
      ["a string", "The report looks fine."],
      ["a bare array", [validChallenge]],
      ["a challenge with no target", { challenges: [{ text: "Thin.", sourceIds: ["src-10k"] }] }],
      ["a target in an unknown section", { challenges: [{ ...validChallenge, target: { section: "neutral", claim: 1 } }] }],
      ["a fractional claim number", { challenges: [{ ...validChallenge, target: { section: "bear", claim: 1.5 } }] }],
      ["empty text", { challenges: [{ ...validChallenge, text: "" }] }],
    ])("rejects %s as malformed-challenges", async (_label, output) => {
      const result = await review(output);

      expect(result.status).toBe("rejected");
      if (result.status !== "rejected") return;
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatchObject({ reason: "malformed-challenges", issues: expect.arrayContaining([expect.any(String)]) });
    });

    it("names the path of the bad field in issues", async () => {
      const result = await review({ challenges: [validChallenge, { ...validChallenge, text: words(40) }] });

      expect(result).toEqual({
        status: "rejected",
        errors: [{ reason: "malformed-challenges", issues: [expect.stringContaining("challenges.1.text")] }],
      });
    });

    it("accepts 5 challenges of 39 words", async () => {
      const five = Array(5).fill({ ...validChallenge, text: words(39) });

      expect(await review({ challenges: five })).toEqual({ status: "ok", challenges: five });
    });

    it("strips fields a challenge doesn't have", async () => {
      const result = await review({ verdict: "SELL", challenges: [{ ...validChallenge, severity: "high", target: { ...validChallenge.target, why: "x" } }] });

      expect(result).toStrictEqual({ status: "ok", challenges: [validChallenge] });
    });
  });

  describe("targets, citations and advice", () => {
    it("rejects a challenge to a claim the report doesn't have", async () => {
      const result = await review({ challenges: [{ ...validChallenge, target: { section: "bull", claim: 2 } }] });

      expect(result).toEqual({ status: "rejected", errors: [{ section: "challenges", challenge: 1, reason: "unknown-target" }] });
    });

    it("rejects a challenge that cites an unfetched source", async () => {
      const result = await review({ challenges: [{ ...validChallenge, sourceIds: ["src-made-up"] }] });

      expect(result).toEqual({
        status: "rejected",
        errors: [{ section: "challenges", challenge: 1, reason: "unknown-source", sourceId: "src-made-up" }],
      });
    });

    it("rejects a challenge that cites nothing", async () => {
      const result = await review({ challenges: [{ ...validChallenge, sourceIds: [] }] });

      expect(result).toEqual({ status: "rejected", errors: [{ section: "challenges", challenge: 1, reason: "no-sources" }] });
    });

    it("rejects a challenge with advice, naming the challenge and the phrase", async () => {
      const result = await review({ challenges: [validChallenge, { ...validChallenge, text: "Still, AAPL is a buy." }] });

      expect(result).toEqual({
        status: "rejected",
        errors: [{ reason: "advice", section: "challenges", challenge: 2, phrase: "AAPL is a buy" }],
      });
    });

    it("reports target and citation errors before checking advice", async () => {
      const result = await review({ challenges: [{ ...validChallenge, text: "A strong sell.", sourceIds: [] }] });

      expect(result).toEqual({ status: "rejected", errors: [{ section: "challenges", challenge: 1, reason: "no-sources" }] });
    });
  });

  describe("the writer", () => {
    it("gets the ticker, the report and the sources, once", async () => {
      const writeChallenges = writer({ challenges: [validChallenge] });

      await reviewReport("AAPL", report, sources, writeChallenges);

      expect(writeChallenges).toHaveBeenCalledTimes(1);
      expect(writeChallenges).toHaveBeenCalledWith("AAPL", report, sources);
    });

    it("passes a writer failure through unchanged", async () => {
      const failure = new Error("agent timed out");

      await expect(reviewReport("AAPL", report, sources, vi.fn<ChallengeWriter>().mockRejectedValue(failure))).rejects.toBe(failure);
    });
  });
});
