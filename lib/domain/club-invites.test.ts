import { describe, expect, it } from "vitest";
import { generateInviteToken, hashInviteToken, inviteEmailSchema, inviteStatus } from "./club-invites";

describe("generateInviteToken", () => {
  it("is 32 random bytes as base64url (43 characters, no padding)", () => {
    const token = generateInviteToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("is different every time", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateInviteToken()));
    expect(tokens.size).toBe(50);
  });
});

describe("hashInviteToken", () => {
  it("is the SHA-256 hex digest", () => {
    expect(hashInviteToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is deterministic and never returns the token itself", () => {
    const token = generateInviteToken();
    expect(hashInviteToken(token)).toBe(hashInviteToken(token));
    expect(hashInviteToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(token)).not.toContain(token);
  });

  it("differs for different tokens", () => {
    expect(hashInviteToken("a")).not.toBe(hashInviteToken("b"));
  });
});

describe("inviteEmailSchema", () => {
  it("trims and lowercases a valid email", () => {
    expect(inviteEmailSchema.parse("  Friend@Example.COM ")).toBe("friend@example.com");
  });

  it.each(["", "not-an-email", "a@", "@b.com", "a b@example.com"])("rejects %j", (email) => {
    expect(inviteEmailSchema.safeParse(email).success).toBe(false);
  });

  it("rejects an address longer than 254 characters", () => {
    expect(inviteEmailSchema.safeParse(`${"a".repeat(250)}@example.com`).success).toBe(false);
  });
});

describe("inviteStatus", () => {
  const now = new Date("2026-11-28T12:00:00.000Z");
  const pending = {
    expires_at: "2026-12-05T12:00:00+00:00",
    accepted_at: null,
    cancelled_at: null,
  };

  it("is pending before expiry", () => {
    expect(inviteStatus(pending, now)).toBe("pending");
  });

  it("is expired at and after the expiry time (the database needs expires_at > now)", () => {
    expect(inviteStatus({ ...pending, expires_at: "2026-11-28T12:00:00+00:00" }, now)).toBe("expired");
    expect(inviteStatus({ ...pending, expires_at: "2026-11-27T12:00:00+00:00" }, now)).toBe("expired");
  });

  it("is accepted once accepted_at is set, even if it has since expired", () => {
    expect(
      inviteStatus(
        { expires_at: "2026-11-01T00:00:00+00:00", accepted_at: "2026-10-30T00:00:00+00:00", cancelled_at: null },
        now,
      ),
    ).toBe("accepted");
  });

  it("is cancelled once cancelled_at is set, even if it has also expired", () => {
    expect(inviteStatus({ ...pending, cancelled_at: "2026-11-28T11:00:00+00:00" }, now)).toBe("cancelled");
    expect(
      inviteStatus({ ...pending, expires_at: "2026-11-01T00:00:00+00:00", cancelled_at: "2026-10-30T00:00:00+00:00" }, now),
    ).toBe("cancelled");
  });

  it("treats accepted as final even when cancelled_at is also set", () => {
    expect(
      inviteStatus({ ...pending, accepted_at: "2026-11-28T10:00:00+00:00", cancelled_at: "2026-11-28T11:00:00+00:00" }, now),
    ).toBe("accepted");
  });
});
