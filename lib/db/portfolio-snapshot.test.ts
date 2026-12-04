import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PositionRow } from "@/lib/domain/positions";
import { EdgarError } from "@/lib/data/edgar-error";
import { MarketDataError } from "@/lib/data/market-error";
import { getPortfolioSnapshot, MAX_QUOTE_LOOKUPS } from "./portfolio-snapshot";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => ({
  requireUser: vi.fn(),
  listMyPositions: vi.fn(),
  canUseMarketData: vi.fn(),
  getMarketClient: vi.fn(),
  getQuote: vi.fn(),
  getEdgarClient: vi.fn(),
  lookupCik: vi.fn(),
  getCompanyProfile: vi.fn(),
}));

vi.mock("./current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("./positions", () => ({ listMyPositions: fake.listMyPositions }));
vi.mock("@/lib/data/market-access", () => ({ canUseMarketData: fake.canUseMarketData }));
vi.mock("@/lib/data/market", () => ({ getMarketClient: fake.getMarketClient }));
vi.mock("@/lib/data/edgar", () => ({ getEdgarClient: fake.getEdgarClient }));

const USER_ID = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";

function position(ticker: string, quantity: string, costBasisCents: number): PositionRow {
  return {
    id: "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44",
    user_id: USER_ID,
    ticker,
    quantity,
    cost_basis_cents: costBasisCents,
    source: "csv",
    created_at: "2026-12-01T00:00:00+00:00",
    updated_at: "2026-12-01T00:00:00+00:00",
  };
}

function quote(ticker: string, priceCents: number, asOf = "2026-12-02T14:31:00.000Z") {
  return { ticker, priceCents, previousCloseCents: priceCents, asOf };
}

beforeEach(() => {
  vi.resetAllMocks();
  fake.requireUser.mockResolvedValue({ id: USER_ID });
  fake.canUseMarketData.mockReturnValue(true);
  fake.getMarketClient.mockReturnValue({ getQuote: fake.getQuote });
  fake.getEdgarClient.mockReturnValue({
    lookupCik: fake.lookupCik,
    getCompanyProfile: fake.getCompanyProfile,
  });
  fake.lookupCik.mockResolvedValue("0000000001");
  fake.getCompanyProfile.mockResolvedValue({ sic: "3571" });
});

describe("getPortfolioSnapshot", () => {
  it("values priced positions and carries each quote's asOf through", async () => {
    fake.listMyPositions.mockResolvedValue([position("AAPL", "10", 100_000), position("MSFT", "2", 50_000)]);
    fake.getQuote.mockImplementation(async (ticker: string) =>
      ticker === "AAPL"
        ? quote("AAPL", 15_000, "2026-12-02T14:31:00.000Z")
        : quote("MSFT", 40_000, "2026-12-02T14:30:00.000Z"),
    );

    const snapshot = await getPortfolioSnapshot();

    expect(snapshot.marketData).toBe("enabled");
    if (snapshot.marketData !== "enabled") return;
    expect(snapshot.rows.map((r) => [r.ticker, r.valueCents, r.asOf])).toEqual([
      ["AAPL", 150_000, "2026-12-02T14:31:00.000Z"],
      ["MSFT", 80_000, "2026-12-02T14:30:00.000Z"],
    ]);
    expect(snapshot.totals).toMatchObject({ valueCents: 230_000, costBasisCents: 150_000 });
    expect(snapshot.unpricedTickers).toEqual([]);
  });

  it("keeps the other positions when one quote fails", async () => {
    fake.listMyPositions.mockResolvedValue([position("AAPL", "10", 100_000), position("MSFT", "2", 50_000)]);
    fake.getQuote.mockImplementation(async (ticker: string) => {
      if (ticker === "MSFT") throw new Error("rate limited");
      return quote("AAPL", 15_000);
    });

    const snapshot = await getPortfolioSnapshot();

    if (snapshot.marketData !== "enabled") throw new Error("expected enabled");
    expect(snapshot.unpricedTickers).toEqual(["MSFT"]);
    expect(snapshot.rows.find((r) => r.ticker === "MSFT")).toMatchObject({
      priceCents: null,
      valueCents: null,
      asOf: null,
    });
    expect(snapshot.rows.find((r) => r.ticker === "AAPL")?.valueCents).toBe(150_000);
    expect(snapshot.totals?.valueCents).toBe(150_000);
  });

  it("treats an unknown ticker (null quote) as unpriced", async () => {
    fake.listMyPositions.mockResolvedValue([position("ZZZZ", "1", 100)]);
    fake.getQuote.mockResolvedValue(null);

    const snapshot = await getPortfolioSnapshot();

    if (snapshot.marketData !== "enabled") throw new Error("expected enabled");
    expect(snapshot.unpricedTickers).toEqual(["ZZZZ"]);
    expect(snapshot.totals).toBeNull();
  });

  it("makes no market or EDGAR calls for a user who is not allowed", async () => {
    fake.canUseMarketData.mockReturnValue(false);
    fake.listMyPositions.mockResolvedValue([position("AAPL", "10", 100_000)]);

    const snapshot = await getPortfolioSnapshot();

    expect(fake.canUseMarketData).toHaveBeenCalledWith(USER_ID);
    expect(fake.getMarketClient).not.toHaveBeenCalled();
    expect(fake.getQuote).not.toHaveBeenCalled();
    expect(fake.getEdgarClient).not.toHaveBeenCalled();
    expect(snapshot).toEqual({
      marketData: "disabled",
      positions: [{ ticker: "AAPL", quantity: "10", costBasisCents: 100_000 }],
    });
  });

  it("leaves a position unclassified when the SIC lookup fails", async () => {
    fake.listMyPositions.mockResolvedValue([position("AAPL", "10", 100_000), position("MSFT", "2", 50_000)]);
    fake.getQuote.mockImplementation(async (ticker: string) => quote(ticker, 10_000));
    fake.lookupCik.mockImplementation(async (ticker: string) => {
      if (ticker === "MSFT") throw new Error("EDGAR down");
      return "0000000001";
    });

    const snapshot = await getPortfolioSnapshot();

    if (snapshot.marketData !== "enabled") throw new Error("expected enabled");
    expect(snapshot.rows.map((r) => [r.ticker, r.sector])).toEqual([
      ["AAPL", "Technology"],
      ["MSFT", null],
    ]);
  });

  it("leaves a position unclassified when EDGAR has no CIK or no SIC", async () => {
    fake.listMyPositions.mockResolvedValue([position("AAPL", "10", 100_000), position("MSFT", "2", 50_000)]);
    fake.getQuote.mockImplementation(async (ticker: string) => quote(ticker, 10_000));
    fake.lookupCik.mockImplementation(async (ticker: string) => (ticker === "AAPL" ? null : "0000000002"));
    fake.getCompanyProfile.mockResolvedValue({ sic: null });

    const snapshot = await getPortfolioSnapshot();

    if (snapshot.marketData !== "enabled") throw new Error("expected enabled");
    expect(snapshot.rows.map((r) => r.sector)).toEqual([null, null]);
  });

  it("does not look up sectors for unpriced positions", async () => {
    fake.listMyPositions.mockResolvedValue([position("ZZZZ", "1", 100)]);
    fake.getQuote.mockResolvedValue(null);

    await getPortfolioSnapshot();

    expect(fake.lookupCik).not.toHaveBeenCalled();
  });

  it("includes concentration warnings", async () => {
    fake.listMyPositions.mockResolvedValue([position("AAPL", "10", 100_000)]);
    fake.getQuote.mockResolvedValue(quote("AAPL", 15_000));

    const snapshot = await getPortfolioSnapshot();

    if (snapshot.marketData !== "enabled") throw new Error("expected enabled");
    expect(snapshot.warnings.map((w) => w.kind)).toEqual(["position", "sector"]);
  });

  it("looks up at most MAX_QUOTE_LOOKUPS quotes per render; the rest show as unpriced", async () => {
    const tickers = Array.from({ length: MAX_QUOTE_LOOKUPS + 3 }, (_, i) => `T${i}`);
    fake.listMyPositions.mockResolvedValue(tickers.map((t) => position(t, "1", 100)));
    fake.getQuote.mockImplementation(async (ticker: string) => quote(ticker, 200));

    const snapshot = await getPortfolioSnapshot();

    if (snapshot.marketData !== "enabled") throw new Error("expected enabled");
    expect(fake.getQuote).toHaveBeenCalledTimes(MAX_QUOTE_LOOKUPS);
    expect(snapshot.unpricedTickers).toEqual(tickers.slice(MAX_QUOTE_LOOKUPS));
    expect(snapshot.rows).toHaveLength(tickers.length);
  });

  it("logs only the error kind when a quote or sector lookup fails, never the message or key", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    fake.listMyPositions.mockResolvedValue([position("AAPL", "1", 100), position("MSFT", "1", 100)]);
    fake.getQuote.mockImplementation(async (ticker: string) => {
      if (ticker === "MSFT") throw new MarketDataError("config", "FINNHUB_API_KEY=sekret-123 is bad");
      return quote(ticker, 200);
    });
    fake.lookupCik.mockRejectedValue(new EdgarError("http", "403 for https://x?token=sekret-123"));

    await getPortfolioSnapshot();

    const logged = spy.mock.calls.flat().join(" ");
    spy.mockRestore();
    expect(logged).toContain("MarketDataError:config");
    expect(logged).toContain("EdgarError:http");
    expect(logged).not.toContain("sekret");
    expect(logged).not.toContain("FINNHUB_API_KEY");
  });

  it("returns an empty enabled snapshot for a user with no positions", async () => {
    fake.listMyPositions.mockResolvedValue([]);

    const snapshot = await getPortfolioSnapshot();

    expect(snapshot).toMatchObject({ marketData: "enabled", rows: [], totals: null, warnings: [] });
    expect(fake.getQuote).not.toHaveBeenCalled();
  });
});
