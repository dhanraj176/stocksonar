import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Ink & Paper is light-only: a dark-mode device must get the same light theme.
const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

describe("app/globals.css", () => {
  it("has no prefers-color-scheme block", () => {
    expect(css).not.toContain("prefers-color-scheme");
  });

  it('never opts into dark mode with "light dark"', () => {
    expect(css).not.toContain("light dark");
  });

  it("declares color-scheme: light on :root", () => {
    expect(css).toMatch(/:root\s*\{[^}]*color-scheme:\s*light;/);
  });
});
