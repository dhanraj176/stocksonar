import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClub, listMembers, listMyClubs } from "./clubs";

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

describe("listMembers", () => {
  const clubId = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";
  const member = {
    user_id: "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11",
    display_name: "Alice",
    role: "admin",
    joined_at: "2026-11-28T03:39:28.123456+00:00",
  };

  it("calls the list_club_members RPC and returns the validated rows", async () => {
    const noName = { ...member, user_id: "7a1c9e3b-2d45-4f60-8b7a-1c2d3e4f5a6b", display_name: null, role: "member" };
    fake.rpc.mockResolvedValue({ data: [member, noName], error: null });

    await expect(listMembers(clubId)).resolves.toEqual([member, noName]);
    expect(fake.rpc).toHaveBeenCalledWith("list_club_members", { p_club_id: clubId });
  });

  it("returns an empty list when the RPC returns nothing (not a member)", async () => {
    fake.rpc.mockResolvedValue({ data: [], error: null });

    await expect(listMembers(clubId)).resolves.toEqual([]);
  });

  it("throws before any call for an id that is not a uuid", async () => {
    await expect(listMembers("not-a-uuid")).rejects.toThrow();
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("throws a friendly error when the RPC fails", async () => {
    const dbError = { message: "boom" };
    fake.rpc.mockResolvedValue({ data: null, error: dbError });

    const failure = await listMembers(clubId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not load the members.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws when a row has an unknown role", async () => {
    fake.rpc.mockResolvedValue({ data: [{ ...member, role: "owner" }], error: null });

    await expect(listMembers(clubId)).rejects.toThrow();
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(listMembers(clubId)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});
