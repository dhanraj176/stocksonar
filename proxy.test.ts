import { describe, expect, it } from "vitest";
import { config } from "./proxy";

// The matcher is a path-to-regexp pattern made of one regex group, so it reads as a plain regex.
const matches = (path: string) => config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));

describe("proxy matcher", () => {
  it.each(["/", "/login", "/dashboard", "/clubs/abc", "/join/token"])("runs the session proxy on %s", (path) => {
    expect(matches(path)).toBe(true);
  });

  // Static files in public/ skip the proxy, so signed-out visitors get them instead of a
  // redirect to /login (a redirected video would never play on the landing page).
  it.each([
    "/hero/landing-hero.mp4",
    "/hero/ink-hero.mp4",
    "/hero/landing-hero-start.jpg",
    "/favicon.ico",
    "/logo.svg",
    "/thumbnail.png",
  ])("skips static file %s", (path) => {
    expect(matches(path)).toBe(false);
  });
});
