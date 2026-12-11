import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeroVideo } from "./hero-video";

const props = {
  src: "/hero/a.mp4",
  smallSrc: "/hero/a-sm.mp4",
  poster: "/hero/a-start.jpg",
  still: "/hero/a-still.jpg",
  width: 1600,
  height: 900,
  objectPosition: "50% 50%",
  minWidth: 0,
};

function imgTags(html: string): string[] {
  return html.match(/<img\b[^>]*>/g) ?? [];
}

// HTML attribute names are case-insensitive (React writes `fetchPriority`), so match them that way.
function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i"))?.[1];
}

describe("HeroVideo", () => {
  it("has no <video> in the server HTML, so the video only mounts after hydration", () => {
    const html = renderToStaticMarkup(<HeroVideo {...props} eager />);
    expect(html).not.toContain("<video");
    expect(html).not.toContain(".mp4");
  });

  it("server-renders the poster (hidden under reduced motion) and the still (shown only under it)", () => {
    const [poster, still] = imgTags(renderToStaticMarkup(<HeroVideo {...props} eager />));
    expect(attr(poster, "src")).toBe(props.poster);
    expect(attr(poster, "class")).toContain("motion-reduce:hidden");
    expect(attr(still, "src")).toBe(props.still);
    expect(attr(still, "class")?.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "motion-reduce:block"]));
  });

  it("marks both images decorative, sized and cover-fitted at the given position", () => {
    for (const img of imgTags(renderToStaticMarkup(<HeroVideo {...props} eager={false} />))) {
      expect(attr(img, "alt")).toBe("");
      expect(attr(img, "aria-hidden")).toBe("true");
      expect(attr(img, "width")).toBe("1600");
      expect(attr(img, "height")).toBe("900");
      expect(attr(img, "decoding")).toBe("async");
      expect(attr(img, "class")).toContain("object-cover");
      expect(attr(img, "style")).toContain("object-position:50% 50%");
    }
  });

  it("loads the poster eagerly at high priority when eager", () => {
    const [poster] = imgTags(renderToStaticMarkup(<HeroVideo {...props} eager />));
    expect(attr(poster, "loading")).toBe("eager");
    expect(attr(poster, "fetchpriority")).toBe("high");
  });

  it("takes an optional playbackRate without changing the server HTML (it's set on the video after mount)", () => {
    const withRate = renderToStaticMarkup(<HeroVideo {...props} eager playbackRate={0.5} />);
    expect(withRate).toBe(renderToStaticMarkup(<HeroVideo {...props} eager />));
    expect(withRate.toLowerCase()).not.toContain("playbackrate");
  });

  it("lazy-loads both images when not eager, so a hidden panel downloads nothing", () => {
    for (const img of imgTags(renderToStaticMarkup(<HeroVideo {...props} eager={false} />))) {
      expect(attr(img, "loading")).toBe("lazy");
      expect(attr(img, "fetchpriority")).toBeUndefined();
    }
  });
});
