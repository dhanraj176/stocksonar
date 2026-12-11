import type { ReactNode } from "react";

// The pop-in page transition. Each page renders one root element (a flex column, or <main>);
// the `pop-in-stagger` utility in app/globals.css animates that root's children with a short
// stagger, and does nothing under prefers-reduced-motion. `contents` keeps this wrapper out of
// the layout, so the page root stays a direct flex item of <main> or <body>.
// Rendered by each segment's template.tsx (which remounts on navigation) and by the landing page.
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="contents pop-in-stagger">{children}</div>;
}
