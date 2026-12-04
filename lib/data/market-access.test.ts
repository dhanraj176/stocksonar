import { afterEach, describe, expect, it, vi } from "vitest";
import { canUseMarketData } from "./market-access";

vi.mock("server-only", () => ({}));

const ALICE = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";
const BOB = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";

describe("canUseMarketData", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows a listed user id", () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", `${ALICE},${BOB}`);

    expect(canUseMarketData(ALICE)).toBe(true);
    expect(canUseMarketData(BOB)).toBe(true);
  });

  it("refuses an unlisted user id", () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", ALICE);

    expect(canUseMarketData(BOB)).toBe(false);
  });

  it("trims whitespace around ids and ignores empty entries", () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", ` ${ALICE} , ,${BOB},`);

    expect(canUseMarketData(ALICE)).toBe(true);
    expect(canUseMarketData(BOB)).toBe(true);
    expect(canUseMarketData("")).toBe(false);
  });

  it("allows nobody when the variable is empty, blank or unset", () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", "");
    expect(canUseMarketData(ALICE)).toBe(false);

    vi.stubEnv("MARKET_DATA_USER_IDS", "   ");
    expect(canUseMarketData(ALICE)).toBe(false);
    expect(canUseMarketData("")).toBe(false);

    vi.stubEnv("MARKET_DATA_USER_IDS", undefined);
    expect(canUseMarketData(ALICE)).toBe(false);
  });

  it("matches whole ids only", () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", ALICE);

    expect(canUseMarketData(ALICE.slice(0, 8))).toBe(false);
    expect(canUseMarketData(ALICE.toUpperCase())).toBe(false);
  });

  it("reads the variable on every call", () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", "");
    expect(canUseMarketData(ALICE)).toBe(false);

    vi.stubEnv("MARKET_DATA_USER_IDS", ALICE);
    expect(canUseMarketData(ALICE)).toBe(true);
  });
});
