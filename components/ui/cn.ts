export type ClassPart = string | boolean | null | undefined;

// Joins the non-empty class strings, so components can write `cn("base", active && "text-accent")`.
// Booleans, null and undefined are ignored. It doesn't resolve conflicting Tailwind classes;
// callers pass classes that don't overlap.
export function cn(...parts: ClassPart[]): string {
  return parts.filter((part): part is string => typeof part === "string" && part !== "").join(" ");
}
