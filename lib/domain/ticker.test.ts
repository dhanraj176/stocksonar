import { describe, expect, it } from "vitest";
import { normalizeTicker } from "@/lib/agents/report-prompt";
import { parseTicker } from "./ticker";

describe("parseTicker", () => {
  describe("accepts a ticker and gives EDGAR's form", () => {
    it.each([
      ["a share class with a dot", "brk.b", "BRK-B"],
      ["a share class with a hyphen", "BRK-B", "BRK-B"],
      ["a padded, lower-case share class", " brk-b ", "BRK-B"],
      ["a padded, lower-case ticker", " aapl ", "AAPL"],
      ["another dotted share class", "BF.B", "BF-B"],
      ["a one-letter ticker", "f", "F"],
      ["ten characters", "ABCDE.FGHI", "ABCDE-FGHI"],
    ])("%s", (_label, input, expected) => {
      expect(parseTicker(input)).toBe(expected);
    });
  });

  describe("rejects anything else", () => {
    it.each([
      ["an empty string", ""],
      ["only spaces", "   "],
      ["a path", "../etc"],
      ["a space inside", "A B"],
      ["a trailing separator", "BRK-"],
      ["a leading separator", "-A"],
      ["two separators in a row", "A--B"],
      ["markup", "<script>"],
      ["eleven characters", "ABCDEFGHIJK"],
      ["punctuation", "!!!"],
    ])("%s", (_label, input) => {
      expect(parseTicker(input)).toBeNull();
    });
  });

  it("gives only tickers the report prompt accepts", () => {
    for (const input of ["brk.b", "AAPL", "ABCDE.FGHI", "f"]) {
      const ticker = parseTicker(input);
      expect(ticker).not.toBeNull();
      expect(normalizeTicker(ticker as string)).toBe(ticker);
    }
  });
});
