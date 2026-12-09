import Link from "next/link";
import { cn } from "./cn";

export type NavSection = "dashboard" | "import" | "clubs";

export const NAV_ITEMS: readonly { section: NavSection; href: string; label: string }[] = [
  { section: "dashboard", href: "/dashboard", label: "Dashboard" },
  { section: "import", href: "/import", label: "Import" },
  { section: "clubs", href: "/clubs", label: "Clubs" },
];

// A server component: each section's layout says which section is active, so the nav needs
// no usePathname, no Suspense and no client JavaScript.
export function NavLinks({ active }: { active?: NavSection }) {
  return (
    <nav aria-label="Main">
      <ul className="flex flex-wrap items-center gap-1">
        {NAV_ITEMS.map((item) => {
          const current = item.section === active;
          return (
            <li key={item.section}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  current
                    ? "bg-accent text-accent-foreground"
                    : "text-muted hover:bg-surface-hover hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
