import { describe, expect, it } from "vitest";
import type { Report } from "./citation-check";
import { validateChallenges, type Challenge } from "./challenge-check";

const sources = [
  { id: "src-10k", url: "https://www.sec.gov/10k.htm" },
  { id: "src-form4", url: "https://www.sec.gov/form4.xml" },
];

const report: Report = {
  bull: [
    { text: "The 10-K was filed on time.", sourceIds: ["src-10k"] },
    { text: "An officer bought shares.", sourceIds: ["src-form4"] },
  ],
  bear: [{ text: "Insiders sold more than they bought.", sourceIds: ["src-form4"] }],
};

function challenge(overrides: Partial<Challenge> = {}): Challenge {
  return {
    target: { section: "bull", claim: 2 },
    text: "The same Form 4 lists a larger sale.",
    sourceIds: ["src-form4"],
    ...overrides,
  };
}

describe("validateChallenges", () => {
  it("passes challenges that target real claims and cite fetched sources", () => {
    const challenges = [challenge(), challenge({ target: { section: "bear", claim: 1 }, sourceIds: ["src-10k", "src-form4"] })];

    expect(validateChallenges(challenges, report, sources)).toEqual({ valid: true, errors: [] });
  });

  it.each([
    ["a claim number past the end of its section", { section: "bear" as const, claim: 2 }],
    ["claim 0", { section: "bull" as const, claim: 0 }],
  ])("rejects %s as unknown-target", (_label, target) => {
    expect(validateChallenges([challenge({ target })], report, sources)).toEqual({
      valid: false,
      errors: [{ section: "challenges", challenge: 1, reason: "unknown-target" }],
    });
  });

  it("rejects a challenge that cites nothing", () => {
    expect(validateChallenges([challenge({ sourceIds: [] })], report, sources)).toEqual({
      valid: false,
      errors: [{ section: "challenges", challenge: 1, reason: "no-sources" }],
    });
  });

  it("rejects each unfetched id it cites", () => {
    expect(validateChallenges([challenge({ sourceIds: ["src-10k", "src-made-up"] })], report, sources)).toEqual({
      valid: false,
      errors: [{ section: "challenges", challenge: 1, reason: "unknown-source", sourceId: "src-made-up" }],
    });
  });

  it("numbers errors by challenge, from 1", () => {
    const challenges = [challenge(), challenge(), challenge({ sourceIds: [] }), challenge({ target: { section: "bull", claim: 3 } })];

    expect(validateChallenges(challenges, report, sources).errors).toEqual([
      { section: "challenges", challenge: 3, reason: "no-sources" },
      { section: "challenges", challenge: 4, reason: "unknown-target" },
    ]);
  });
});
