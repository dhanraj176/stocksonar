import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Disclaimer, DISCLAIMER_TEXT, ReportError } from "./disclaimer";

function textOf(html: string): string {
  return html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");
}

describe("Disclaimer", () => {
  it("says research, not advice, in fixed text", () => {
    expect(DISCLAIMER_TEXT).toBe(
      "Research, not advice. This report summarizes SEC filings and insider trades so you can weigh the evidence. It doesn't tell you to buy, sell or hold any security. It's written by an AI model from those filings and can be wrong, so check the linked sources.",
    );
    expect(textOf(renderToStaticMarkup(<Disclaimer />))).toContain(DISCLAIMER_TEXT);
  });
});

describe("ReportError", () => {
  it("shows the fixed message for its code, then the disclaimer", () => {
    const text = textOf(renderToStaticMarkup(<ReportError code="not-found" ticker="ZZZZZZ" />));

    const message = "We couldn't find SEC filings for ZZZZZZ. Check the ticker and try again.";
    expect(text).toContain(message);
    expect(text).toContain(DISCLAIMER_TEXT);
    expect(text.indexOf(message)).toBeLessThan(text.indexOf(DISCLAIMER_TEXT));
  });

  it("shows the disclaimer for an invalid ticker too", () => {
    const text = textOf(renderToStaticMarkup(<ReportError code="invalid" ticker="" />));

    expect(text).toContain("That isn't a valid ticker. Use a symbol like AAPL or BRK.B.");
    expect(text).toContain(DISCLAIMER_TEXT);
  });

  it("marks the message as an error", () => {
    const html = renderToStaticMarkup(<ReportError code="busy" ticker="AAPL" />);

    expect(html).toContain('data-tone="error"');
  });
});
