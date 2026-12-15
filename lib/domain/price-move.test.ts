import { describe, expect, it } from "vitest";
import { PRICE_MOVE_THRESHOLD_BPS, priceMoveEvent, type PriceQuote } from "./price-move";

const source = { id: "quote-AAPL", url: "https://finnhub.io/api/v1/quote?symbol=AAPL" };

function quote(overrides: Partial<PriceQuote> = {}): PriceQuote {
  return {
    ticker: "AAPL",
    priceCents: 10000,
    previousCloseCents: 10000,
    asOf: "2026-12-11T14:30:00.000Z",
    ...overrides,
  };
}

describe("priceMoveEvent", () => {
  it("uses a 3% default threshold", () => {
    expect(PRICE_MOVE_THRESHOLD_BPS).toBe(300);
  });

  it("gives no event below the threshold", () => {
    expect(priceMoveEvent(quote({ priceCents: 10299 }), { thresholdBps: 300, source })).toBeNull();
  });

  it("gives an event at exactly the threshold (up)", () => {
    const event = priceMoveEvent(quote({ priceCents: 10300 }), { thresholdBps: 300, source });
    expect(event).toMatchObject({ ticker: "AAPL", kind: "price", occurredAt: "2026-12-11T14:30:00.000Z", source });
    expect(event?.summary).toContain("+3.00%");
  });

  it("gives an event above the threshold (down)", () => {
    const event = priceMoveEvent(quote({ priceCents: 9500 }), { thresholdBps: 300, source });
    expect(event?.kind).toBe("price");
    expect(event?.summary).toContain("-5.00%");
  });

  it("gives an event at exactly the threshold (down)", () => {
    expect(priceMoveEvent(quote({ priceCents: 9700 }), { thresholdBps: 300, source })).not.toBeNull();
  });

  it("gives no event when the previous close is zero", () => {
    expect(priceMoveEvent(quote({ previousCloseCents: 0, priceCents: 500 }), { thresholdBps: 300, source })).toBeNull();
  });

  it("states the move as facts, with no advice", () => {
    const summary = priceMoveEvent(quote({ priceCents: 9500 }), { thresholdBps: 300, source })?.summary ?? "";
    expect(summary).toMatch(/\$100\.00/);
    expect(summary).toMatch(/\$95\.00/);
    expect(summary.toLowerCase()).not.toMatch(/\b(buy|sell)\b/);
  });
});
