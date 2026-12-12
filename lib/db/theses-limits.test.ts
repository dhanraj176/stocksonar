import { beforeEach, describe, expect, it, vi } from "vitest";
import { claimMyThesisCheck, saveMyThesis, TooManyThesesError } from "./theses";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => {
  const state = {
    requireUser: vi.fn(),
    results: [] as { data: unknown; error: unknown }[],
    rpc: vi.fn(),
  };
  const chain = (): Record<string, unknown> => {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order", "upsert", "update", "maybeSingle", "single"]) {
      query[name] = () => query;
    }
    query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(state.results.shift() ?? { data: null, error: null }).then(resolve, reject);
    return query;
  };
  return { ...state, chain };
});

vi.mock("./current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("./server", () => ({
  createServerSupabase: async () => ({ from: () => fake.chain(), rpc: fake.rpc }),
}));
vi.mock("./admin", () => ({ createAdminSupabase: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  fake.results.length = 0;
  fake.requireUser.mockResolvedValue({ id: "user-a", email: "a@example.com" });
});

describe("claimMyThesisCheck and the per-user daily cap", () => {
  it("says when the daily cap refused the claim", async () => {
    fake.rpc.mockResolvedValue({
      data: [{ claimed: false, next_check_at: "2026-12-13T09:15:00+00:00", limited_by: "daily" }],
      error: null,
    });

    await expect(claimMyThesisCheck("AAPL")).resolves.toEqual({
      ok: false,
      retryAt: "2026-12-13T09:15:00.000Z",
      limitedBy: "daily",
    });
  });

  it("returns the plain refusal when the per-ticker limit refused it", async () => {
    fake.rpc.mockResolvedValue({
      data: [{ claimed: false, next_check_at: "2026-12-12T14:10:20+00:00", limited_by: "ticker" }],
      error: null,
    });

    await expect(claimMyThesisCheck("AAPL")).resolves.toEqual({ ok: false, retryAt: "2026-12-12T14:10:20.000Z" });
  });

  it("claims when limited_by is null", async () => {
    fake.rpc.mockResolvedValue({
      data: [{ claimed: true, next_check_at: "2026-12-12T14:02:00+00:00", limited_by: null }],
      error: null,
    });

    await expect(claimMyThesisCheck("AAPL")).resolves.toEqual({ ok: true, nextCheckAt: "2026-12-12T14:02:00.000Z" });
  });

  it("refuses an unknown limited_by value", async () => {
    fake.rpc.mockResolvedValue({
      data: [{ claimed: false, next_check_at: "2026-12-12T14:10:20+00:00", limited_by: "weekly" }],
      error: null,
    });

    await expect(claimMyThesisCheck("AAPL")).rejects.toThrow();
  });
});

describe("saveMyThesis and the 30-thesis cap", () => {
  it("throws TooManyThesesError when the database refuses with program_limit_exceeded (54000)", async () => {
    const dbError = { code: "54000", message: "You can save up to 30 theses." };
    fake.results.push({ data: null, error: dbError });

    const failure = await saveMyThesis("AAPL", "Insiders keep buying.").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(TooManyThesesError);
    expect((failure as Error).cause).toBe(dbError);
  });

  it("keeps the generic error for any other database error", async () => {
    fake.results.push({ data: null, error: { code: "23514", message: "check violation" } });

    const failure = await saveMyThesis("AAPL", "Insiders keep buying.").catch((error: unknown) => error);
    expect(failure).not.toBeInstanceOf(TooManyThesesError);
    expect(failure).toHaveProperty("message", "Could not save your thesis.");
  });
});
