import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("joins class names with single spaces", () => {
    expect(cn("px-4", "py-2", "font-medium")).toBe("px-4 py-2 font-medium");
  });

  it.each([
    ["false", false],
    ["null", null],
    ["undefined", undefined],
    ["an empty string", ""],
  ])("drops %s", (_label, falsy) => {
    expect(cn("px-4", falsy, "py-2")).toBe("px-4 py-2");
  });

  it("supports conditional classes", () => {
    const active = true;
    const disabled = false;
    expect(cn("link", active && "text-accent", disabled && "opacity-60")).toBe("link text-accent");
  });

  it("returns an empty string when nothing is truthy", () => {
    expect(cn(false, null, undefined, "")).toBe("");
  });
});
