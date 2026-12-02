import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createClub,
  getClub,
  leaveClub,
  listClubPositions,
  listMembers,
  listMyClubs,
  removeMember,
} from "./clubs";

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

// A query builder where every method returns the builder, and awaiting it
// gives the given result.
function builder(result: { data?: unknown; error?: unknown }) {
  const b: Record<string, unknown> = {};
  for (const method of ["delete", "eq", "select", "order", "maybeSingle"]) {
    b[method] = vi.fn(() => b);
  }
  b.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null, ...result });
  return b as Record<string, ReturnType<typeof vi.fn>> & { then: unknown };
}

describe("removeMember", () => {
  const clubId = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";
  const userId = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";

  it("deletes the member's row for that club", async () => {
    const del = builder({ data: [{ user_id: userId }] });
    fake.from.mockReturnValueOnce(del);

    await expect(removeMember(clubId, userId)).resolves.toBeUndefined();
    expect(fake.from).toHaveBeenCalledWith("club_members");
    expect(del.delete).toHaveBeenCalled();
    expect(del.eq).toHaveBeenCalledWith("club_id", clubId);
    expect(del.eq).toHaveBeenCalledWith("user_id", userId);
  });

  it("throws when no row was removed (not the admin, or not a member)", async () => {
    fake.from.mockReturnValueOnce(builder({ data: [] }));

    await expect(removeMember(clubId, userId)).rejects.toThrow("Could not remove the member.");
  });

  it("explains the last-admin rule when the database refuses", async () => {
    const dbError = { message: "a club must keep at least one admin" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await removeMember(clubId, userId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "A club must keep at least one admin.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("turns any other database error into a friendly one", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await removeMember(clubId, userId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not remove the member.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws before any call for ids that are not uuids", async () => {
    await expect(removeMember("nope", userId)).rejects.toThrow();
    await expect(removeMember(clubId, "nope")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(removeMember(clubId, userId)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.from).not.toHaveBeenCalled();
  });
});

describe("leaveClub", () => {
  const clubId = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";

  it("deletes the signed-in user's own membership, whoever the caller names", async () => {
    const del = builder({ data: [{ user_id: "user-a" }] });
    fake.from.mockReturnValueOnce(del);

    await expect(leaveClub(clubId)).resolves.toBeUndefined();
    expect(fake.from).toHaveBeenCalledWith("club_members");
    expect(del.eq).toHaveBeenCalledWith("club_id", clubId);
    expect(del.eq).toHaveBeenCalledWith("user_id", "user-a");
  });

  it("throws when the user was not a member", async () => {
    fake.from.mockReturnValueOnce(builder({ data: [] }));

    await expect(leaveClub(clubId)).rejects.toThrow("Could not leave the club.");
  });

  it("explains the last-admin rule when the database refuses", async () => {
    const dbError = { message: "a club must keep at least one admin" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await leaveClub(clubId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "A club must keep at least one admin.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("turns any other database error into a friendly one", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await leaveClub(clubId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not leave the club.");
  });

  it("throws before any call for an id that is not a uuid", async () => {
    await expect(leaveClub("nope")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });
});

describe("getClub", () => {
  it("returns the club by id", async () => {
    const q = builder({ data: clubRow });
    fake.from.mockReturnValueOnce(q);

    await expect(getClub(clubRow.id)).resolves.toEqual(clubRow);
    expect(fake.from).toHaveBeenCalledWith("clubs");
    expect(q.select).toHaveBeenCalledWith(COLUMNS);
    expect(q.eq).toHaveBeenCalledWith("id", clubRow.id);
  });

  it("returns null when the club doesn't exist or the user isn't a member (RLS)", async () => {
    fake.from.mockReturnValueOnce(builder({ data: null }));

    await expect(getClub(clubRow.id)).resolves.toBeNull();
  });

  it("returns null for an id that is not a uuid, without querying", async () => {
    await expect(getClub("nope")).resolves.toBeNull();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("throws a friendly error when the query fails", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await getClub(clubRow.id).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not load the club.");
    expect((failure as Error).cause).toBe(dbError);
  });
});

describe("listClubPositions", () => {
  const POSITION_COLUMNS =
    "id, club_id, ticker, quantity::text, cost_basis_cents, source, created_at, updated_at";
  const position = {
    id: "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
    club_id: clubRow.id,
    ticker: "AAPL",
    quantity: "1.500000",
    cost_basis_cents: 15000,
    source: "manual",
    created_at: "2026-11-28T03:39:28.123456+00:00",
    updated_at: "2026-11-28T03:39:28.123456+00:00",
  };

  it("selects the club's positions by ticker, quantity still a string", async () => {
    const q = builder({ data: [position] });
    fake.from.mockReturnValueOnce(q);

    await expect(listClubPositions(clubRow.id)).resolves.toEqual([position]);
    expect(fake.from).toHaveBeenCalledWith("club_positions");
    expect(q.select).toHaveBeenCalledWith(POSITION_COLUMNS);
    expect(q.eq).toHaveBeenCalledWith("club_id", clubRow.id);
    expect(q.order).toHaveBeenCalledWith("ticker");
  });

  it("throws before any call for an id that is not a uuid", async () => {
    await expect(listClubPositions("nope")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("throws a friendly error when the query fails", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await listClubPositions(clubRow.id).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not load the club's positions.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws when a row fails the schema", async () => {
    fake.from.mockReturnValueOnce(builder({ data: [{ ...position, quantity: 1.5 }] }));

    await expect(listClubPositions(clubRow.id)).rejects.toThrow();
  });
});
