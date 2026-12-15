import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ThesisRecord } from "@/lib/db/theses";
import type { Evidence } from "@/lib/domain/thesis";
import { checkThesis, dismissThesisAlert, saveThesis } from "./thesis-actions";

const fake = vi.hoisted(() => {
  class TooManyThesesError extends Error {}
  return {
    TooManyThesesError,
    requireUser: vi.fn(),
    redirect: vi.fn((path: string) => {
      throw new Error(`NEXT_REDIRECT ${path}`);
    }),
    getMyThesis: vi.fn(),
    saveMyThesis: vi.fn(),
    claimMyThesisCheck: vi.fn(),
    saveThesisCheckAsServer: vi.fn(),
    dismissMyThesisAlert: vi.fn(),
    runThesisCheck: vi.fn(),
    checkReportProvider: vi.fn(),
    getThesisWriter: vi.fn(),
    fetchSources: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("next/navigation", () => ({
  redirect: fake.redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
  },
}));
vi.mock("@/lib/db/theses", () => ({
  TooManyThesesError: fake.TooManyThesesError,
  getMyThesis: fake.getMyThesis,
  saveMyThesis: fake.saveMyThesis,
  claimMyThesisCheck: fake.claimMyThesisCheck,
  saveThesisCheckAsServer: fake.saveThesisCheckAsServer,
  dismissMyThesisAlert: fake.dismissMyThesisAlert,
}));
vi.mock("./[ticker]/run-thesis-check", () => ({ runThesisCheck: fake.runThesisCheck }));
vi.mock("@/lib/agents/report-provider", () => ({
  checkReportProvider: fake.checkReportProvider,
  getThesisWriter: fake.getThesisWriter,
}));
vi.mock("@/lib/agents/report-sources", () => ({ getReportSources: () => fake.fetchSources }));

const USER = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";
const OTHER_USER = "0b7a4c2e-9d13-4f58-8a6b-2c1e5f7d9a30";

const evidence: Evidence = {
  items: [{ stance: "against", text: "The CFO sold shares.", sourceIds: ["edgar:1"] }],
  sources: [{ id: "edgar:1", url: "https://www.sec.gov/1" }],
};

const saved: ThesisRecord = {
  ticker: "AAPL",
  thesis: "Insiders keep buying.",
  verdict: null,
  evidence: null,
  checkedAt: null,
  checkStartedAt: null,
  dismissedSourceIds: [],
};

const weakened: ThesisRecord = {
  ...saved,
  verdict: "weakened",
  evidence,
  checkedAt: "2026-12-12T14:00:20.123Z",
  checkStartedAt: "2026-12-12T14:00:00.000Z",
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function signedOut() {
  fake.requireUser.mockImplementation(async () => fake.redirect("/login"));
}

beforeEach(() => {
  vi.clearAllMocks();
  fake.requireUser.mockResolvedValue({ id: USER, email: "a@example.com" });
});

describe("saveThesis", () => {
  it("saves the trimmed text for the canonical ticker and returns the saved thesis", async () => {
    fake.saveMyThesis.mockResolvedValue(saved);

    expect(await saveThesis(undefined, form({ ticker: "aapl", thesis: "  Insiders keep buying.\n" }))).toEqual({
      status: "saved",
      thesis: saved,
    });
    expect(fake.saveMyThesis).toHaveBeenCalledExactlyOnceWith("AAPL", "Insiders keep buying.");
  });

  it("sends a signed-out user to login before reading the form", async () => {
    signedOut();
    const data = form({ ticker: "AAPL", thesis: "x" });
    const get = vi.spyOn(data, "get");

    await expect(saveThesis(undefined, data)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(get).not.toHaveBeenCalled();
    expect(fake.saveMyThesis).not.toHaveBeenCalled();
  });

  it.each([
    ["empty text", "   ", "Write your thesis in 1 to 500 characters."],
    ["501 characters", "a".repeat(501), "Write your thesis in 1 to 500 characters."],
    ["a zero-width space", "Insiders​keep buying.", "Remove invisible or text-direction characters from your thesis."],
    [
      "a right-to-left override",
      "Insiders ‮keep buying.",
      "Remove invisible or text-direction characters from your thesis.",
    ],
  ])("returns the field error for %s without saving", async (_name, thesis, error) => {
    expect(await saveThesis(undefined, form({ ticker: "AAPL", thesis }))).toEqual({ status: "error", error });
    expect(fake.saveMyThesis).not.toHaveBeenCalled();
  });

  it("refuses an invalid ticker without saving", async () => {
    expect(await saveThesis(undefined, form({ ticker: "../etc", thesis: "x" }))).toEqual({
      status: "error",
      error: "That isn't a valid ticker. Use a symbol like AAPL or BRK.B.",
    });
    expect(fake.saveMyThesis).not.toHaveBeenCalled();
  });

  it("gives the 30-thesis text when the cap refuses the save", async () => {
    fake.saveMyThesis.mockRejectedValue(new fake.TooManyThesesError("cap"));

    expect(await saveThesis(undefined, form({ ticker: "AAPL", thesis: "x" }))).toEqual({
      status: "error",
      error: "You can save up to 30 theses. Edit one you already have.",
    });
  });

  it("gives fixed text for any other failure, never the error's own", async () => {
    fake.saveMyThesis.mockRejectedValue(new Error("relation theses does not exist"));

    expect(await saveThesis(undefined, form({ ticker: "AAPL", thesis: "x" }))).toEqual({
      status: "error",
      error: "We couldn't save your thesis. Try again.",
    });
  });

  it("rethrows a redirect from the save (the session ended)", async () => {
    fake.saveMyThesis.mockImplementation(async () => fake.redirect("/login"));

    await expect(saveThesis(undefined, form({ ticker: "AAPL", thesis: "x" }))).rejects.toThrow("NEXT_REDIRECT /login");
  });
});

describe("checkThesis", () => {
  it("runs the check with requireUser()'s id and the form's ticker, ignoring a userId field", async () => {
    fake.runThesisCheck.mockResolvedValue({ kind: "ok", thesis: weakened });

    expect(await checkThesis(undefined, form({ ticker: "aapl", userId: OTHER_USER }))).toEqual({
      status: "checked",
      thesis: weakened,
    });
    expect(fake.runThesisCheck).toHaveBeenCalledExactlyOnceWith(USER, "aapl", {
      getThesis: fake.getMyThesis,
      checkReportProvider: fake.checkReportProvider,
      claimCheck: fake.claimMyThesisCheck,
      fetchSources: fake.fetchSources,
      getThesisWriter: fake.getThesisWriter,
      saveCheck: fake.saveThesisCheckAsServer,
    });
  });

  it("sends a signed-out user to login without running a check", async () => {
    signedOut();

    await expect(checkThesis(undefined, form({ ticker: "AAPL" }))).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.runThesisCheck).not.toHaveBeenCalled();
  });

  it.each<[{ kind: "error"; code: string; retryAt?: string }, string]>([
    [
      { kind: "error", code: "rate-limited", retryAt: "2026-12-12T14:10:20.000Z" },
      "You can check this thesis again after 2026-12-12 14:11 UTC.",
    ],
    [
      { kind: "error", code: "daily-limit", retryAt: "2026-12-13T09:15:00.000Z" },
      "You've used today's 10 thesis checks. You can check again after 2026-12-13 09:15 UTC.",
    ],
    [
      { kind: "error", code: "rejected", retryAt: "2026-12-12T14:02:00.000Z" },
      "This check didn't pass our citation and wording checks, so we're not showing it. Try again later.",
    ],
    [{ kind: "error", code: "no-thesis" }, "Save your thesis before checking it."],
  ])("maps %j to its fixed text", async (outcome, error) => {
    fake.runThesisCheck.mockResolvedValue(outcome);

    expect(await checkThesis(undefined, form({ ticker: "AAPL" }))).toEqual({
      status: "error",
      code: outcome.code,
      error,
      ...(outcome.retryAt ? { retryAt: outcome.retryAt } : {}),
    });
  });

  it("names the canonical ticker for not-found", async () => {
    fake.runThesisCheck.mockResolvedValue({ kind: "error", code: "not-found" });

    expect(await checkThesis(undefined, form({ ticker: "brk.b" }))).toMatchObject({
      error: "We couldn't find SEC filings for BRK-B. Check the ticker and try again.",
    });
  });
});

describe("dismissThesisAlert", () => {
  it("dismisses the check the user saw and returns the updated thesis", async () => {
    const after = { ...weakened, dismissedSourceIds: ["edgar:1"] };
    fake.dismissMyThesisAlert.mockResolvedValue(true);
    fake.getMyThesis.mockResolvedValue(after);

    expect(await dismissThesisAlert(undefined, form({ ticker: "aapl", checkedAt: weakened.checkedAt ?? "" }))).toEqual({
      status: "dismissed",
      thesis: after,
    });
    expect(fake.dismissMyThesisAlert).toHaveBeenCalledExactlyOnceWith("AAPL", "2026-12-12T14:00:20.123Z");
  });

  it("sends a signed-out user to login without dismissing", async () => {
    signedOut();

    await expect(
      dismissThesisAlert(undefined, form({ ticker: "AAPL", checkedAt: "2026-12-12T14:00:20.123Z" })),
    ).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.dismissMyThesisAlert).not.toHaveBeenCalled();
  });

  it("says the alert changed when the guarded update matched nothing", async () => {
    fake.dismissMyThesisAlert.mockResolvedValue(false);

    expect(
      await dismissThesisAlert(undefined, form({ ticker: "AAPL", checkedAt: "2026-12-12T14:00:20.123Z" })),
    ).toEqual({
      status: "error",
      error: "This alert changed. Reload to see the latest check.",
    });
    expect(fake.getMyThesis).not.toHaveBeenCalled();
  });

  it.each([
    ["a missing check time", { ticker: "AAPL" }],
    ["an invalid ticker", { ticker: "!!!", checkedAt: "2026-12-12T14:00:20.123Z" }],
  ])("gives fixed text for %s without dismissing", async (_name, fields) => {
    expect(await dismissThesisAlert(undefined, form(fields))).toEqual({
      status: "error",
      error: "We couldn't dismiss this alert. Try again.",
    });
    expect(fake.dismissMyThesisAlert).not.toHaveBeenCalled();
  });

  it("gives fixed text when the dismissal fails", async () => {
    fake.dismissMyThesisAlert.mockRejectedValue(new Error("Could not dismiss the alert."));

    expect(
      await dismissThesisAlert(undefined, form({ ticker: "AAPL", checkedAt: "2026-12-12T14:00:20.123Z" })),
    ).toEqual({
      status: "error",
      error: "We couldn't dismiss this alert. Try again.",
    });
  });
});
