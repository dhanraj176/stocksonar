import type { ReactNode } from "react";
import { Card } from "./card";

// A Suspense fallback line on a card. In AppShell the background's veil is light only at the top
// (app/globals.css), so text never sits bare on the page below that; a loading line is no exception.
export function LoadingCard({ children }: { children: ReactNode }) {
  return (
    <Card aria-busy="true">
      <p className="text-sm text-muted">{children}</p>
    </Card>
  );
}
