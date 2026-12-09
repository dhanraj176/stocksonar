import { describe, expect, it } from "vitest";
import { describeTransactionCode } from "./form4-codes";

describe("describeTransactionCode", () => {
  it.each([
    ["P", "open-market or private purchase"],
    ["S", "open-market or private sale"],
    ["V", "voluntary early report"],
    ["A", "grant or award"],
    ["D", "disposition to issuer"],
    ["F", "tax/exercise withholding"],
    ["I", "discretionary transaction"],
    ["M", "derivative exercise/conversion"],
    ["C", "derivative conversion"],
    ["E", "short derivative expiration"],
    ["H", "long derivative expiration/cancellation"],
    ["O", "out-of-the-money derivative exercise"],
    ["X", "in/at-the-money derivative exercise"],
    ["G", "gift"],
    ["L", "small acquisition"],
    ["W", "will/inheritance"],
    ["Z", "voting trust deposit/withdrawal"],
    ["J", "other acquisition/disposition"],
    ["K", "equity swap"],
    ["U", "change-of-control tender"],
  ])("describes %s as %j", (code, label) => {
    expect(describeTransactionCode(code)).toBe(label);
  });

  it("keeps every label short", () => {
    for (const code of "PSVADFIMCEHOXGLWZJKU") expect(describeTransactionCode(code).length).toBeLessThanOrEqual(40);
  });

  it("never calls tax withholding a sale", () => {
    expect(describeTransactionCode("F")).not.toMatch(/\bsale\b/i);
  });

  it("names an unlisted code without guessing what it means", () => {
    expect(describeTransactionCode("Q")).toBe("unlisted code");
  });
});
