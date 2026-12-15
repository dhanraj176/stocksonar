import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Evidence } from "@/lib/domain/thesis";
import {
  claimMyThesisCheck,
  dismissMyThesisAlert,
  getMyThesis,
  listMyTheses,
  listMyThesisStatuses,
  saveMyThesis,
  saveThesisCheckAsServer,
} from "./theses";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => {
  const state = {
    requireUser: vi.fn(),
    /** Every query-builder call, in order: ["from", ["theses"]], ["eq", ["user_id", "user-a"]], ... */
    calls: [] as [string, unknown[]][],
    /** What each awaited query resolves to, in order. */
    results: [] as { data: unknown; error: unknown }[],
    rpc: vi.fn(),
    adminRpc: vi.fn(),
    createAdmin: vi.fn(),
  };
  const chain = (): Record<string, unknown> => {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order", "upsert", "update", "maybeSingle", "single"]) {
      query[name] = (...args: unknown[]) => {
        state.calls.push([name, args]);
        return query;
      };
    }
    query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(state.results.shift() ?? { data: null, error: null }).then(resolve, reject);
    return query;
  };
  return { ...state, chain };
});

vi.mock("./current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("./server", () => ({
  createServerSupabase: async () => ({
    from: (table: string) => {
      fake.calls.push(["from", [table]]);
      return fake.chain();
    },
    rpc: fake.rpc,
  }),
}));
vi.mock("./admin", () => ({ createAdminSupabase: fake.createAdmin }));

const COLUMNS =
  "user_id, ticker, thesis, verdict, evidence, checked_at, check_started_at, dismissed_source_ids, created_at, updated_at";
const USER_A = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";

const evidence: Evidence = {
  items: [
    { stance: "against", text: "An officer sold shares.", sourceIds: ["edgar:1", "edgar:2"] },
    { stance: "for", text: "A director bought shares.", sourceIds: ["edgar:3"] },
  ],
  sources: [
    { id: "edgar:1", url: "https://www.sec.gov/1" },
    { id: "edgar:2", url: "https://www.sec.gov/2" },
    { id: "edgar:3", url: "https://www.sec.gov/3" },
  ],
};

/** Rows exactly as PostgREST returns them. */
const weakenedRow = {
  user_id: USER_A,
  ticker: "AAPL",
  thesis: "Insiders keep buying.",
  verdict: "weakened",
  evidence,
  // Postgres keeps microseconds; the app shows milliseconds.
  checked_at: "2026-12-12T14:00:20.123456+00:00",
  check_started_at: "2026-12-12T14:00:00+00:00",
  dismissed_source_ids: ["edgar:9"],
  created_at: "2026-12-12T13:00:00+00:00",
  updated_at: "2026-12-12T14:00:20.123+00:00",
};
const uncheckedRow = {
  ...weakenedRow,
  ticker: "BRK-B",
  verdict: null,
  evidence: null,
  checked_at: null,
  check_started_at: null,
  dismissed_source_ids: [],
};
const dismissedRow = { ...weakenedRow, ticker: "MSFT", dismissed_source_ids: ["edgar:1", "edgar:2"] };

const calledNames = () => fake.calls.map(([name]) => name);

beforeEach(() => {
  vi.clearAllMocks();
  fake.calls.length = 0;
  fake.results.length = 0;
  fake.requireUser.mockResolvedValue({ id: "user-a", email: "a@example.com" });
  fake.createAdmin.mockReturnValue({ rpc: fake.adminRpc });
});

describe("listMyThesisStatuses (the contract for #5)", () => {
  it("reads the user's theses in ticker order and maps them to the contract shape", async () => {
    fake.results.push({ data: [weakenedRow, uncheckedRow, dismissedRow], error: null });

    await expect(listMyThesisStatuses()).resolves.toEqual([
      { ticker: "AAPL", verdict: "weakened", checkedAt: "2026-12-12T14:00:20.123Z", alertActive: true },
      { ticker: "BRK-B", verdict: null, checkedAt: null, alertActive: false },
      // Weakened, but every against-source (edgar:1, edgar:2) is dismissed.
      { ticker: "MSFT", verdict: "weakened", checkedAt: "2026-12-12T14:00:20.123Z", alertActive: false },
    ]);
    expect(fake.calls).toEqual([
      ["from", ["theses"]],
      ["select", [COLUMNS]],
      ["eq", ["user_id", "user-a"]],
      ["order", ["ticker"]],
    ]);
  });

  it("does not query when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(listMyThesisStatuses()).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.calls).toEqual([]);
  });

  it("throws a friendly error that keeps the cause when the query fails", async () => {
    const dbError = { message: "permission denied" };
    fake.results.push({ data: null, error: dbError });

    const failure = await listMyThesisStatuses().catch((error: unknown) => error);
    expect(failure).toHaveProperty("message", "Could not load your theses.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws when a row fails the schema, so it is never shown", async () => {
    fake.results.push({ data: [{ ...weakenedRow, verdict: "buy" }], error: null });

    await expect(listMyThesisStatuses()).rejects.toThrow();
  });
});

describe("listMyTheses", () => {
  it("returns camelCase records with the evidence and dismissed ids", async () => {
    fake.results.push({ data: [weakenedRow], error: null });

    await expect(listMyTheses()).resolves.toEqual([
      {
        ticker: "AAPL",
        thesis: "Insiders keep buying.",
        verdict: "weakened",
        evidence,
        checkedAt: "2026-12-12T14:00:20.123Z",
        checkStartedAt: "2026-12-12T14:00:00.000Z",
        dismissedSourceIds: ["edgar:9"],
      },
    ]);
  });
});

describe("getMyThesis", () => {
  it("reads one thesis by user and canonical ticker", async () => {
    fake.results.push({ data: uncheckedRow, error: null });

    await expect(getMyThesis("brk.b")).resolves.toMatchObject({ ticker: "BRK-B", verdict: null, checkStartedAt: null });
    expect(fake.calls).toEqual([
      ["from", ["theses"]],
      ["select", [COLUMNS]],
      ["eq", ["user_id", "user-a"]],
      ["eq", ["ticker", "BRK-B"]],
      ["maybeSingle", []],
    ]);
  });

  it("gives null when there is no thesis", async () => {
    fake.results.push({ data: null, error: null });

    await expect(getMyThesis("AAPL")).resolves.toBeNull();
  });

  it("never queries for an invalid ticker", async () => {
    await expect(getMyThesis("A--B")).rejects.toThrow();
    expect(fake.calls).toEqual([]);
  });

  it("throws a friendly error when the query fails", async () => {
    fake.results.push({ data: null, error: { message: "boom" } });

    await expect(getMyThesis("AAPL")).rejects.toThrow("Could not load your thesis.");
  });
});

describe("saveMyThesis", () => {
  it("upserts the trimmed text with user_id from the session, on (user_id, ticker)", async () => {
    fake.results.push({ data: uncheckedRow, error: null });

    await expect(saveMyThesis("brk.b", "  Insiders keep buying.\n")).resolves.toMatchObject({ ticker: "BRK-B" });
    expect(fake.calls).toEqual([
      ["from", ["theses"]],
      [
        "upsert",
        [{ user_id: "user-a", ticker: "BRK-B", thesis: "Insiders keep buying." }, { onConflict: "user_id,ticker" }],
      ],
      ["select", [COLUMNS]],
      ["single", []],
    ]);
  });

  it.each([
    ["an empty thesis", "AAPL", "  "],
    ["a 501-character thesis", "AAPL", "a".repeat(501)],
    ["an invalid ticker", "../etc", "Insiders keep buying."],
  ])("refuses %s before any query", async (_name, ticker, text) => {
    await expect(saveMyThesis(ticker, text)).rejects.toThrow();
    expect(fake.calls).toEqual([]);
  });

  it("throws a friendly error that keeps the cause", async () => {
    const dbError = { message: "boom" };
    fake.results.push({ data: null, error: dbError });

    const failure = await saveMyThesis("AAPL", "x").catch((error: unknown) => error);
    expect(failure).toHaveProperty("message", "Could not save your thesis.");
    expect((failure as Error).cause).toBe(dbError);
  });
});

describe("claimMyThesisCheck", () => {
  it("claims through the session client's claim_thesis_check", async () => {
    fake.rpc.mockResolvedValue({ data: [{ claimed: true, next_check_at: "2026-12-12T14:02:00+00:00" }], error: null });

    await expect(claimMyThesisCheck("brk.b")).resolves.toEqual({ ok: true, nextCheckAt: "2026-12-12T14:02:00.000Z" });
    expect(fake.rpc).toHaveBeenCalledWith("claim_thesis_check", { p_ticker: "BRK-B" });
    expect(fake.createAdmin).not.toHaveBeenCalled();
  });

  it("gives the retry time when the limits refuse it", async () => {
    fake.rpc.mockResolvedValue({ data: [{ claimed: false, next_check_at: "2026-12-12T14:10:20+00:00" }], error: null });

    await expect(claimMyThesisCheck("AAPL")).resolves.toEqual({ ok: false, retryAt: "2026-12-12T14:10:20.000Z" });
  });

  it("says the thesis is missing when the function returns no rows", async () => {
    fake.rpc.mockResolvedValue({ data: [], error: null });

    await expect(claimMyThesisCheck("AAPL")).resolves.toEqual({ ok: false, missing: true });
  });

  it("calls requireUser first, and claims nothing when it redirects", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(claimMyThesisCheck("AAPL")).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("throws a friendly error when the call fails", async () => {
    fake.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });

    await expect(claimMyThesisCheck("AAPL")).rejects.toThrow("Could not start the check.");
  });
});

describe("saveThesisCheckAsServer", () => {
  const result = { verdict: "weakened" as const, evidence };

  it("calls save_thesis_check through the admin client with the user id it was given", async () => {
    fake.adminRpc.mockResolvedValue({ data: true, error: null });

    await expect(saveThesisCheckAsServer(USER_A, "AAPL", "Insiders keep buying.", result)).resolves.toBe(true);
    expect(fake.createAdmin).toHaveBeenCalledOnce();
    expect(fake.adminRpc).toHaveBeenCalledWith("save_thesis_check", {
      p_user_id: USER_A,
      p_ticker: "AAPL",
      p_thesis: "Insiders keep buying.",
      p_verdict: "weakened",
      p_evidence: evidence,
    });
  });

  it("never uses the session client or calls requireUser (the caller already did)", async () => {
    fake.adminRpc.mockResolvedValue({ data: true, error: null });

    await saveThesisCheckAsServer(USER_A, "AAPL", "Insiders keep buying.", result);

    expect(fake.requireUser).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(calledNames()).toEqual([]);
  });

  it("gives false when the text changed while the check ran", async () => {
    fake.adminRpc.mockResolvedValue({ data: false, error: null });

    await expect(saveThesisCheckAsServer(USER_A, "AAPL", "An older thesis.", result)).resolves.toBe(false);
  });

  it.each([
    ["a user id that isn't a uuid", "user-a", "AAPL", result],
    ["a non-canonical ticker", USER_A, "BRK.B", result],
    ["an unknown verdict", USER_A, "AAPL", { ...result, verdict: "buy" }],
    [
      "5 evidence items",
      USER_A,
      "AAPL",
      { ...result, evidence: { ...evidence, items: Array(5).fill(evidence.items[0]) } },
    ],
  ])("refuses %s before creating the admin client", async (_name, userId, ticker, bad) => {
    await expect(
      saveThesisCheckAsServer(userId, ticker, "Insiders keep buying.", bad as typeof result),
    ).rejects.toThrow();
    expect(fake.createAdmin).not.toHaveBeenCalled();
  });

  it("throws a friendly error that keeps the cause", async () => {
    const dbError = { message: "boom" };
    fake.adminRpc.mockResolvedValue({ data: null, error: dbError });

    const failure = await saveThesisCheckAsServer(USER_A, "AAPL", "x", result).catch((error: unknown) => error);
    expect(failure).toHaveProperty("message", "Could not save the check.");
    expect((failure as Error).cause).toBe(dbError);
  });
});

describe("dismissMyThesisAlert", () => {
  const seen = "2026-12-12T14:00:20.123Z";

  it("adds every against-source to the dismissed ids, guarded by the stored checked_at the user saw", async () => {
    fake.results.push({ data: weakenedRow, error: null }, { data: [{ ticker: "AAPL" }], error: null });

    await expect(dismissMyThesisAlert("AAPL", seen)).resolves.toBe(true);
    expect(fake.calls.slice(5)).toEqual([
      ["from", ["theses"]],
      ["update", [{ dismissed_source_ids: ["edgar:9", "edgar:1", "edgar:2"] }]],
      ["eq", ["user_id", "user-a"]],
      ["eq", ["ticker", "AAPL"]],
      // The row's exact stored value: the millisecond value the user saw would never match microseconds.
      ["eq", ["checked_at", "2026-12-12T14:00:20.123456+00:00"]],
      ["select", ["ticker"]],
    ]);
  });

  it("gives false, without updating, when a newer check has landed", async () => {
    fake.results.push({ data: weakenedRow, error: null });

    await expect(dismissMyThesisAlert("AAPL", "2026-12-12T13:00:00.000Z")).resolves.toBe(false);
    expect(calledNames()).not.toContain("update");
  });

  it("gives false, without updating, when there is no checked thesis", async () => {
    fake.results.push({ data: null, error: null });

    await expect(dismissMyThesisAlert("AAPL", seen)).resolves.toBe(false);
    expect(calledNames()).not.toContain("update");
  });

  it("gives false when the guarded update matched nothing", async () => {
    fake.results.push({ data: weakenedRow, error: null }, { data: [], error: null });

    await expect(dismissMyThesisAlert("AAPL", seen)).resolves.toBe(false);
  });

  it("calls requireUser first, and queries nothing when it redirects", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(dismissMyThesisAlert("AAPL", seen)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.calls).toEqual([]);
  });

  it("refuses a checked_at that isn't a timestamp before any query", async () => {
    await expect(dismissMyThesisAlert("AAPL", "yesterday")).rejects.toThrow();
    expect(fake.calls).toEqual([]);
  });

  it("throws a friendly error when the update fails", async () => {
    fake.results.push({ data: weakenedRow, error: null }, { data: null, error: { message: "boom" } });

    await expect(dismissMyThesisAlert("AAPL", seen)).rejects.toThrow("Could not dismiss the alert.");
  });
});
