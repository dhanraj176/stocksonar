import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashInviteToken } from "@/lib/domain/club-invites";
import {
  acceptEmailInvite,
  acceptLinkInvite,
  cancelInvite,
  createEmailInvite,
  createLinkInvite,
  listClubInvites,
  listMyPendingInvites,
} from "./club-invites";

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

describe("createLinkInvite", () => {
  const linkRow = { ...inviteRow, email: null };

  it("stores only the token's hash and returns the raw token once, with the invite", async () => {
    const insert = builder({ data: linkRow });
    fake.from.mockReturnValueOnce(insert);

    const result = await createLinkInvite(clubId);

    expect(result.invite).toEqual(linkRow);
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fake.from).toHaveBeenCalledWith("club_invites");
    expect(insert.insert).toHaveBeenCalledWith({
      club_id: clubId,
      token_hash: hashInviteToken(result.token),
      created_by: "user-a",
    });
    expect(JSON.stringify(insert.insert.mock.calls)).not.toContain(result.token);
    expect(insert.select).toHaveBeenCalledWith(COLUMNS);
    expect(COLUMNS).not.toContain("token_hash");
  });

  it("makes a new token every time", async () => {
    fake.from.mockReturnValue(builder({ data: linkRow }));

    const first = await createLinkInvite(clubId);
    const second = await createLinkInvite(clubId);
    expect(first.token).not.toBe(second.token);
  });

  it("throws before any call for an invalid club id", async () => {
    await expect(createLinkInvite("nope")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("turns a database error into a friendly one and returns no token", async () => {
    const dbError = { message: "new row violates row-level security policy" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await createLinkInvite(clubId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not create the invite link.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(createLinkInvite(clubId)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.from).not.toHaveBeenCalled();
  });
});

describe("cancelInvite", () => {
  const inviteId = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

  it("sets cancelled_at on the still-pending invite", async () => {
    const update = builder({ data: [{ id: inviteId }] });
    fake.from.mockReturnValueOnce(update);

    await expect(cancelInvite(inviteId)).resolves.toBeUndefined();
    expect(fake.from).toHaveBeenCalledWith("club_invites");
    expect(update.update).toHaveBeenCalledWith({ cancelled_at: expect.stringMatching(/Z$/) });
    expect(update.eq).toHaveBeenCalledWith("id", inviteId);
    expect(update.is).toHaveBeenCalledWith("accepted_at", null);
    expect(update.is).toHaveBeenCalledWith("cancelled_at", null);
  });

  it("throws when no row changed (not the admin, already used or already cancelled)", async () => {
    fake.from.mockReturnValueOnce(builder({ data: [] }));

    await expect(cancelInvite(inviteId)).rejects.toThrow("Could not cancel the invite.");
  });

  it("throws before any call for an id that is not a uuid", async () => {
    await expect(cancelInvite("nope")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("turns a database error into a friendly one", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await cancelInvite(inviteId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not cancel the invite.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(cancelInvite(inviteId)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.from).not.toHaveBeenCalled();
  });
});

describe("listClubInvites", () => {
  it("selects the club's invites newest first, without token_hash", async () => {
    const list = builder({ data: [inviteRow] });
    fake.from.mockReturnValueOnce(list);

    await expect(listClubInvites(clubId)).resolves.toEqual([inviteRow]);
    expect(fake.from).toHaveBeenCalledWith("club_invites");
    expect(list.select).toHaveBeenCalledWith(COLUMNS);
    expect(list.eq).toHaveBeenCalledWith("club_id", clubId);
    expect(list.order).toHaveBeenCalledWith("created_at", { ascending: false });
  });

  it("returns an empty list when RLS hides everything (not the admin)", async () => {
    fake.from.mockReturnValueOnce(builder({ data: [] }));

    await expect(listClubInvites(clubId)).resolves.toEqual([]);
  });

  it("throws before any call for an invalid club id", async () => {
    await expect(listClubInvites("nope")).rejects.toThrow();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("throws a friendly error when the query fails", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await listClubInvites(clubId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not load the invites.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("throws when a row fails the schema", async () => {
    fake.from.mockReturnValueOnce(builder({ data: [{ ...inviteRow, id: "nope" }] }));

    await expect(listClubInvites(clubId)).rejects.toThrow();
  });
});

describe("listMyPendingInvites", () => {
  it("selects the user's own still-pending email invites", async () => {
    fake.requireUser.mockResolvedValue({ id: "user-a", email: "Friend@Example.com" });
    const list = builder({ data: [inviteRow] });
    fake.from.mockReturnValueOnce(list);

    await expect(listMyPendingInvites()).resolves.toEqual([inviteRow]);
    expect(fake.from).toHaveBeenCalledWith("club_invites");
    expect(list.select).toHaveBeenCalledWith(COLUMNS);
    expect(list.eq).toHaveBeenCalledWith("email", "friend@example.com");
    expect(list.is).toHaveBeenCalledWith("accepted_at", null);
    expect(list.is).toHaveBeenCalledWith("cancelled_at", null);
    expect(list.gt).toHaveBeenCalledWith("expires_at", expect.stringMatching(/Z$/));
  });

  it("returns an empty list without querying when the account has no email", async () => {
    fake.requireUser.mockResolvedValue({ id: "user-a", email: null });

    await expect(listMyPendingInvites()).resolves.toEqual([]);
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("throws a friendly error when the query fails", async () => {
    const dbError = { message: "boom" };
    fake.from.mockReturnValueOnce(builder({ error: dbError }));

    const failure = await listMyPendingInvites().catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "Could not load your invites.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("does not query when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(listMyPendingInvites()).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.from).not.toHaveBeenCalled();
  });
});

describe("acceptEmailInvite", () => {
  const inviteId = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

  it("calls accept_email_invite and returns the club id", async () => {
    fake.rpc.mockResolvedValue({ data: clubId, error: null });

    await expect(acceptEmailInvite(inviteId)).resolves.toBe(clubId);
    expect(fake.rpc).toHaveBeenCalledWith("accept_email_invite", { p_invite_id: inviteId });
  });

  it("maps any database failure to one generic message, keeping the cause", async () => {
    const dbError = { message: "invalid or expired invite" };
    fake.rpc.mockResolvedValue({ data: null, error: dbError });

    const failure = await acceptEmailInvite(inviteId).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "This invite is invalid or has expired.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it("gives the same message for an id that is not a uuid, without calling the database", async () => {
    await expect(acceptEmailInvite("nope")).rejects.toThrow("This invite is invalid or has expired.");
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(acceptEmailInvite(inviteId)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});

describe("acceptLinkInvite", () => {
  const token = "x".repeat(43);

  it("sends only the token's hash to accept_link_invite and returns the club id", async () => {
    fake.rpc.mockResolvedValue({ data: clubId, error: null });

    await expect(acceptLinkInvite(token)).resolves.toBe(clubId);
    expect(fake.rpc).toHaveBeenCalledWith("accept_link_invite", {
      p_token_hash: hashInviteToken(token),
    });
    expect(JSON.stringify(fake.rpc.mock.calls)).not.toContain(token);
  });

  it("maps any database failure to the same generic message", async () => {
    const dbError = { message: "invalid or expired invite" };
    fake.rpc.mockResolvedValue({ data: null, error: dbError });

    const failure = await acceptLinkInvite(token).catch((e: unknown) => e);
    expect(failure).toHaveProperty("message", "This invite is invalid or has expired.");
    expect((failure as Error).cause).toBe(dbError);
  });

  it.each(["", "   ", "a".repeat(201)])(
    "gives the same message for the malformed token %j without calling the database",
    async (bad) => {
      await expect(acceptLinkInvite(bad)).rejects.toThrow("This invite is invalid or has expired.");
      expect(fake.rpc).not.toHaveBeenCalled();
    },
  );

  it("does not call the database when there is no signed-in user", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(acceptLinkInvite(token)).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});
