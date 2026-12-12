import { describe, expect, it } from "vitest";
import { parseFormatArgs, selectFormattable } from "./format-changed.mts";

describe("selectFormattable", () => {
  it("keeps the extensions Prettier formats in this repo", () => {
    const paths = [
      "lib/domain/money.ts",
      "app/page.tsx",
      "vitest.config.mts",
      "eslint.config.mjs",
      "scripts/x.js",
      "package.json",
      "app/globals.css",
      "docs/plans/ci-complete.md",
      ".github/workflows/ci.yml",
    ];
    expect(selectFormattable(paths)).toEqual([...paths].sort());
  });

  it("drops other files", () => {
    expect(selectFormattable(["public/logo.png", "supabase/migrations/001.sql", "README", ".nvmrc", "a.ts.bak"])).toEqual(
      [],
    );
  });

  it("ignores blank lines, trims whitespace and removes duplicates", () => {
    expect(selectFormattable(["", "  lib/a.ts  ", "lib/a.ts", "\r"])).toEqual(["lib/a.ts"]);
  });

  it("matches extensions case-sensitively, like git paths", () => {
    expect(selectFormattable(["NOTES.MD", "notes.md"])).toEqual(["notes.md"]);
  });
});

describe("parseFormatArgs", () => {
  it("defaults to writing against origin/main", () => {
    expect(parseFormatArgs([])).toEqual({ mode: "write", base: "origin/main" });
  });

  it("checks instead of writing with --check", () => {
    expect(parseFormatArgs(["--check"])).toEqual({ mode: "check", base: "origin/main" });
  });

  it("takes the base from --base", () => {
    expect(parseFormatArgs(["--check", "--base", "origin/feat/x"])).toEqual({ mode: "check", base: "origin/feat/x" });
  });

  it("rejects a missing or flag-like base", () => {
    expect(() => parseFormatArgs(["--base"])).toThrow(/--base/);
    expect(() => parseFormatArgs(["--base", "--check"])).toThrow(/--base/);
  });

  it("rejects unknown arguments", () => {
    expect(() => parseFormatArgs(["--fix"])).toThrow(/--fix/);
  });
});
