import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThesisBadge } from "./thesis-badge";

function badge(html: string): { tone: string | null; text: string } {
  const match = html.match(/<span\b([^>]*)>([^<]*)<\/span>/);
  return { tone: match?.[1].match(/\sdata-tone="([^"]*)"/)?.[1] ?? null, text: match?.[2] ?? "" };
}

describe("ThesisBadge", () => {
  it.each([
    ["weakened", "Thesis weakened", "danger"],
    ["mixed", "Thesis mixed", "muted"],
    ["supported", "Thesis supported", "success"],
    ["insufficient", "Not enough evidence", "muted"],
    [null, "Not checked", "muted"],
  ] as const)("shows %s as %j (%s)", (verdict, text, tone) => {
    const html = renderToStaticMarkup(<ThesisBadge ticker="AAPL" verdict={verdict} />);

    expect(badge(html)).toEqual({ tone, text });
    expect(html).not.toContain("<a");
  });

  it("links to the report to add a thesis when there is none", () => {
    const html = renderToStaticMarkup(<ThesisBadge ticker="BRK-B" verdict="none" />);
    const link = html.match(/<a\b([^>]*)>([^<]*)<\/a>/);

    expect(link?.[1]).toMatch(/\shref="\/reports\/BRK-B"/);
    expect(link?.[2]).toBe("Add a thesis");
  });
});
