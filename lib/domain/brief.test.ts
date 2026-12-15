import { describe, expect, it } from "vitest";
import { BRIEF_MAX_ITEMS, BRIEF_MAX_PER_TICKER, buildBrief, type BriefEvent } from "./brief";

const SINCE = "2026-12-10T12:00:00.000Z";

function event(overrides: Partial<BriefEvent> = {}): BriefEvent {
  return {
    ticker: "AAPL",
    kind: "news",
    occurredAt: "2026-12-11T08:00:00.000Z",
    summary: "A headline.",
    source: { id: "src-1", url: "https://example.com/1" },
    ...overrides,
  };
}

describe("buildBrief", () => {
  it("caps the brief at 8 items by default constant", () => {
    expect(BRIEF_MAX_ITEMS).toBe(8);
  });

  it("keeps only events strictly after since (the boundary is exclusive)", () => {
    const brief = buildBrief({
      events: [
        event({ occurredAt: SINCE, source: { id: "at", url: "https://example.com/at" } }),
        event({ occurredAt: "2026-12-10T12:00:00.001Z", source: { id: "after", url: "https://example.com/after" } }),
        event({ occurredAt: "2026-12-10T11:59:59.999Z", source: { id: "before", url: "https://example.com/before" } }),
      ],
      since: SINCE,
      maxItems: BRIEF_MAX_ITEMS,
    });
    expect(brief.items.map((item) => item.source.id)).toEqual(["after"]);
  });

  it("leaves out tickers with no events and groups the rest", () => {
    const brief = buildBrief({
      events: [
        event({ ticker: "AAPL", source: { id: "a", url: "https://example.com/a" } }),
        event({
          ticker: "MSFT",
          occurredAt: "2026-12-01T00:00:00.000Z",
          source: { id: "m", url: "https://example.com/m" },
        }),
      ],
      since: SINCE,
      maxItems: BRIEF_MAX_ITEMS,
    });
    expect(brief.groups.map((group) => group.ticker)).toEqual(["AAPL"]);
  });

  it("sets empty when nothing changed", () => {
    const brief = buildBrief({ events: [], since: SINCE, maxItems: BRIEF_MAX_ITEMS });
    expect(brief).toEqual({ items: [], groups: [], empty: true, omitted: 0 });
  });

  it("sets empty when every event is older than since", () => {
    const brief = buildBrief({
      events: [event({ occurredAt: "2026-12-01T00:00:00.000Z" })],
      since: SINCE,
      maxItems: BRIEF_MAX_ITEMS,
    });
    expect(brief.empty).toBe(true);
  });

  it("ranks by kind priority (filing, insider, price, news) and then newest first", () => {
    const brief = buildBrief({
      events: [
        event({
          ticker: "T0",
          kind: "news",
          occurredAt: "2026-12-11T09:00:00.000Z",
          source: { id: "news", url: "https://example.com/n" },
        }),
        event({
          ticker: "T1",
          kind: "price",
          occurredAt: "2026-12-11T09:00:00.000Z",
          source: { id: "price", url: "https://example.com/p" },
        }),
        event({
          ticker: "T2",
          kind: "insider",
          occurredAt: "2026-12-11T09:00:00.000Z",
          source: { id: "insider", url: "https://example.com/i" },
        }),
        event({
          ticker: "T3",
          kind: "filing",
          occurredAt: "2026-12-11T07:00:00.000Z",
          source: { id: "filing-old", url: "https://example.com/f1" },
        }),
        event({
          ticker: "T4",
          kind: "filing",
          occurredAt: "2026-12-11T08:00:00.000Z",
          source: { id: "filing-new", url: "https://example.com/f2" },
        }),
      ],
      since: SINCE,
      maxItems: BRIEF_MAX_ITEMS,
    });
    expect(brief.items.map((item) => item.source.id)).toEqual(["filing-new", "filing-old", "insider", "price", "news"]);
  });

  it("applies the cap after ranking, so the highest-ranked events survive", () => {
    const news = Array.from({ length: 5 }, (_, i) =>
      event({ kind: "news", source: { id: `news-${i}`, url: `https://example.com/n${i}` } }),
    );
    const filing = event({ kind: "filing", source: { id: "filing", url: "https://example.com/f" } });
    const brief = buildBrief({ events: [...news, filing], since: SINCE, maxItems: 3 });
    expect(brief.items).toHaveLength(3);
    expect(brief.items[0]?.source.id).toBe("filing");
  });

  it("builds groups only from the capped items", () => {
    const brief = buildBrief({
      events: [
        event({ ticker: "AAPL", kind: "filing", source: { id: "a", url: "https://example.com/a" } }),
        event({ ticker: "MSFT", kind: "news", source: { id: "m", url: "https://example.com/m" } }),
      ],
      since: SINCE,
      maxItems: 1,
    });
    expect(brief.groups.map((group) => group.ticker)).toEqual(["AAPL"]);
  });

  it("refuses an event with no source", () => {
    const uncited = { ...event(), source: undefined } as unknown as BriefEvent;
    expect(() => buildBrief({ events: [uncited], since: SINCE, maxItems: BRIEF_MAX_ITEMS })).toThrow();
  });

  it("refuses an event whose source has an empty id or url", () => {
    const blank = event({ source: { id: "", url: "" } });
    expect(() => buildBrief({ events: [blank], since: SINCE, maxItems: BRIEF_MAX_ITEMS })).toThrow();
  });

  it("gives every ticker group a thesisVerdict that defaults to null", () => {
    const brief = buildBrief({ events: [event()], since: SINCE, maxItems: BRIEF_MAX_ITEMS });
    expect(brief.groups[0]?.thesisVerdict).toBeNull();
  });

  it("caps each ticker before the overall cap, so a quiet ticker that changed still appears", () => {
    const busy = Array.from({ length: 9 }, (_, i) =>
      event({ ticker: "NVDA", kind: "filing", source: { id: `nvda-${i}`, url: `https://example.com/nvda${i}` } }),
    );
    const quiet = event({ ticker: "AAPL", kind: "news", source: { id: "aapl-1", url: "https://example.com/aapl" } });
    const brief = buildBrief({ events: [...busy, quiet], since: SINCE, maxItems: BRIEF_MAX_ITEMS });

    expect(brief.groups.map((group) => group.ticker).sort()).toEqual(["AAPL", "NVDA"]);
    expect(brief.items.filter((item) => item.ticker === "NVDA")).toHaveLength(BRIEF_MAX_PER_TICKER);
    expect(brief.items.some((item) => item.source.id === "aapl-1")).toBe(true);
  });

  it("counts every event left out by either cap in omitted", () => {
    const busy = Array.from({ length: 9 }, (_, i) =>
      event({ ticker: "NVDA", kind: "filing", source: { id: `nvda-${i}`, url: `https://example.com/nvda${i}` } }),
    );
    const quiet = event({ ticker: "AAPL", kind: "news", source: { id: "aapl-1", url: "https://example.com/aapl" } });
    const brief = buildBrief({ events: [...busy, quiet], since: SINCE, maxItems: BRIEF_MAX_ITEMS });

    expect(brief.items).toHaveLength(BRIEF_MAX_PER_TICKER + 1);
    expect(brief.omitted).toBe(9 - BRIEF_MAX_PER_TICKER);
  });

  it("counts events cut by the overall cap in omitted, but not events older than since", () => {
    const events = [
      ...["A", "B", "C"].map((ticker) =>
        event({ ticker, source: { id: ticker, url: `https://example.com/${ticker}` } }),
      ),
      event({
        ticker: "D",
        occurredAt: "2026-12-01T00:00:00.000Z",
        source: { id: "old", url: "https://example.com/old" },
      }),
    ];
    const brief = buildBrief({ events, since: SINCE, maxItems: 2 });

    expect(brief.items).toHaveLength(2);
    expect(brief.omitted).toBe(1);
  });

  it("sets omitted to 0 when nothing was cut", () => {
    expect(buildBrief({ events: [event()], since: SINCE, maxItems: BRIEF_MAX_ITEMS }).omitted).toBe(0);
  });

  it("refuses a since that is not a UTC ISO datetime, instead of reporting nothing changed", () => {
    for (const since of ["yesterday", "", "2026-12-10"]) {
      expect(() => buildBrief({ events: [event()], since, maxItems: BRIEF_MAX_ITEMS })).toThrow();
    }
  });

  it("refuses a source url that is not https", () => {
    for (const url of ["http://example.com/a", "javascript:alert(1)", "ftp://example.com/a", "not a url"]) {
      const bad = event({ source: { id: "x", url } });
      expect(() => buildBrief({ events: [bad], since: SINCE, maxItems: BRIEF_MAX_ITEMS })).toThrow();
    }
  });
});
