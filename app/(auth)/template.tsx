import type { ReactNode } from "react";
import { PageTransition } from "@/components/ui/page-transition";

// A template remounts on every navigation within the (auth) group (login ↔ signup), so the page
// pops in each time. These pages have no AppShell header, only their own <main>.
export default function Template({ children }: { children: ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
