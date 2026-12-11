import type { ReactNode } from "react";
import { PageTransition } from "@/components/ui/page-transition";

// A template remounts on every navigation within /clubs, including /clubs → /clubs/[id], so
// the page pops in each time. It sits inside the layout's AppShell <main>, so the header never
// animates.
export default function Template({ children }: { children: ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
