export type HeroVideoConditions = {
  viewportWidth: number;
  minWidth: number;
  reducedMotion: boolean;
  saveData: boolean;
};

// A hero video plays only on a wide enough screen, and never for people who asked for
// reduced motion or for less data use. Everyone else gets a still image.
export function shouldPlayHeroVideo({ viewportWidth, minWidth, reducedMotion, saveData }: HeroVideoConditions): boolean {
  return viewportWidth >= minWidth && !reducedMotion && !saveData;
}
