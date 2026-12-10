import { describe, expect, it } from "vitest";
import { shouldPlayHeroVideo } from "./should-play-hero-video";

const minWidth = 768;

describe("shouldPlayHeroVideo", () => {
  // Every combination of wide enough × reduced motion × Save-Data: only the first plays.
  it.each([
    { viewportWidth: 1440, reducedMotion: false, saveData: false, expected: true },
    { viewportWidth: 1440, reducedMotion: true, saveData: false, expected: false },
    { viewportWidth: 1440, reducedMotion: false, saveData: true, expected: false },
    { viewportWidth: 1440, reducedMotion: true, saveData: true, expected: false },
    { viewportWidth: 390, reducedMotion: false, saveData: false, expected: false },
    { viewportWidth: 390, reducedMotion: true, saveData: false, expected: false },
    { viewportWidth: 390, reducedMotion: false, saveData: true, expected: false },
    { viewportWidth: 390, reducedMotion: true, saveData: true, expected: false },
  ])(
    "width $viewportWidth, reduced motion $reducedMotion, Save-Data $saveData → $expected",
    ({ viewportWidth, reducedMotion, saveData, expected }) => {
      expect(shouldPlayHeroVideo({ viewportWidth, minWidth, reducedMotion, saveData })).toBe(expected);
    },
  );

  it("doesn't play one pixel below minWidth", () => {
    expect(
      shouldPlayHeroVideo({ viewportWidth: minWidth - 1, minWidth, reducedMotion: false, saveData: false }),
    ).toBe(false);
  });

  it("plays at exactly minWidth", () => {
    expect(shouldPlayHeroVideo({ viewportWidth: minWidth, minWidth, reducedMotion: false, saveData: false })).toBe(
      true,
    );
  });

  it("plays at any width when minWidth is 0", () => {
    expect(shouldPlayHeroVideo({ viewportWidth: 320, minWidth: 0, reducedMotion: false, saveData: false })).toBe(true);
  });
});
