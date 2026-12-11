import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NavLinks } from "./nav-links";

function links(html: string): { href: string; text: string; current: boolean }[] {
  return [...html.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map(([, attrs, text]) => ({
    href: attrs.match(/\shref="([^"]*)"/)?.[1] ?? "",
    text,
    current: /\saria-current="page"/.test(attrs),
  }));
}

describe("NavLinks", () => {
  it("links to Dashboard, Import and Clubs", () => {
    const html = renderToStaticMarkup(<NavLinks />);

    expect(links(html).map(({ href, text }) => ({ href, text }))).toEqual([
      { href: "/dashboard", text: "Dashboard" },
      { href: "/import", text: "Import" },
      { href: "/clubs", text: "Clubs" },
    ]);
  });

  it("marks the active section as the current page", () => {
    const html = renderToStaticMarkup(<NavLinks active="clubs" />);

    expect(links(html).filter((link) => link.current).map((link) => link.text)).toEqual(["Clubs"]);
  });

  it("marks no link without an active section", () => {
    const html = renderToStaticMarkup(<NavLinks />);

    expect(links(html).some((link) => link.current)).toBe(false);
  });

  it("is a labelled navigation landmark", () => {
    const html = renderToStaticMarkup(<NavLinks active="dashboard" />);

    expect(html).toMatch(/^<nav\b[^>]*\saria-label="Main"/);
  });
});
