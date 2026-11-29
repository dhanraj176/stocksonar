import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClub, listMyClubs } from "./clubs";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => ({
  requireUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  select: vi.fn(),
  order: vi.fn(),
}));

vi.mock("./current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("./server", () => ({
  createServerSupabase: async () => ({ from: fake.from, rpc: fake.rpc }),
}));

const COLUMNS = "id, name, created_by, created_at, updated_at";

const clubRow = {
  id: "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44",
  name: "Value Investors",
  created_by: "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11",
  created_at: "2026-11-28T03:39:28.123456+00:00",
  updated_at: "2026-11-28T03:39:28.123456+00:00",
};

beforeEach(() => {
  vi.clearAllMocks();
  fake.requireUser.mockResolvedValue({ id: "user-a", email: "a@example.com" });
  fake.from.mockReturnValue({ select: fake.select });
  fake.select.mockReturnValue({ order: fake.order });
});

describe("createClub", () => {
  it("calls the create_club RPC with the trimmed name and returns the new id", async () => {
    fake.rpc.mockResolvedValue({ data: clubRow.id, error: null });

    await expect(createClub("  Value Investors ")).resolves.toBe(clubRow.id);
    expect(fake.rpc).toHaveBeenCalledWith("create_club", { p_name: "Value Investors" });
  });

  it("throws before any call when the name is invalid", async () => {
    await expect(createClub("   ")).rejects.toThrow();
    await expect(createClub("x".repeat(61))).rejects.toThrow();
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(createClub("Club")).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("turns a database error into a friendly one", async () => {
    const dbError = { message: "boom" };
    fake.rpc.mockResolvedValue({ data: null, error: dbError });

    const failure = await createClub("Club").catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not create the club.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws when the RPC returns something that is not an id", async () => {
    fake.rpc.mockResolvedValue({ data: "not-a-uuid", error: null });

    await expect(createClub("Club")).rejects.toThrow();
  });
});

describe("listMyClubs", () => {
  it("selects explicit columns ordered by name (RLS limits it to the user's clubs)", async () => {
    fake.order.mockResolvedValue({ data: [clubRow], error: null });

    await expect(listMyClubs()).resolves.toEqual([clubRow]);
    expect(fake.from).toHaveBeenCalledWith("clubs");
    expect(fake.select).toHaveBeenCalledWith(COLUMNS);
    expect(fake.order).toHaveBeenCalledWith("name");
  });

  it("returns an empty list when the user is in no club", async () => {
    fake.order.mockResolvedValue({ data: [], error: null });

    await expect(listMyClubs()).resolves.toEqual([]);
  });

  it("throws a friendly error when the query fails", async () => {
    const dbError = { message: "permission denied" };
    fake.order.mockResolvedValue({ data: null, error: dbError });

    const failure = await listMyClubs().catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not load your clubs.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws when a row fails the schema", async () => {
    fake.order.mockResolvedValue({ data: [{ ...clubRow, id: "nope" }], error: null });

    await expect(listMyClubs()).rejects.toThrow();
  });

  it("does not query when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(listMyClubs()).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.from).not.toHaveBeenCalled();
  });
});
