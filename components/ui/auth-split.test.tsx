import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthSplit } from "./auth-split";

const html = renderToStaticMarkup(
  <AuthSplit>
    <form aria-label="Log in">form</form>
  </AuthSplit>,
);

describe("AuthSplit", () => {
  it("renders the page's form under the wordmark", () => {
    expect(html).toContain('<form aria-label="Log in">form</form>');
    expect(html.indexOf("StockSonar")).toBeLessThan(html.indexOf("<form"));
  });

  it("hides the video panel below md, with lazy images and no <video> in the server HTML", () => {
    const panel = html.match(/<div class="([^"]*\bbg-bloom\b[^"]*)">/)?.[1].split(/\s+/) ?? [];
    expect(panel).toEqual(expect.arrayContaining(["hidden", "md:block"]));
    const imgs = html.match(/<img\b[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(2);
    for (const img of imgs) expect(img).toContain('loading="lazy"');
    expect(html).not.toContain("<video");
    expect(html).not.toContain('rel="preload"');
  });

  it("credits the video", () => {
    expect(html).toContain("Video generated with Google Veo");
  });
});
