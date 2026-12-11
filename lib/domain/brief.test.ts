import { describe, expect, it } from "vitest";
import { BRIEF_MAX_ITEMS, buildBrief, type BriefEvent } from "./brief";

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
        event({ ticker: "MSFT", occurredAt: "2026-12-01T00:00:00.000Z", source: { id: "m", url: "https://example.com/m" } }),
      ],
      since: SINCE,
      maxItems: BRIEF_MAX_ITEMS,
    });
    expect(brief.groups.map((group) => group.ticker)).toEqual(["AAPL"]);
  });

  it("sets empty when nothing changed", () => {
    const brief = buildBrief({ events: [], since: SINCE, maxItems: BRIEF_MAX_ITEMS });
    expect(brief).toEqual({ items: [], groups: [], empty: true });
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
        event({ kind: "news", occurredAt: "2026-12-11T09:00:00.000Z", source: { id: "news", url: "https://example.com/n" } }),
        event({ kind: "price", occurredAt: "2026-12-11T09:00:00.000Z", source: { id: "price", url: "https://example.com/p" } }),
        event({ kind: "insider", occurredAt: "2026-12-11T09:00:00.000Z", source: { id: "insider", url: "https://example.com/i" } }),
        event({ kind: "filing", occurredAt: "2026-12-11T07:00:00.000Z", source: { id: "filing-old", url: "https://example.com/f1" } }),
        event({ kind: "filing", occurredAt: "2026-12-11T08:00:00.000Z", source: { id: "filing-new", url: "https://example.com/f2" } }),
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

  it("gives every ticker group a thesisStatus that defaults to null", () => {
    const brief = buildBrief({ events: [event()], since: SINCE, maxItems: BRIEF_MAX_ITEMS });
    expect(brief.groups[0]?.thesisStatus).toBeNull();
  });
});
