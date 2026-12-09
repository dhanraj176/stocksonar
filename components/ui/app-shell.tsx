import Link from "next/link";
import type { ReactNode } from "react";
import { logOut } from "@/app/(auth)/actions";
import { Button } from "./button";
import { NavLinks, type NavSection } from "./nav-links";

// The page width and padding the shell uses: 1120px max, 24px padding on mobile, 64px on desktop.
const frame = "mx-auto w-full max-w-280 px-6 lg:px-16";

// The signed-in page frame: skip link, a surface top bar with the wordmark, the main nav and
// Log out, and <main> on the canvas page. Each section's layout.tsx renders it with its own
// `active` section. A server component with no client JavaScript, so it prerenders with the
// static shell on every route. The top bar is surface, not paper: the nav's ink text is small,
// and ink on paper is only allowed at 24px or larger.
export function AppShell({ active, children }: { active?: NavSection; children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-full bg-surface px-4 py-2 text-sm font-medium text-text shadow-card focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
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
      <main id="main" className={`${frame} flex flex-1 flex-col gap-6 overflow-x-clip py-8 lg:py-12`}>
        {children}
      </main>
    </>
  );
}
