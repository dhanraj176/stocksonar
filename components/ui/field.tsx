import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "./cn";

// Text-like inputs: also for the few inputs that aren't a Field. Field border on surface is
// 3.85:1; the focus ring is 2px ink with an offset.
export const inputClasses =
  "w-full min-w-0 min-h-11 rounded-lg border border-field bg-surface px-3 py-2 text-base text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-60";

// The file-picker button uses the secondary button style (surface, field border, text color), so
// the form's submit button stays the card's one primary action.
export const fileInputClasses =
  "w-full min-w-0 text-sm text-text file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-solid file:border-field file:bg-surface file:px-5 file:text-sm file:font-medium file:text-text hover:file:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

type FieldProps = Omit<ComponentProps<"input">, "id"> & {
  label: ReactNode;
  hint?: ReactNode;
};

// A labelled input. useId ties the label (and the hint, if any) to the input, so every
// Field has an accessible name. Works in server and client components.
export function Field({ label, hint, className, ...input }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? hintId : undefined}
        className={cn(inputClasses, className)}
        {...input}
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

type CheckboxProps = Omit<ComponentProps<"input">, "type"> & { label: ReactNode };

// A native checkbox tinted with accent-color ink, in a 44px label row (the whole row is the
// click target).
export function Checkbox({ label, className, ...input }: CheckboxProps) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm text-text">
      <input
        type="checkbox"
        className={cn(
          "size-5 shrink-0 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
          className,
        )}
        {...input}
      />
      {label}
    </label>
  );
}
