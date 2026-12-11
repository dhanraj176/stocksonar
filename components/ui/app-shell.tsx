import Link from "next/link";
import type { ReactNode } from "react";
import { logOut } from "@/app/(auth)/actions";
import { Button } from "./button";
import { HeroVideo } from "./hero-video";
import { NavLinks, type NavSection } from "./nav-links";

// The page width and padding the shell uses: 1120px max, 24px padding on mobile, 64px on desktop.
const frame = "mx-auto w-full max-w-280 px-6 lg:px-16";

// The signed-in page frame: a fixed, blurred ink background, a skip link, a frosted top bar with
// the wordmark, the main nav and Log out, and <main>, whose Cards are frosted ([data-frost]). Each
// section's layout.tsx renders it with its own `active` section. A server component; the only
// client JavaScript is HeroVideo's. The top bar is frosted surface, not paper: the nav's ink text
// is small, and ink on paper is only allowed at 24px or larger.
export function AppShell({ active, children }: { active?: NavSection; children: ReactNode }) {
  return (
    <>
      <AppBackground />
      <a
        href="#main"
        className="sr-only rounded-full bg-surface px-4 py-2 text-sm font-medium text-text shadow-card focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <header className="frost-bar border-b">
        <div className={`${frame} flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-2`}>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 font-semibold text-text">
            <span aria-hidden="true" className="size-2 rounded-full bg-ink" />
            StockSonar
          </Link>
          {/* A POST to the logOut server action, never a link, so prefetching can't log anyone out. */}
          <form action={logOut} className="sm:order-last">
            <Button type="submit" variant="secondary" size="sm">
              Log out
            </Button>
          </form>
          <div className="basis-full sm:flex-1 sm:basis-auto">
            <NavLinks active={active} />
          </div>
        </div>
      </header>
      <main id="main" data-frost className={`${frame} flex flex-1 flex-col gap-6 overflow-x-clip py-8 lg:py-12`}>
        {children}
      </main>
    </>
  );
}

// The blurred ink loop, fixed behind the whole page and never animated by the page transition (it
// sits outside every template). Video only from 768px up, with no reduced motion and no Save-Data,
// at half speed; otherwise the 3 KB still. Each section's layout renders its own AppShell, so the
// video resumes where it was (keepPosition) when the user moves between sections. The frame is
// 112% of the viewport (-6% on each side), so the blurred edges never show. The veil is light
// down to 260px and thin below it (app/globals.css), so text below 260px goes on cards.
function AppBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-paper">
      <HeroVideo
        src="/hero/ink-blur.mp4"
        poster="/hero/ink-blur-still.webp"
        still="/hero/ink-blur-still.webp"
        width={640}
        height={360}
        objectPosition="60% 55%"
        minWidth={768}
        playbackRate={0.5}
        keepPosition
        eager
        className="absolute -inset-[6%]"
      />
      <div className="veil-gradient absolute inset-0" />
    </div>
  );
}
