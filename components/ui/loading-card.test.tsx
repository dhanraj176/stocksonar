import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingCard } from "./loading-card";

describe("LoadingCard", () => {
  it("puts the loading line inside a frosted card, never bare on the page background", () => {
    const html = renderToStaticMarkup(<LoadingCard>Loading your clubs…</LoadingCard>);
    expect(html).toMatch(/^<section\b[^>]*class="[^"]*\bfrost-card\b/);
    expect(html).toMatch(/<p class="text-sm text-muted">Loading your clubs…<\/p>/);
  });

  it("marks the card busy for assistive tech", () => {
    expect(renderToStaticMarkup(<LoadingCard>Loading…</LoadingCard>)).toContain('aria-busy="true"');
  });
});
