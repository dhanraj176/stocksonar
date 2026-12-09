import type { ComponentProps } from "react";
import { cn } from "./cn";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

// Pills, at least 44px tall (min-h-11) at every size, so they're comfortable touch targets.
const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-60";

const variants: Record<ButtonVariant, string> = {
  // White on ink 6.18:1, on ink-hover 7.99:1.
  primary: "bg-ink text-white hover:bg-ink-hover",
  secondary: "border border-field bg-surface text-text hover:bg-canvas",
  // Ink on canvas 5.30:1. Never hover to `line`: ink on line is 3.88:1.
  ghost: "text-ink hover:bg-canvas hover:text-ink-hover",
  // White on danger 6.91:1.
  danger: "bg-danger text-white hover:bg-danger/90",
};

const sizes: Record<ButtonSize, string> = {
  sm: "px-4 text-sm",
  md: "px-5 text-sm",
};

// For a next/link Link (or an <a>) that should look like a button.
export function buttonClasses({
  variant = "primary",
  size = "md",
}: { variant?: ButtonVariant; size?: ButtonSize } = {}): string {
  return cn(base, variants[variant], sizes[size]);
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize };

// No default `type`: callers say "submit" or "button", as the forms already do.
export function Button({ variant, size, className, ...props }: ButtonProps) {
  return <button className={cn(buttonClasses({ variant, size }), className)} {...props} />;
}
