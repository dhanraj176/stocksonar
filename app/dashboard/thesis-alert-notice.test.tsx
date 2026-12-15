import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ThesisAlertNotice } from "./thesis-alert-notice";

vi.mock("@/app/reports/thesis-actions", () => ({ dismissThesisAlert: vi.fn() }));

const html = () => renderToStaticMarkup(<ThesisAlertNotice ticker="AAPL" checkedAt="2026-12-12T14:00:20.123Z" />);

describe("ThesisAlertNotice", () => {
  it("says exactly which thesis is weakened, as a warning", () => {
    const markup = html();

    expect(markup).toMatch(/data-tone="warning"/);
    expect(markup.replace(/<[^>]+>/g, "")).toContain("Your thesis for AAPL is weakened by recent filings.");
  });

  it("links the ticker to its report", () => {
    const link = html().match(/<a\b([^>]*)>([^<]*)<\/a>/);

    expect(link?.[1]).toMatch(/\shref="\/reports\/AAPL"/);
    expect(link?.[2]).toBe("AAPL");
  });

  it("has a Dismiss button that sends the ticker and the check time the user saw", () => {
    const markup = html();

    expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>Dismiss<\/button>/);
    expect(markup).toMatch(/<input[^>]*name="ticker"[^>]*value="AAPL"/);
    expect(markup).toMatch(/<input[^>]*name="checkedAt"[^>]*value="2026-12-12T14:00:20.123Z"/);
  });
});
