import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "./page";

const html = renderToStaticMarkup(<Home />);
const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

function linksTo(href: string): string[] {
  return [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
    .filter(([, h]) => h === href)
    .map(([, , inner]) => inner.replace(/<[^>]+>/g, "").trim());
}

describe("landing page", () => {
  it("has the two-line headline in one h1", () => {
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    expect(h1.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()).toBe(
      "Know why you own it. Research, not advice.",
    );
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });

  it("sends 'Create an account' to /signup and 'Log in' to /login", () => {
    expect(linksTo("/signup")).toContain("Create an account");
    expect(linksTo("/login")).toContain("Log in");
  });

  it("links to the how-it-works section, which exists", () => {
    expect(linksTo("#how-it-works")).toEqual(["How it works"]);
    expect(html).toMatch(/<section\b[^>]*\sid="how-it-works"/);
  });

  it("states in the footer that it's research, not advice", () => {
    const footer = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1] ?? "";
    expect(footer).toContain("Research, not advice. StockSonar never tells you to buy or sell.");
    expect(footer).toContain("Video generated with Google Veo.");
  });

  it("has no <video> in the server HTML", () => {
    expect(html).not.toContain("<video");
  });

  it("doesn't tell anyone to buy or sell, or promise returns", () => {
    const withoutDisclaimer = text.replace("StockSonar never tells you to buy or sell.", "");
    expect(withoutDisclaimer).not.toMatch(/\b(buy|sell|beat the market|returns?|profit|guarantee)/i);
  });
});
