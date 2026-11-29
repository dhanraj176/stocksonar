import { describe, expect, it } from "vitest";
import { clubNameSchema } from "./clubs";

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
