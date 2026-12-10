import type { ReactNode } from "react";
import { HeroVideo } from "./hero-video";
import { PageTransition } from "./page-transition";
import { Wordmark } from "./wordmark";

// The login and signup frame: the page's card on the left under the wordmark, vertically centered,
// and from md an ink-bloom video panel on the right. Below md the panel is display:none and its
// images are lazy, and HeroVideo's minWidth keeps the video off, so phones download nothing from it.
// Only the left column pops in; the panel and its video never animate.
export function AuthSplit({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh flex-1 overflow-x-clip md:grid-cols-2 lg:grid-cols-[5fr_7fr]">
      <PageTransition>
        <div className="flex flex-col items-center justify-center gap-4 px-4 py-10">
          <Wordmark className="text-lg" />
          {children}
        </div>
      </PageTransition>
      <div className="relative hidden bg-bloom md:block">
        <HeroVideo
          src="/hero/ink-hero.mp4"
          poster="/hero/ink-hero-start.jpg"
          still="/hero/ink-hero-still.jpg"
          width={1280}
          height={654}
          objectPosition="80% 50%"
          minWidth={768}
          eager={false}
          className="absolute inset-0"
        />
        <p className="absolute bottom-4 left-6 z-10 text-xs text-muted">Video generated with Google Veo</p>
      </div>
    </main>
  );
}
