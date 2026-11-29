import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmailInvite } from "./club-invites";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => ({
  requireUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("./current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("./server", () => ({
  createServerSupabase: async () => ({ from: fake.from, rpc: fake.rpc }),
}));

// A query builder where every method returns the builder, and awaiting it (or
// calling .single()/.maybeSingle()) gives the given result.
function builder(result: { data?: unknown; error?: unknown }) {
  const b: Record<string, unknown> = {};
  for (const method of ["select", "insert", "update", "delete", "eq", "is", "gt", "order", "single"]) {
    b[method] = vi.fn(() => b);
  }
  b.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null, ...result });
  return b as Record<string, ReturnType<typeof vi.fn>> & { then: unknown };
}

const COLUMNS =
  "id, club_id, email, created_by, expires_at, accepted_at, accepted_by, cancelled_at, created_at";

const clubId = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";

const inviteRow = {
  id: "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
  club_id: clubId,
  email: "friend@example.com",
  created_by: "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11",
  expires_at: "2026-12-05T03:39:28.123456+00:00",
  accepted_at: null,
  accepted_by: null,
  cancelled_at: null,
  created_at: "2026-11-28T03:39:28.123456+00:00",
};

beforeEach(() => {
  vi.clearAllMocks();
  fake.requireUser.mockResolvedValue({ id: "user-a", email: "a@example.com" });
});

describe("createEmailInvite", () => {
  it("cancels any pending invite for that address, then inserts a new one from the session user", async () => {
    const cancel = builder({});
    const insert = builder({ data: inviteRow });
    fake.from.mockReturnValueOnce(cancel).mockReturnValueOnce(insert);

    await expect(createEmailInvite(clubId, "  Friend@Example.COM ")).resolves.toEqual(inviteRow);

    expect(fake.from).toHaveBeenNthCalledWith(1, "club_invites");
    expect(cancel.update).toHaveBeenCalledWith({ cancelled_at: expect.stringMatching(/Z$/) });
    expect(cancel.eq).toHaveBeenCalledWith("club_id", clubId);
    expect(cancel.eq).toHaveBeenCalledWith("email", "friend@example.com");
    expect(cancel.is).toHaveBeenCalledWith("accepted_at", null);
    expect(cancel.is).toHaveBeenCalledWith("cancelled_at", null);

    expect(fake.from).toHaveBeenNthCalledWith(2, "club_invites");
    expect(insert.insert).toHaveBeenCalledWith({
      club_id: clubId,
      email: "friend@example.com",
      created_by: "user-a",
    });
    expect(insert.select).toHaveBeenCalledWith(COLUMNS);
  });

  it("throws before any call when the email or club id is invalid", async () => {
    await expect(createEmailInvite(clubId, "not-an-email")).rejects.toThrow();
    await expect(createEmailInvite("nope", "a@example.com")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("does not insert when cancelling the old invite fails", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await createEmailInvite(clubId, "a@example.com").catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not create the invite.");
    expect((failure as Error).cause).toBe(dbError);
    expect(fake.from).toHaveBeenCalledTimes(1);
  });

  it("turns an insert error (for example a non-admin) into a friendly one", async () => {
    const dbError = { message: "new row violates row-level security policy" };
    fake.from.mockReturnValueOnce(builder({})).mockReturnValueOnce(builder({ error: dbError }));

    const failure = await createEmailInvite(clubId, "a@example.com").catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not create the invite.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(createEmailInvite(clubId, "a@example.com")).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.from).not.toHaveBeenCalled();
  });
});
