import { describe, expect, it } from "vitest";
import { canLeaveOrBeRemoved, clubNameSchema } from "./clubs";

describe("clubNameSchema", () => {
  it("trims the name", () => {
    expect(clubNameSchema.parse("  Value Investors  ")).toBe("Value Investors");
  });

  it("accepts 1 and 60 characters", () => {
    expect(clubNameSchema.safeParse("A").success).toBe(true);
    expect(clubNameSchema.safeParse("x".repeat(60)).success).toBe(true);
  });

  it.each(["", "   ", "x".repeat(61)])("rejects %j", (name) => {
    expect(clubNameSchema.safeParse(name).success).toBe(false);
  });

  it("rejects a non-string", () => {
    expect(clubNameSchema.safeParse(42).success).toBe(false);
  });
});

describe("canLeaveOrBeRemoved", () => {
  const admin = { user_id: "user-a", role: "admin" } as const;
  const member = { user_id: "user-b", role: "member" } as const;
  const secondAdmin = { user_id: "user-c", role: "admin" } as const;

  it("lets a plain member leave or be removed", () => {
    expect(canLeaveOrBeRemoved([admin, member], "user-b")).toBe(true);
  });

  it("refuses the only admin", () => {
    expect(canLeaveOrBeRemoved([admin, member], "user-a")).toBe(false);
    expect(canLeaveOrBeRemoved([admin], "user-a")).toBe(false);
  });

  it("lets an admin go when another admin remains", () => {
    expect(canLeaveOrBeRemoved([admin, secondAdmin, member], "user-a")).toBe(true);
  });

  it("refuses someone who isn't a member", () => {
    expect(canLeaveOrBeRemoved([admin, member], "user-z")).toBe(false);
  });
});
