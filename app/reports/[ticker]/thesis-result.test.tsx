import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ThesisRecord } from "@/lib/db/theses";
import type { Evidence } from "@/lib/domain/thesis";
import { THESIS_DISCLAIMER_TEXT, ThesisDisclosure, ThesisResult } from "./thesis-result";

const evidence: Evidence = {
  items: [
    { stance: "for", text: "A director bought 5,000 shares.", sourceIds: ["edgar:buy"] },
    { stance: "against", text: "The CFO sold 10,000 shares.", sourceIds: ["edgar:sell"] },
  ],
  sources: [
    { id: "edgar:buy", url: "https://www.sec.gov/buy.xml", title: "Form 4 filed 2026-10-01" },
    { id: "edgar:sell", url: "https://www.sec.gov/sell.xml", title: "Form 4 filed 2026-11-02" },
  ],
};

const weakened: ThesisRecord = {
  ticker: "AAPL",
  thesis: "Insiders keep buying.",
  verdict: "weakened",
  evidence,
  checkedAt: "2026-12-12T14:00:20.123Z",
  checkStartedAt: "2026-12-12T14:00:00.000Z",
  dismissedSourceIds: [],
};

// Tags stripped and apostrophes decoded, as a reader sees it (like disclaimer.test.tsx).
const text = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");

/** The markup from a heading with `title` up to the next heading (or the end). */
function section(html: string, title: string): string {
  const start = html.indexOf(`>${title}</h`);
  expect(start, `a heading ${title}`).toBeGreaterThan(-1);
  const rest = html.slice(start + title.length);
  const next = rest.search(/<h\d/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("ThesisResult", () => {
  it.each([
    ["supported", "The filings support your thesis"],
    ["mixed", "The filings are mixed on your thesis"],
    ["weakened", "The filings weaken your thesis"],
    ["insufficient", "There isn't enough in the filings to judge it."],
  ] as const)("shows the fixed line for %s", (verdict, line) => {
    const html = renderToStaticMarkup(<ThesisResult thesis={{ ...weakened, verdict }} />);

    expect(text(html)).toContain(line);
  });

  it("groups the evidence for and against, each with its source link", () => {
    const html = renderToStaticMarkup(<ThesisResult thesis={weakened} />);
    const forPart = section(html, "Evidence for");
    const againstPart = section(html, "Evidence against");

    expect(text(forPart)).toContain("A director bought 5,000 shares.");
    expect(forPart).toContain('href="https://www.sec.gov/buy.xml"');
    expect(text(forPart)).not.toContain("The CFO sold");
    expect(text(againstPart)).toContain("The CFO sold 10,000 shares.");
    expect(againstPart).toContain('href="https://www.sec.gov/sell.xml"');
  });

  it("opens source links in a new tab without an opener or referrer", () => {
    const html = renderToStaticMarkup(<ThesisResult thesis={weakened} />);
    const anchors = [...html.matchAll(/<a\b([^>]*)>/g)].map(([, attributes]) => attributes);

    expect(anchors).toHaveLength(2);
    for (const attributes of anchors) {
      expect(attributes).toContain('target="_blank"');
      expect(attributes).toContain('rel="noopener noreferrer"');
    }
  });

  it("shows when it was checked and when the next check is allowed, rounded up", () => {
    const html = text(renderToStaticMarkup(<ThesisResult thesis={weakened} />));

    expect(html).toContain("Checked 2026-12-12 14:00 UTC");
    // checked_at + 10 minutes is 14:10:20.123, so the page says 14:11.
    expect(html).toContain("You can check again after 2026-12-12 14:11 UTC.");
  });

  it("shows the disclaimer as fixed text", () => {
    expect(THESIS_DISCLAIMER_TEXT).toBe(
      "Research, not advice. This check compares your thesis with recent SEC filings and insider trades. It doesn't tell you to buy, sell or hold any security. It's written by an AI model and can be wrong, so check the linked sources.",
    );
    expect(text(renderToStaticMarkup(<ThesisResult thesis={weakened} />))).toContain(THESIS_DISCLAIMER_TEXT);
  });

  it("escapes model text", () => {
    const hostile: ThesisRecord = {
      ...weakened,
      evidence: {
        ...evidence,
        items: [{ stance: "against", text: '<img src=x onerror="alert(1)"> sold shares', sourceIds: ["edgar:sell"] }],
      },
    };
    const html = renderToStaticMarkup(<ThesisResult thesis={hostile} />);

    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; sold shares");
  });

  it("renders the dismiss slot only while the alert is active", () => {
    const slot = <button type="submit">Dismiss</button>;

    expect(renderToStaticMarkup(<ThesisResult thesis={weakened} dismiss={slot} />)).toContain(">Dismiss</button>");
    expect(
      renderToStaticMarkup(<ThesisResult thesis={{ ...weakened, verdict: "mixed" }} dismiss={slot} />),
    ).not.toContain("Dismiss");
    expect(
      renderToStaticMarkup(
        <ThesisResult thesis={{ ...weakened, dismissedSourceIds: ["edgar:sell"] }} dismiss={slot} />,
      ),
    ).not.toContain("Dismiss");
  });

  it("renders nothing for a thesis that hasn't been checked", () => {
    const unchecked: ThesisRecord = { ...weakened, verdict: null, evidence: null, checkedAt: null };

    expect(renderToStaticMarkup(<ThesisResult thesis={unchecked} />)).toBe("");
  });
});

describe("ThesisDisclosure", () => {
  it("says exactly what checking sends, and to whom", () => {
    expect(text(renderToStaticMarkup(<ThesisDisclosure />))).toBe(
      "Checking sends your thesis and recent SEC filings to an AI model (Google Gemini). Don't include personal or account details.",
    );
  });
});
