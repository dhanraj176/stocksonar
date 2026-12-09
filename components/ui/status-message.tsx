import type { ReactNode } from "react";
import { cn } from "./cn";

type StatusTone = "neutral" | "error" | "success";

const statusToneClasses: Record<StatusTone, string> = {
  neutral: "",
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

type NoticeTone = "warning" | "error";

const noticeToneClasses: Record<NoticeTone, string> = {
  warning: "border-warning",
  error: "border-danger",
};

// A bordered box for information that is part of the page, such as a concentration warning.
// Not a live region: it is there when the page renders.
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
    <div className={cn("rounded-md border border-l-4 bg-surface px-3 py-2 text-sm", noticeToneClasses[tone], className)}>
      {children}
    </div>
  );
}
