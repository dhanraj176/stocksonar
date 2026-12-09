import type { ComponentProps } from "react";
import { cn } from "./cn";

// A wide table scrolls inside its own wrapper, so the page never scrolls sideways on a phone.
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="max-w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-left text-sm", className)} {...props} />
    </div>
  );
}

type CellProps = { numeric?: boolean };

export function Th({ numeric, className, ...props }: ComponentProps<"th"> & CellProps) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-border-strong px-3 py-2 font-medium whitespace-nowrap text-muted",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ numeric, className, ...props }: ComponentProps<"td"> & CellProps) {
  return (
    <td
      className={cn("border-b border-border px-3 py-2 align-top", numeric && "text-right tabular-nums", className)}
      {...props}
    />
  );
}
