import Link from "next/link";
import type { ReactNode } from "react";
import { logOut } from "@/app/(auth)/actions";
import { Button } from "./button";
import { NavLinks, type NavSection } from "./nav-links";

// The signed-in page frame: skip link, header with the main nav and Log out, and <main>.
// Each section's layout.tsx renders it with its own `active` section. A server component
// with no client JavaScript, so it prerenders with the static shell on every route.
export function AppShell({ active, children }: { active?: NavSection; children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-md bg-surface px-3 py-2 text-sm font-medium text-foreground shadow focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/dashboard" className="rounded-md text-base font-semibold">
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
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </>
  );
}
