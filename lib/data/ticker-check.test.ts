import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FUND_TICKERS_URL, TICKERS_URL, fakeFetch, forbidGlobalFetch, readFixture } from "./fixtures/edgar/fixtures";
import { createEdgarClient, type EdgarClient } from "./edgar";
import { checkTickers } from "./ticker-check";

describe("checkTickers: EDGAR companies and funds", () => {
  function edgarSetup(options: {
    company?: (ticker: string) => Promise<string | null>;
    fund?: (ticker: string) => Promise<boolean>;
  }) {
    const lookupCik = vi.fn(options.company ?? (async () => null));
    const isFundTicker = vi.fn(options.fund ?? (async () => false));
    const deps = { edgar: { lookupCik, isFundTicker } as Pick<EdgarClient, "lookupCik" | "isFundTicker"> };
    return { deps, lookupCik, isFundTicker };
  }

  const down = async (): Promise<never> => {
    throw new Error("SEC down");
  };

  describe("with the real EDGAR client over fixtures", () => {
    beforeEach(forbidGlobalFetch);
    afterEach(() => vi.unstubAllGlobals());

    function realEdgar() {
      return createEdgarClient({
        userAgent: "StockSonar test@example.com",
        fetch: fakeFetch({
          [TICKERS_URL]: readFixture("company-tickers.json"),
          [FUND_TICKERS_URL]: readFixture("company-tickers-mf.json"),
        }),
        sleep: async () => {},
      });
    }

    it("SPY is known from the companies file", async () => {
      await expect(checkTickers(["SPY"], { edgar: realEdgar() })).resolves.toEqual({ SPY: "known" });
    });

    it("BRK.B, our stored form, is known via EDGAR (which lists BRK-B)", async () => {
      await expect(checkTickers(["BRK.B"], { edgar: realEdgar() })).resolves.toEqual({ "BRK.B": "known" });
    });

    it("QQQ and VOO are known from the funds file", async () => {
      await expect(checkTickers(["QQQ", "VOO"], { edgar: realEdgar() })).resolves.toEqual({
        QQQ: "known",
        VOO: "known",
      });
    });

    it("a ticker in neither file is unknown", async () => {
      await expect(checkTickers(["NOPE"], { edgar: realEdgar() })).resolves.toEqual({ NOPE: "unknown" });
    });
  });

  it("a company hit is known without a fund lookup", async () => {
    const { deps, isFundTicker } = edgarSetup({ company: async () => "0000320193" });

    await expect(checkTickers(["AAPL"], deps)).resolves.toEqual({ AAPL: "known" });
    expect(isFundTicker).not.toHaveBeenCalled();
  });

  it("a company miss with a fund hit is known", async () => {
    const { deps } = edgarSetup({ fund: async () => true });

    await expect(checkTickers(["QQQ"], deps)).resolves.toEqual({ QQQ: "known" });
  });

  it("both answering no is unknown", async () => {
    const { deps } = edgarSetup({});

    await expect(checkTickers(["NOPE"], deps)).resolves.toEqual({ NOPE: "unknown" });
  });

  it.each([
    ["the company lookup failing and the fund list saying no", { company: down }],
    ["the fund lookup failing and the company lookup saying no", { fund: down }],
    ["both failing", { company: down, fund: down }],
  ])("is unverified with %s", async (_label, options) => {
    const { deps } = edgarSetup(options);

    await expect(checkTickers(["NOPE"], deps)).resolves.toEqual({ NOPE: "unverified" });
  });

  it("a hit on one source wins over an error on the other", async () => {
    const companyHit = edgarSetup({ company: async () => "0000320193", fund: down });
    const fundHit = edgarSetup({ company: down, fund: async () => true });

    await expect(checkTickers(["AAPL"], companyHit.deps)).resolves.toEqual({ AAPL: "known" });
    await expect(checkTickers(["QQQ"], fundHit.deps)).resolves.toEqual({ QQQ: "known" });
  });

  describe("a failed list is not retried within one check", () => {
    it("a failing company list is tried once and the rest are unverified", async () => {
      const { deps, lookupCik } = edgarSetup({ company: down });

      const result = await checkTickers(["AAA", "BBB", "CCC"], deps);

      expect(result).toEqual({ AAA: "unverified", BBB: "unverified", CCC: "unverified" });
      expect(lookupCik).toHaveBeenCalledTimes(1);
    });

    it("a failing fund list is tried once", async () => {
      const { deps, isFundTicker } = edgarSetup({ fund: down });

      const result = await checkTickers(["AAA", "BBB", "CCC"], deps);

      expect(result).toEqual({ AAA: "unverified", BBB: "unverified", CCC: "unverified" });
      expect(isFundTicker).toHaveBeenCalledTimes(1);
    });

    it("both failing: one attempt on each list", async () => {
      const { deps, lookupCik, isFundTicker } = edgarSetup({ company: down, fund: down });

      const result = await checkTickers(["AAA", "BBB", "CCC"], deps);

      expect(result).toEqual({ AAA: "unverified", BBB: "unverified", CCC: "unverified" });
      expect(lookupCik).toHaveBeenCalledTimes(1);
      expect(isFundTicker).toHaveBeenCalledTimes(1);
    });

    it("the working list still answers when the other one failed", async () => {
      const { deps } = edgarSetup({ company: down, fund: async (ticker) => ticker === "QQQ" });

      await expect(checkTickers(["AAA", "QQQ", "BBB"], deps)).resolves.toEqual({
        AAA: "unverified",
        QQQ: "known",
        BBB: "unverified",
      });
    });

    it("a new check tries the failed list again", async () => {
      const { deps, lookupCik } = edgarSetup({ company: down });

      await checkTickers(["AAA", "BBB"], deps);
      await checkTickers(["AAA", "BBB"], deps);

      expect(lookupCik).toHaveBeenCalledTimes(2);
    });
  });

  it("looks each distinct ticker up once per source", async () => {
    const { deps, lookupCik, isFundTicker } = edgarSetup({});

    const result = await checkTickers(["AAA", "BBB", "AAA", "BBB", "AAA"], deps);

    expect(Object.keys(result)).toEqual(["AAA", "BBB"]);
    expect(lookupCik).toHaveBeenCalledTimes(2);
    expect(isFundTicker).toHaveBeenCalledTimes(2);
  });
});
