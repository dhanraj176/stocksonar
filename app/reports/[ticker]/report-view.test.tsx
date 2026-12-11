import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AcceptedReport } from "@/lib/agents/accepted-report";
import { ReportView } from "./report-view";

type Anchor = { href: string | null; target: string | null; rel: string | null; text: string; inner: string };

function attribute(attributes: string, name: string): string | null {
  return attributes.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
}

function anchors(html: string): Anchor[] {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map(([, attributes, inner]) => ({
    href: attribute(attributes, "href"),
    target: attribute(attributes, "target"),
    rel: attribute(attributes, "rel"),
    text: inner.replace(/<[^>]+>/g, ""),
    inner,
  }));
}

/** The markup of the list item that contains `text`. */
function itemWith(html: string, text: string): string {
  const item = [...html.matchAll(/<li\b[^>]*>(.*?)<\/li>/g)].find(([, inner]) => inner.includes(text));
  expect(item, `a list item with ${text}`).toBeDefined();
  return item?.[1] ?? "";
}

const data: AcceptedReport = {
  ticker: "AAPL",
  report: {
    bull: [
      { text: "Bull one: filed its 10-K.", sourceIds: ["src-10k"] },
      { text: "Bull two: filed an 8-K.", sourceIds: ["src-8k", "src-10k"] },
    ],
    bear: [{ text: "Bear one: an insider filed a Form 4.", sourceIds: ["src-4"] }],
  },
  challenges: [{ target: { section: "bull", claim: 2 }, text: "The 8-K is only a filing date.", sourceIds: ["src-8k"] }],
  sources: [
    { id: "src-10k", url: "https://www.sec.gov/Archives/10k.htm", title: "10-K filed 2026-11-03" },
    { id: "src-8k", url: "https://www.sec.gov/Archives/8k.htm", title: "8-K filed 2026-11-20" },
    { id: "src-4", url: "https://www.sec.gov/Archives/form4.xml" },
  ],
};

describe("ReportView", () => {
  it("shows the bull and bear claims in order", () => {
    const html = renderToStaticMarkup(<ReportView data={data} />);

    const bullOne = html.indexOf("Bull one");
    const bullTwo = html.indexOf("Bull two");
    const bearOne = html.indexOf("Bear one");
    expect(bullOne).toBeGreaterThan(-1);
    expect(bullOne).toBeLessThan(bullTwo);
    expect(bullTwo).toBeLessThan(bearOne);
    expect(html).toContain("Bull case");
    expect(html).toContain("Bear case");
    // Numbered lists, so a challenge's "claim 2" can be found.
    expect(html.match(/<ol\b/g)).toHaveLength(2);
  });

  it("links each claim to its sources, labeled with the title, opening in a new tab", () => {
    const html = renderToStaticMarkup(<ReportView data={data} />);

    const links = anchors(itemWith(html, "Bull two"));
    expect(links.map((link) => link.href)).toEqual(["https://www.sec.gov/Archives/8k.htm", "https://www.sec.gov/Archives/10k.htm"]);
    for (const link of links) {
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noopener noreferrer");
    }
    expect(links[0].text).toBe("8-K filed 2026-11-20 (opens in a new tab)");
  });

  it("labels a source with its id when it has no title", () => {
    const html = renderToStaticMarkup(<ReportView data={data} />);

    const [link] = anchors(itemWith(html, "Bear one"));
    expect(link.href).toBe("https://www.sec.gov/Archives/form4.xml");
    expect(link.text).toBe("src-4 (opens in a new tab)");
  });

  it("tells screen readers that each citation opens a new tab", () => {
    const html = renderToStaticMarkup(<ReportView data={data} />);

    const links = anchors(html);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.inner).toContain('<span class="sr-only"> (opens in a new tab)</span>');
    }
  });

  it("names each challenge's target and links its sources", () => {
    const html = renderToStaticMarkup(<ReportView data={data} />);

    const item = itemWith(html, "The 8-K is only a filing date.");
    expect(item).toContain("Challenges bull claim 2");
    expect(anchors(item).map((link) => link.href)).toEqual(["https://www.sec.gov/Archives/8k.htm"]);
  });

  it("shows a source whose URL isn't https as a label without a link", () => {
    const unsafe: AcceptedReport = {
      ...data,
      sources: data.sources.map((source) => (source.id === "src-4" ? { ...source, url: "javascript:alert(1)" } : source)),
    };
    const html = renderToStaticMarkup(<ReportView data={unsafe} />);

    const item = itemWith(html, "Bear one");
    expect(anchors(item)).toEqual([]);
    expect(item).toContain("src-4");
    expect(html).not.toContain("javascript:");
  });

  it("escapes markup in the model's text", () => {
    const hostile: AcceptedReport = {
      ...data,
      report: { ...data.report, bear: [{ text: "<img src=x onerror=alert(1)>", sourceIds: ["src-4"] }] },
    };
    const html = renderToStaticMarkup(<ReportView data={hostile} />);

    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
