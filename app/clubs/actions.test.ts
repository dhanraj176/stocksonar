import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  acceptInviteAction,
  cancelInviteAction,
  createClubAction,
  createInviteLinkAction,
  inviteByEmailAction,
  joinWithLinkAction,
  leaveClubAction,
  removeMemberAction,
} from "./actions";

const fake = vi.hoisted(() => ({
  createClub: vi.fn(),
  removeMember: vi.fn(),
  leaveClub: vi.fn(),
  createEmailInvite: vi.fn(),
  createLinkInvite: vi.fn(),
  cancelInvite: vi.fn(),
  acceptEmailInvite: vi.fn(),
  acceptLinkInvite: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  }),
}));

vi.mock("@/lib/db/clubs", () => ({
  createClub: fake.createClub,
  removeMember: fake.removeMember,
  leaveClub: fake.leaveClub,
}));
vi.mock("@/lib/db/club-invites", () => ({
  createEmailInvite: fake.createEmailInvite,
  createLinkInvite: fake.createLinkInvite,
  cancelInvite: fake.cancelInvite,
  acceptEmailInvite: fake.acceptEmailInvite,
  acceptLinkInvite: fake.acceptLinkInvite,
}));
vi.mock("next/cache", () => ({ revalidatePath: fake.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: fake.redirect,
  // Like Next's: rethrow its own redirect errors, ignore everything else.
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
  },
}));

function form(fields: Record<string, string>) {
  const data = new FormData();
  Object.entries(fields).forEach(([key, value]) => data.set(key, value));
  return data;
}

const clubId = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";
const userId = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";
const inviteId = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createClubAction", () => {
  it.each(["", "   ", "x".repeat(61)])("rejects the name %j without calling the database", async (name) => {
    const result = await createClubAction(undefined, form({ name }));

    expect(result).toEqual({ error: "Club name must be 1 to 60 characters." });
    expect(fake.createClub).not.toHaveBeenCalled();
  });

  it("creates the club and redirects to it", async () => {
    fake.createClub.mockResolvedValue(clubId);

    await expect(createClubAction(undefined, form({ name: " Value Investors " }))).rejects.toThrow(
      `NEXT_REDIRECT /clubs/${clubId}`,
    );
    expect(fake.createClub).toHaveBeenCalledWith("Value Investors");
  });

  it("returns the friendly database error", async () => {
    fake.createClub.mockRejectedValue(new Error("Could not create the club."));

    await expect(createClubAction(undefined, form({ name: "Club" }))).resolves.toEqual({
      error: "Could not create the club.",
    });
  });

  it("lets a redirect to /login (no session) through instead of swallowing it", async () => {
    fake.createClub.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(createClubAction(undefined, form({ name: "Club" }))).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("shows a generic message, not the details, for a validation crash inside the database layer", async () => {
    const zodError = await Promise.resolve()
      .then(() => z.uuid().parse("nope"))
      .catch((e: unknown) => e);
    fake.createClub.mockRejectedValue(zodError);

    await expect(createClubAction(undefined, form({ name: "Club" }))).resolves.toEqual({
      error: "Something went wrong. Try again.",
    });
  });
});

describe("inviteByEmailAction", () => {
  it("rejects a bad club id and a bad email without calling the database", async () => {
    await expect(inviteByEmailAction(undefined, form({ club_id: "nope", email: "a@example.com" }))).resolves.toEqual({
      error: "Club not found.",
    });
    await expect(inviteByEmailAction(undefined, form({ club_id: clubId, email: "nope" }))).resolves.toEqual({
      error: "Enter a valid email address.",
    });
    expect(fake.createEmailInvite).not.toHaveBeenCalled();
  });

  it("creates the invite, refreshes the club page and says what happens next", async () => {
    fake.createEmailInvite.mockResolvedValue({});

    const result = await inviteByEmailAction(undefined, form({ club_id: clubId, email: " Friend@Example.com " }));

    expect(fake.createEmailInvite).toHaveBeenCalledWith(clubId, "friend@example.com");
    expect(fake.revalidatePath).toHaveBeenCalledWith(`/clubs/${clubId}`);
    expect(result).toEqual({
      message:
        "Invite created for friend@example.com. They will see it on their Clubs page when they sign in with that email.",
    });
  });

  it("returns the friendly database error", async () => {
    fake.createEmailInvite.mockRejectedValue(new Error("Could not create the invite."));

    await expect(
      inviteByEmailAction(undefined, form({ club_id: clubId, email: "a@example.com" })),
    ).resolves.toEqual({ error: "Could not create the invite." });
  });
});

describe("createInviteLinkAction", () => {
  it("rejects a bad club id without calling the database", async () => {
    await expect(createInviteLinkAction(undefined, form({ club_id: "nope" }))).resolves.toEqual({
      error: "Club not found.",
    });
    expect(fake.createLinkInvite).not.toHaveBeenCalled();
  });

  it("returns the one-time link path and refreshes the club page", async () => {
    fake.createLinkInvite.mockResolvedValue({ invite: {}, token: "tok_123" });

    await expect(createInviteLinkAction(undefined, form({ club_id: clubId }))).resolves.toEqual({
      message: "Copy this link now. It is shown only once.",
      path: "/join/tok_123",
    });
    expect(fake.revalidatePath).toHaveBeenCalledWith(`/clubs/${clubId}`);
  });

  it("returns the friendly database error and no link", async () => {
    fake.createLinkInvite.mockRejectedValue(new Error("Could not create the invite link."));

    await expect(createInviteLinkAction(undefined, form({ club_id: clubId }))).resolves.toEqual({
      error: "Could not create the invite link.",
    });
  });
});

describe("cancelInviteAction", () => {
  it("rejects bad ids without calling the database", async () => {
    await expect(cancelInviteAction(undefined, form({ club_id: clubId, invite_id: "nope" }))).resolves.toEqual({
      error: "Invite not found.",
    });
    expect(fake.cancelInvite).not.toHaveBeenCalled();
  });

  it("cancels and refreshes the club page", async () => {
    fake.cancelInvite.mockResolvedValue(undefined);

    await expect(cancelInviteAction(undefined, form({ club_id: clubId, invite_id: inviteId }))).resolves.toEqual({
      message: "Invite cancelled.",
    });
    expect(fake.cancelInvite).toHaveBeenCalledWith(inviteId);
    expect(fake.revalidatePath).toHaveBeenCalledWith(`/clubs/${clubId}`);
  });

  it("returns the friendly database error", async () => {
    fake.cancelInvite.mockRejectedValue(new Error("Could not cancel the invite."));

    await expect(cancelInviteAction(undefined, form({ club_id: clubId, invite_id: inviteId }))).resolves.toEqual({
      error: "Could not cancel the invite.",
    });
  });
});

describe("acceptInviteAction", () => {
  it("rejects a bad invite id with the generic message", async () => {
    await expect(acceptInviteAction(undefined, form({ invite_id: "nope" }))).resolves.toEqual({
      error: "This invite is invalid or has expired.",
    });
    expect(fake.acceptEmailInvite).not.toHaveBeenCalled();
  });

  it("accepts and redirects to the club", async () => {
    fake.acceptEmailInvite.mockResolvedValue(clubId);

    await expect(acceptInviteAction(undefined, form({ invite_id: inviteId }))).rejects.toThrow(
      `NEXT_REDIRECT /clubs/${clubId}`,
    );
    expect(fake.acceptEmailInvite).toHaveBeenCalledWith(inviteId);
  });

  it("returns the generic error from the database layer", async () => {
    fake.acceptEmailInvite.mockRejectedValue(new Error("This invite is invalid or has expired."));

    await expect(acceptInviteAction(undefined, form({ invite_id: inviteId }))).resolves.toEqual({
      error: "This invite is invalid or has expired.",
    });
  });
});

describe("joinWithLinkAction", () => {
  it("rejects an empty token with the generic message", async () => {
    await expect(joinWithLinkAction(undefined, form({ token: "  " }))).resolves.toEqual({
      error: "This invite is invalid or has expired.",
    });
    expect(fake.acceptLinkInvite).not.toHaveBeenCalled();
  });

  it("accepts and redirects to the club", async () => {
    fake.acceptLinkInvite.mockResolvedValue(clubId);

    await expect(joinWithLinkAction(undefined, form({ token: "tok_123" }))).rejects.toThrow(
      `NEXT_REDIRECT /clubs/${clubId}`,
    );
    expect(fake.acceptLinkInvite).toHaveBeenCalledWith("tok_123");
  });

  it("returns the generic error from the database layer", async () => {
    fake.acceptLinkInvite.mockRejectedValue(new Error("This invite is invalid or has expired."));

    await expect(joinWithLinkAction(undefined, form({ token: "tok_123" }))).resolves.toEqual({
      error: "This invite is invalid or has expired.",
    });
  });
});

describe("removeMemberAction", () => {
  it("rejects bad ids without calling the database", async () => {
    await expect(removeMemberAction(undefined, form({ club_id: clubId, user_id: "nope" }))).resolves.toEqual({
      error: "Member not found.",
    });
    expect(fake.removeMember).not.toHaveBeenCalled();
  });

  it("removes the member and refreshes the club page", async () => {
    fake.removeMember.mockResolvedValue(undefined);

    await expect(removeMemberAction(undefined, form({ club_id: clubId, user_id: userId }))).resolves.toEqual({
      message: "Member removed.",
    });
    expect(fake.removeMember).toHaveBeenCalledWith(clubId, userId);
    expect(fake.revalidatePath).toHaveBeenCalledWith(`/clubs/${clubId}`);
  });

  it("returns the last-admin explanation", async () => {
    fake.removeMember.mockRejectedValue(new Error("A club must keep at least one admin."));

    await expect(removeMemberAction(undefined, form({ club_id: clubId, user_id: userId }))).resolves.toEqual({
      error: "A club must keep at least one admin.",
    });
  });
});

describe("leaveClubAction", () => {
  it("rejects a bad club id without calling the database", async () => {
    await expect(leaveClubAction(undefined, form({ club_id: "nope" }))).resolves.toEqual({
      error: "Club not found.",
    });
    expect(fake.leaveClub).not.toHaveBeenCalled();
  });

  it("leaves and redirects to the club list", async () => {
    fake.leaveClub.mockResolvedValue(undefined);

    await expect(leaveClubAction(undefined, form({ club_id: clubId }))).rejects.toThrow("NEXT_REDIRECT /clubs");
    expect(fake.leaveClub).toHaveBeenCalledWith(clubId);
  });

  it("returns the last-admin explanation", async () => {
    fake.leaveClub.mockRejectedValue(new Error("A club must keep at least one admin."));

    await expect(leaveClubAction(undefined, form({ club_id: clubId }))).resolves.toEqual({
      error: "A club must keep at least one admin.",
    });
  });
});
