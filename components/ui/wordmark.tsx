import { cn } from "./cn";

// The "StockSonar" wordmark: a small ink dot, then the name in Inter 600. Plain text, not a link.
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold text-text", className)}>
      <span aria-hidden="true" className="size-2 rounded-full bg-ink" />
      StockSonar
    </span>
  );
}
