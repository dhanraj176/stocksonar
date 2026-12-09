import { describe, expect, it } from "vitest";
import { describeTransactionCode } from "./form4-codes";

describe("describeTransactionCode", () => {
  it.each([
    ["S", "open-market or private sale"],
    ["P", "open-market or private purchase"],
    ["F", "shares withheld or delivered to pay tax or an exercise price"],
    ["M", "exercise or conversion of a derivative under Rule 16b-3"],
    ["A", "grant or award"],
    ["G", "gift"],
    ["D", "disposition to the issuer"],
    ["X", "exercise of an in-the-money or at-the-money derivative"],
    ["C", "conversion of a derivative"],
    ["J", "other acquisition or disposition"],
  ])("describes %s as %j", (code, label) => {
    expect(describeTransactionCode(code)).toBe(label);
  });

  it("never calls tax withholding a sale", () => {
    expect(describeTransactionCode("F")).not.toMatch(/\bsale\b/i);
  });

  it("names an unlisted code without guessing what it means", () => {
    expect(describeTransactionCode("Q")).toBe("code not in the SEC's list");
  });
});
