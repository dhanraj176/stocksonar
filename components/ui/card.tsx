import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

type CardProps = Omit<ComponentProps<"section">, "title"> & { title?: ReactNode };

// The raised-surface look, for anything that isn't a <section> (such as the dashboard's summary
// tiles). Solid surface, except inside AppShell, where frost-card makes it frosted glass over the
// ink background (app/globals.css).
export const cardClasses = "rounded-2xl border border-line bg-surface shadow-card frost-card";

// A page section on a raised surface. `title` renders as the section's <h2> (weight 500 from
// the base heading styles).
export function Card({ title, className, children, ...props }: CardProps) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-4 p-5 sm:p-6", cardClasses, className)} {...props}>
      {title && <h2 className="text-lg">{title}</h2>}
      {children}
    </section>
  );
}
