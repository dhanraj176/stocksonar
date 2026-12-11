import { describe, expect, it } from "vitest";
import { reportErrorMessage, type ReportErrorCode } from "./report-error-message";

describe("reportErrorMessage", () => {
  it.each<[ReportErrorCode, string]>([
    ["invalid", "That isn't a valid ticker. Use a symbol like AAPL or BRK.B."],
    ["not-found", "We couldn't find SEC filings for BRK-B. Check the ticker and try again."],
    ["rejected", "This report didn't pass our checks, so we're not showing it. Try again later."],
    ["busy", "The report service is busy. Try again in a few minutes."],
    ["sec-unavailable", "SEC EDGAR didn't respond. Try again in a few minutes."],
    ["failed", "We couldn't build this report. Try again later."],
  ])("gives fixed text for %s", (code, text) => {
    expect(reportErrorMessage(code, "BRK-B")).toBe(text);
  });

  it("names the ticker only in the not-found text", () => {
    for (const code of ["invalid", "rejected", "busy", "sec-unavailable", "failed"] as const) {
      expect(reportErrorMessage(code, "BRK-B")).not.toContain("BRK-B");
    }
  });
});
