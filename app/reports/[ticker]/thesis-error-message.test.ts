import { describe, expect, it } from "vitest";
import { retryTimeLabel, thesisErrorMessage } from "./thesis-error-message";

describe("thesisErrorMessage", () => {
  it.each([
    ["invalid", "That isn't a valid ticker. Use a symbol like AAPL or BRK.B."],
    ["no-thesis", "Save your thesis before checking it."],
    ["changed", "Your thesis changed while it was being checked. Check it again."],
    ["not-found", "We couldn't find SEC filings for BRK-B. Check the ticker and try again."],
    ["rejected", "This check didn't pass our citation and wording checks, so we're not showing it. Try again later."],
    ["busy", "The AI service is busy. Try again later."],
    ["sec-unavailable", "SEC EDGAR didn't respond. Try again in a few minutes."],
    ["failed", "We couldn't check your thesis. Try again later."],
  ] as const)("gives fixed text for %s", (code, text) => {
    expect(thesisErrorMessage(code, "BRK-B")).toBe(text);
  });

  it("names the time for rate-limited", () => {
    expect(thesisErrorMessage("rate-limited", "AAPL", "2026-12-12T14:10:00.000Z")).toBe(
      "You can check this thesis again after 2026-12-12 14:10 UTC.",
    );
  });

  it("names the time for the daily limit, with the cap of 10", () => {
    expect(thesisErrorMessage("daily-limit", "AAPL", "2026-12-13T09:15:00.000Z")).toBe(
      "You've used today's 10 thesis checks. You can check again after 2026-12-13 09:15 UTC.",
    );
  });

  it("still gives fixed text when a limit comes without a time", () => {
    expect(thesisErrorMessage("rate-limited", "AAPL")).toBe("You can check this thesis again in a few minutes.");
    expect(thesisErrorMessage("daily-limit", "AAPL")).toBe(
      "You've used today's 10 thesis checks. You can check again tomorrow.",
    );
  });
});

describe("retryTimeLabel", () => {
  it("shows a whole minute as it is", () => {
    expect(retryTimeLabel("2026-12-12T14:10:00.000Z")).toBe("2026-12-12 14:10 UTC");
  });

  it("rounds up to the next minute, so the time shown is never too early", () => {
    expect(retryTimeLabel("2026-12-12T14:10:20.000Z")).toBe("2026-12-12 14:11 UTC");
    expect(retryTimeLabel("2026-12-12T23:59:00.001Z")).toBe("2026-12-13 00:00 UTC");
  });
});
