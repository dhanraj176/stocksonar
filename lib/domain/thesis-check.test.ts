import { describe, expect, it } from "vitest";
import type { FetchedSource } from "./citation-check";
import { validateThesisCheck, type ThesisCheck, type ThesisEvidenceItem } from "./thesis-check";

const sources: FetchedSource[] = [
  { id: "edgar:1", url: "https://www.sec.gov/1" },
  { id: "edgar:2", url: "https://www.sec.gov/2" },
];

const against: ThesisEvidenceItem = { stance: "against", text: "An officer sold shares.", sourceIds: ["edgar:1"] };
const support: ThesisEvidenceItem = { stance: "for", text: "A director bought shares.", sourceIds: ["edgar:2"] };

function check(verdict: ThesisCheck["verdict"], evidence: ThesisEvidenceItem[]): ThesisCheck {
  return { verdict, evidence };
}

describe("validateThesisCheck", () => {
  it.each([
    ["weakened", [against]],
    ["weakened", [against, support]],
    ["supported", [support]],
    ["supported", [support, against]],
    ["mixed", [support, against]],
    ["mixed", [against]],
    ["insufficient", []],
    ["insufficient", [support]],
  ] as const)("passes a %s check with %j", (verdict, evidence) => {
    expect(validateThesisCheck(check(verdict, [...evidence]), sources)).toEqual({ valid: true, errors: [] });
  });

  it("reports an item with no sources, by its 1-based number", () => {
    const result = validateThesisCheck(check("weakened", [against, { ...support, sourceIds: [] }]), sources);

    expect(result).toEqual({ valid: false, errors: [{ reason: "no-sources", item: 2 }] });
  });

  it("reports each cited id that wasn't fetched", () => {
    const result = validateThesisCheck(
      check("weakened", [{ ...against, sourceIds: ["edgar:1", "edgar:fake"] }]),
      sources,
    );

    expect(result).toEqual({ valid: false, errors: [{ reason: "unknown-source", item: 1, sourceId: "edgar:fake" }] });
  });

  it.each([
    ["weakened with only evidence for it", "weakened", [support]],
    ["weakened with no evidence", "weakened", []],
    ["supported with only evidence against it", "supported", [against]],
    ["supported with no evidence", "supported", []],
    ["mixed with no evidence", "mixed", []],
  ] as const)("reports a verdict mismatch: %s", (_name, verdict, evidence) => {
    const result = validateThesisCheck(check(verdict, [...evidence]), sources);

    expect(result).toEqual({ valid: false, errors: [{ reason: "verdict-mismatch", verdict }] });
  });

  it("reports citation errors and a mismatch together", () => {
    const result = validateThesisCheck(check("weakened", [{ ...support, sourceIds: ["edgar:fake"] }]), sources);

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      { reason: "unknown-source", item: 1, sourceId: "edgar:fake" },
      { reason: "verdict-mismatch", verdict: "weakened" },
    ]);
  });
});
