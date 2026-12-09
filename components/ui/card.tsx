import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

type CardProps = Omit<ComponentProps<"section">, "title"> & { title?: ReactNode };

// A page section on a raised surface. `title` renders as the section's <h2> (weight 500 from
// the base heading styles).
export function Card({ title, className, children, ...props }: CardProps) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6",
        className,
      )}
      {...props}
    >
      {title && <h2 className="text-lg">{title}</h2>}
      {children}
    </section>
  );
}
