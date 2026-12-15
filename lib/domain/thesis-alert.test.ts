import { describe, expect, it } from "vitest";
import type { Evidence } from "./thesis";
import {
  againstSourceIds,
  dismissedAfter,
  hasActiveAlert,
  weakenedHoldings,
  type ThesisAlertInput,
} from "./thesis-alert";

/** A weakened check: two items against (one citing two sources), one for. */
const evidence: Evidence = {
  items: [
    { stance: "against", text: "An officer sold shares.", sourceIds: ["edgar:1", "edgar:2"] },
    { stance: "for", text: "A director bought shares.", sourceIds: ["edgar:3"] },
    { stance: "against", text: "The CFO sold shares.", sourceIds: ["edgar:2", "edgar:4"] },
  ],
  sources: [
    { id: "edgar:1", url: "https://www.sec.gov/1" },
    { id: "edgar:2", url: "https://www.sec.gov/2" },
    { id: "edgar:3", url: "https://www.sec.gov/3" },
    { id: "edgar:4", url: "https://www.sec.gov/4" },
  ],
};

function thesis(overrides: Partial<ThesisAlertInput> = {}): ThesisAlertInput {
  return { verdict: "weakened", evidence, dismissedSourceIds: [], ...overrides };
}

describe("againstSourceIds", () => {
  it("collects the ids of the against items only, once each, in order", () => {
    expect(againstSourceIds(evidence)).toEqual(["edgar:1", "edgar:2", "edgar:4"]);
  });

  it("gives nothing for no evidence", () => {
    expect(againstSourceIds(null)).toEqual([]);
  });
});

describe("hasActiveAlert", () => {
  it("is active for a weakened verdict with an undismissed against-source", () => {
    expect(hasActiveAlert(thesis())).toBe(true);
  });

  it("stays active while any against-source is undismissed", () => {
    expect(hasActiveAlert(thesis({ dismissedSourceIds: ["edgar:1", "edgar:2"] }))).toBe(true);
  });

  it("is not active once every against-source is dismissed", () => {
    expect(hasActiveAlert(thesis({ dismissedSourceIds: ["edgar:1", "edgar:2", "edgar:4"] }))).toBe(false);
  });

  it("stays dismissed when a later check is weakened only by already-dismissed sources", () => {
    const later: Evidence = {
      items: [{ stance: "against", text: "An officer sold shares again.", sourceIds: ["edgar:4", "edgar:1"] }],
      sources: [
        { id: "edgar:1", url: "https://www.sec.gov/1" },
        { id: "edgar:4", url: "https://www.sec.gov/4" },
      ],
    };

    expect(hasActiveAlert(thesis({ evidence: later, dismissedSourceIds: ["edgar:1", "edgar:2", "edgar:4"] }))).toBe(
      false,
    );
  });

  it("comes back when a later check brings one new against-source", () => {
    const later: Evidence = {
      items: [{ stance: "against", text: "The CEO sold shares.", sourceIds: ["edgar:1", "edgar:5"] }],
      sources: [
        { id: "edgar:1", url: "https://www.sec.gov/1" },
        { id: "edgar:5", url: "https://www.sec.gov/5" },
      ],
    };

    expect(hasActiveAlert(thesis({ evidence: later, dismissedSourceIds: ["edgar:1", "edgar:2", "edgar:4"] }))).toBe(
      true,
    );
  });

  it("ignores a dismissed source that is only cited for the thesis", () => {
    expect(hasActiveAlert(thesis({ dismissedSourceIds: ["edgar:3"] }))).toBe(true);
  });

  it.each(["supported", "mixed", "insufficient", null] as const)("is never active for the verdict %j", (verdict) => {
    expect(hasActiveAlert(thesis({ verdict, evidence: verdict === null ? null : evidence }))).toBe(false);
  });
});

describe("dismissedAfter", () => {
  it("adds every against-source to the dismissed ids, keeping the old ones", () => {
    expect(dismissedAfter(["edgar:9"], evidence)).toEqual(["edgar:9", "edgar:1", "edgar:2", "edgar:4"]);
  });

  it("doesn't repeat an id already dismissed", () => {
    expect(dismissedAfter(["edgar:2"], evidence)).toEqual(["edgar:2", "edgar:1", "edgar:4"]);
  });

  it("leaves the alert inactive", () => {
    const dismissed = dismissedAfter([], evidence);
    expect(hasActiveAlert(thesis({ dismissedSourceIds: dismissed }))).toBe(false);
  });
});

describe("weakenedHoldings", () => {
  const weakened = (ticker: string, overrides: Partial<ThesisAlertInput> = {}) => ({ ticker, ...thesis(overrides) });

  it("gives the canonical tickers of holdings with an active alert, in position order", () => {
    const theses = [weakened("MSFT"), weakened("AAPL"), weakened("NVDA", { verdict: "supported" })];

    expect(weakenedHoldings(["AAPL", "NVDA", "MSFT"], theses)).toEqual(["AAPL", "MSFT"]);
  });

  it("matches a BRK.B position to the BRK-B thesis", () => {
    expect(weakenedHoldings(["BRK.B"], [weakened("BRK-B")])).toEqual(["BRK-B"]);
  });

  it("lists a company once when both share-class spellings are held", () => {
    expect(weakenedHoldings(["BRK.B", "BRK-B"], [weakened("BRK-B")])).toEqual(["BRK-B"]);
  });

  it("skips theses for stocks that aren't held", () => {
    expect(weakenedHoldings(["AAPL"], [weakened("TSLA")])).toEqual([]);
  });

  it("skips dismissed alerts", () => {
    const dismissed = weakened("AAPL", { dismissedSourceIds: ["edgar:1", "edgar:2", "edgar:4"] });
    expect(weakenedHoldings(["AAPL"], [dismissed])).toEqual([]);
  });

  it("skips a stored position ticker that isn't a valid ticker", () => {
    expect(weakenedHoldings(["A..B"], [weakened("A-B")])).toEqual([]);
  });
});
