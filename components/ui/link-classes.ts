// Inline text links (next/link Link or a plain <a>): ink, always underlined so a link doesn't
// rely on color alone. Ink text is 5.30:1 on canvas and 5.83:1 on surface; don't put links on
// paper below 24px (4.09:1).
export const linkClasses =
  "font-medium text-ink underline underline-offset-2 hover:text-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
