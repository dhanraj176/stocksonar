import { beforeEach, describe, expect, it, vi } from "vitest";
import { openReport } from "./actions";

const fake = vi.hoisted(() => ({
  requireUser: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  }),
}));

vi.mock("@/lib/db/current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("next/navigation", () => ({ redirect: fake.redirect }));

function form(ticker: string | null): FormData {
  const data = new FormData();
  if (ticker !== null) data.set("ticker", ticker);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  fake.requireUser.mockResolvedValue({ id: "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11", email: "a@example.com" });
});

describe("openReport", () => {
  it.each([
    ["brk.b", "/reports/BRK-B"],
    [" aapl ", "/reports/AAPL"],
    ["BRK-B", "/reports/BRK-B"],
  ])("redirects %j to %s", async (ticker, path) => {
    await expect(openReport(undefined, form(ticker))).rejects.toThrow(`NEXT_REDIRECT ${path}`);
    expect(fake.redirect).toHaveBeenCalledExactlyOnceWith(path);
  });

  it.each([
    ["punctuation", "!!!"],
    ["an empty field", ""],
    ["a missing field", null],
  ])("returns an error for %s without redirecting", async (_label, ticker) => {
    expect(await openReport(undefined, form(ticker))).toEqual({ error: "Enter a ticker like AAPL or BRK.B." });
    expect(fake.redirect).not.toHaveBeenCalled();
  });

  it("checks the user first, and a signed-out user goes to login without a report redirect", async () => {
    fake.requireUser.mockImplementation(async () => fake.redirect("/login"));

    await expect(openReport(undefined, form("AAPL"))).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.redirect).toHaveBeenCalledExactlyOnceWith("/login");
  });
});
