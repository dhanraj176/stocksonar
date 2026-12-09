import type { ReactNode } from "react";
import { cn } from "./cn";

type StatusTone = "neutral" | "error" | "success";

const statusToneClasses: Record<StatusTone, string> = {
  neutral: "text-text",
  error: "text-danger",
  success: "text-success",
};

// A form's result line. It's always rendered, so screen readers announce a message the
// moment it appears, and min-h-5 keeps the form from jumping.
export function StatusMessage({
  tone = "neutral",
  className,
  children,
}: {
  tone?: StatusTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p aria-live="polite" className={cn("min-h-5 text-sm", statusToneClasses[tone], className)}>
      {children}
    </p>
  );
}

type NoticeTone = "warning" | "error" | "info";

// The left accent carries the tone; the text stays in the text color. wash is decorative
// (never text), so it's fine as the warning accent.
const noticeToneClasses: Record<NoticeTone, string> = {
  warning: "border-l-wash",
  error: "border-l-danger",
  info: "border-l-ink",
};

// A bordered box for information that is part of the page, such as a concentration warning.
// Not a live region: it is there when the page renders. data-tone names the tone for tests
// and styling hooks, so neither depends on class names.
export function Notice({
  tone,
  className,
  children,
}: {
  tone: NoticeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-tone={tone}
      className={cn(
        "rounded-lg border border-l-4 border-line bg-surface px-4 py-3 text-sm text-text",
        noticeToneClasses[tone],
        className,
      )}
    >
      {children}
    </div>
  );
}
