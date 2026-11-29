import { describe, expect, it } from "vitest";
import { inviteEmailSchema } from "./club-invites";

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
