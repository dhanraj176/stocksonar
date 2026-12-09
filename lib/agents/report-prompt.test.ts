import { describe, expect, it } from "vitest";
import { realisticSources } from "./fixtures/realistic-sources";
import { buildReportPrompt, PROMPT_BUDGET_CHARS, SYSTEM_PROMPT_BUDGET_CHARS } from "./report-prompt";

const tenK = { id: "edgar:0000320193-26-000026", url: "https://www.sec.gov/10k.htm", content: "Net sales rose 6%." };

describe("buildReportPrompt", () => {
  describe("output limits in the system prompt", () => {
    it("allows at most 5 claims per side", () => {
      expect(buildReportPrompt("AAPL", [tenK]).system).toMatch(/at most 5 claims per side/i);
    });

    it("asks for each claim to stay under 40 words", () => {
      expect(buildReportPrompt("AAPL", [tenK]).system).toMatch(/each claim under 40 words/i);
    });
  });
});

describe("the prompt size budget", () => {
  it("keeps a realistic large prompt within PROMPT_BUDGET_CHARS", () => {
    const { system, user } = buildReportPrompt("AAPL", realisticSources());

    expect(system.length + user.length).toBeLessThanOrEqual(PROMPT_BUDGET_CHARS);
  });

  it("keeps the fixed system prompt within SYSTEM_PROMPT_BUDGET_CHARS", () => {
    expect(buildReportPrompt("AAPL", []).system.length).toBeLessThanOrEqual(SYSTEM_PROMPT_BUDGET_CHARS);
  });
});

describe("the grounding rule in the report system prompt", () => {
  const { system } = buildReportPrompt("AAPL", [tenK]);

  it("says a metadata-only filing source supports only claims about the filing itself", () => {
    expect(system).toMatch(/filing source with no content beyond its form, dates and description supports only claims about the filing itself/i);
  });

  it("says every other fact must appear in the content of a cited source", () => {
    expect(system).toMatch(/every other fact[^.]*must appear in the content of a source you cite/i);
  });
});
