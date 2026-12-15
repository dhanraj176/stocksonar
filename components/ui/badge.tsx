import type { ReactNode } from "react";
import { cn } from "./cn";

type BadgeTone = "success" | "danger" | "muted";

// Text on surface: success, danger and muted are all AA on surface (app/globals.css). The tone is
// in the words too ("Thesis weakened"), so color is never the only signal.
const toneClasses: Record<BadgeTone, string> = {
  success: "text-success",
  danger: "text-danger",
  muted: "text-muted",
};

// A small status label. data-tone names the tone for tests and styling hooks.
export function Badge({ tone, className, children }: { tone: BadgeTone; className?: string; children: ReactNode }) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex w-fit items-center rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-medium",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
