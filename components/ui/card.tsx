import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

type CardProps = Omit<ComponentProps<"section">, "title"> & { title?: ReactNode };

// A page section on a raised surface. `title` renders as the section's <h2>.
export function Card({ title, className, children, ...props }: CardProps) {
  return (
    <section
      className={cn("flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface p-4 sm:p-6", className)}
      {...props}
    >
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
