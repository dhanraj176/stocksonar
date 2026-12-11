import { afterEach, describe, expect, it, vi } from "vitest";
import { canImportScreenshots } from "./screenshot-access";

vi.mock("server-only", () => ({}));

const ALICE = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";
const BOB = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";

describe("canImportScreenshots", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows a listed user id", () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", `${ALICE},${BOB}`);

    expect(canImportScreenshots(ALICE)).toBe(true);
    expect(canImportScreenshots(BOB)).toBe(true);
  });

  it("refuses an unlisted user id", () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", ALICE);

    expect(canImportScreenshots(BOB)).toBe(false);
  });

  it("trims whitespace around ids and ignores empty entries", () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", ` ${ALICE} , ,${BOB},`);

    expect(canImportScreenshots(ALICE)).toBe(true);
    expect(canImportScreenshots(BOB)).toBe(true);
    expect(canImportScreenshots("")).toBe(false);
  });

  it("allows nobody when the variable is empty, blank or unset", () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", "");
    expect(canImportScreenshots(ALICE)).toBe(false);

    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", "   ");
    expect(canImportScreenshots(ALICE)).toBe(false);
    expect(canImportScreenshots("")).toBe(false);

    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", undefined);
    expect(canImportScreenshots(ALICE)).toBe(false);
  });

  it("matches whole ids only", () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", ALICE);

    expect(canImportScreenshots(ALICE.slice(0, 8))).toBe(false);
    expect(canImportScreenshots(ALICE.toUpperCase())).toBe(false);
  });

  it("reads the variable on every call", () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", "");
    expect(canImportScreenshots(ALICE)).toBe(false);

    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", ALICE);
    expect(canImportScreenshots(ALICE)).toBe(true);
  });
});
