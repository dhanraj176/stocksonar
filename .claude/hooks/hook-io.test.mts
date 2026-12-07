import { describe, expect, it } from "vitest";
import { HOOK_OUTPUT_LIMIT, isMainModule, tailLines, trimOutput } from "./hook-io.mts";

describe("trimOutput", () => {
  it("returns short text unchanged", () => {
    expect(trimOutput("hello")).toBe("hello");
  });

  it("keeps the end of long text and stays under the cap", () => {
    const text = "a".repeat(HOOK_OUTPUT_LIMIT) + "END";
    const out = trimOutput(text);
    expect(out.length).toBeLessThanOrEqual(HOOK_OUTPUT_LIMIT);
    expect(out.endsWith("END")).toBe(true);
    expect(out).toMatch(/truncated/);
  });

  it("honours a custom limit", () => {
    expect(trimOutput("x".repeat(500), 100).length).toBeLessThanOrEqual(100);
  });
});

describe("tailLines", () => {
  it("keeps the last n lines", () => {
    expect(tailLines("1\n2\n3\n4", 2)).toBe("3\n4");
  });

  it("returns everything when there are fewer lines", () => {
    expect(tailLines("1\n2", 5)).toBe("1\n2");
  });
});

describe("isMainModule", () => {
  it("is false when the module is imported, not executed", () => {
    expect(isMainModule(import.meta.url)).toBe(false);
  });
});
