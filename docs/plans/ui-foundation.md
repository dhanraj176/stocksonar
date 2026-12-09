# Plan: UI foundation: shared layout, navigation and consistent styling (#49)

## Context
The app is close to unstyled. Each page builds its own Tailwind class strings: `inputClass`, `buttonClass`, `primaryButton` and `secondaryButton` are copied between `app/(auth)/auth-form.tsx`, `app/import/import-form.tsx` and `app/clubs/club-forms.tsx`. Navigation is ad hoc: a "Investment clubs" link and a Log out button on the dashboard, "Back to dashboard" on import, "Dashboard" on clubs. `globals.css` has only background and foreground tokens, and its `font-family: Arial` overrides the Geist font that `app/layout.tsx` loads.

Issue #49 adds a shared signed-in layout with a top nav, plus shared components that the pages use. The report page (#38, branch `feat/cited-stock-report`) will build on them. **No behavior changes:** server actions, data reads, validation, redirects and Suspense boundaries all stay as they are.

Acceptance criteria:
- A shared layout for signed-in pages, with a top nav (Dashboard, Import, Clubs, Log out) that highlights the current page.
- Consistent Tailwind styles for buttons, inputs, tables, cards and error/success messages, in shared components.
- The login, signup, dashboard, import, clubs and join pages use them.
- Light and dark mode both work.
- Phone width (375px) works with no horizontal scrolling.
- Accessible: every input has a label, focus states are visible, contrast is readable.
- All existing tests still pass, plus before/after screenshots (desktop and phone) taken with Playwright MCP.

## Decisions
- **Per-segment layouts, no route group** (the user's choice). No route folder moves. `app/dashboard/`, `app/import/`, `app/clubs/` and `app/join/` each get a three-line `layout.tsx` that renders `<AppShell>`. The #38 branch plans new files in `app/dashboard/` and `app/reports/`. Moving folders into `app/(app)/` would collide with those files when the branches merge. #38 adds its own `layout.tsx` to `app/reports/` later. The shell holds no client state, so remounting it when you move between sections costs nothing.
- **The layout names the active section** (the user's choice). Each layout passes its section: `<AppShell active="dashboard">`, `active="import"`, `active="clubs"`. `app/join/layout.tsx` passes `active="clubs"`, since joining is part of clubs. The prop's type is `NavSection = "dashboard" | "import" | "clubs"`, so a typo fails `tsc`. The nav is a plain server component:
  - no `usePathname`, no `<Suspense>` around it and no client JavaScript;
  - it prerenders with the static shell on every route, including `/clubs/[id]` and `/join/[token]`;
  - the active link gets `aria-current="page"` and the accent style.
  A layout that wants no highlight, such as #38's `app/reports/` for now, leaves `active` out.
- **Log out is a POST form** (the user's choice): `<form action={logOut}>` with a submit `Button`, posting to the existing `logOut` server action in `app/(auth)/actions.ts`. There is never a `Link` or `<a>` to a logout URL, so link prefetching can't log anyone out. The action itself is unchanged.
- **Components live in `components/ui/` at the repo root** (the user's choice), imported as `@/components/ui/<name>`. CLAUDE.md's Architecture section gets a `components/ui/` line so it no longer conflicts with "`app/`: routes and UI".
- **Dark mode follows the system** (the user's choice): `prefers-color-scheme`, as `globals.css` already does. There is no toggle and no stored setting, so there's no flash-before-hydration problem. Tailwind v4's `dark:` variant uses the same media query by default.
- **Theme tokens in `globals.css`.** Define CSS variables for `background`, `foreground`, `muted` (secondary text), `surface` (cards), `border`, `accent` (primary buttons, focus ring, active nav item), `danger`, `success` and `warning`. Each gets a dark-mode override and an `@theme inline` mapping, so components use `bg-surface`, `text-muted`, `border-border` and so on, with no `dark:` repeated in every component. Every text/background pair is checked for WCAG AA: 4.5:1 for body text, 3:1 for large text, UI borders and the focus ring. The body font becomes `var(--font-sans)` (Geist) in place of Arial.
- **Focus states.** Buttons, inputs and nav links get `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`. `globals.css` adds a base `:focus-visible` rule so plain text links get the same ring.
- **Signed-out pages use the same components** (the user's choice). Login, signup and the landing page `/` use `Card`, `Field`, `Button`/`buttonClasses` and `StatusMessage`, without the signed-in nav. They show a centered `Card` under a plain "StockSonar" heading.
- **One `<main>` per page.** `AppShell` renders a "Skip to content" link, the `<header>` with the nav, and `<main id="main">` around `children`. The signed-in pages change their outer `<main>` to a `<div>`. Signed-out pages keep their own `<main>`, since they have no shell.
- **Link text changes are listed in the PR** (the user's request), because Nakul's upcoming Playwright E2E test may select by them. The PR description gets a "Link and button text changes" section listing every removed, renamed, moved or added link and button text, with its page. Planned so far:

  | Page | Text | Change |
  | --- | --- | --- |
  | `/dashboard` | "Investment clubs" (link) | removed; the nav's "Clubs" replaces it |
  | `/dashboard` | "Log out" (button) | moved from the page body into the header nav; same text, still a submit button |
  | `/import` | "Back to dashboard" (link) | removed; the nav's "Dashboard" replaces it |
  | `/clubs` | "Dashboard" (link, next to the heading) | removed; the nav's "Dashboard" link has the same text |
  | every signed-in page | "StockSonar", "Dashboard", "Import", "Clubs" (links), "Log out" (button), "Skip to content" (link) | added by the shell |

  The PR also warns that Playwright's `getByRole("link", { name: "Import" })` matches by substring by default. On `/dashboard` it would match both the nav's "Import" and the existing "Import holdings from a CSV", so tests should pass `exact: true`. No link is renamed in this plan. If implementation renames or removes another one, it goes in the table and in the PR.
- **Phone width.** The header wraps: brand and Log out on the first row, the three links below. Content uses `px-4 sm:px-6` inside `max-w-5xl`. Wide tables, like the dashboard's six-column table, scroll inside their own `overflow-x-auto` wrapper, so the page itself never scrolls sideways. Long unbroken strings (file names, invite links, emails) keep or gain `break-all` or `min-w-0`.
- **No new dependencies.** `cn()` is a small falsy-filtering class joiner, with no `clsx` or `tailwind-merge`. Component tests use `renderToStaticMarkup` from `react-dom/server`, which is already installed. I checked that Vitest renders TSX with the current config, with no `@testing-library` or jsdom needed.
- **Messages keep their live regions.** `StatusMessage` always renders the `<p aria-live="polite" className="min-h-5">` that the forms render now, so screen-reader announcements and layout stay the same. Only the tone styling changes: error, success or neutral.
- **Dev server for this worktree runs on port 3001** (the user's choice): `npm run dev -- -p 3001`. The main checkout keeps 3000.

## Out of scope
- A dark-mode toggle and any saved theme setting.
- Pathname-based highlighting (`usePathname`); the layouts say which section is active.
- The report page and its form (#38); they'll import these components.
- New pages, new copy beyond the link changes in the table above, and any change to server actions, data reads or validation.
- Playwright e2e tests; Playwright isn't in `package.json`, and Nakul's E2E test is separate work. The screenshots are taken by hand with the Playwright MCP.

## Files
New:
- `components/ui/cn.ts` (+ `cn.test.ts`): `cn(...parts)` joins the truthy class strings.
- `components/ui/button.tsx`: `Button`, with `variant: "primary" | "secondary"` and `size: "sm" | "md"`, forwarding `<button>` props. Also `buttonClasses({ variant, size })`, so a `next/link` `Link` can look like a button. Disabled style is `disabled:opacity-60 disabled:cursor-not-allowed`. Works in server and client components (no hooks, no `"use client"`).
- `components/ui/field.tsx` (+ `field.test.tsx`): `Field` renders a `<label>` tied to its `<input>` through `useId()` (`htmlFor` and `id`). It takes an optional `hint` linked through `aria-describedby` and passes the other input props through. It also exports `inputClasses` for inputs that aren't a `Field`: the read-only invite link and the file input, which keep their `aria-label`. Plus `Checkbox`, a label-wrapped checkbox for the import "Skip failed rows" option.
- `components/ui/card.tsx`: `Card` is a `<section>` with `bg-surface border-border rounded-lg p-4 sm:p-6`. It takes an optional `title`, rendered as `<h2>`.
- `components/ui/table.tsx`: `Table` (an `overflow-x-auto` wrapper plus `<table>`), `Th` and `Td`, with consistent padding, row borders and `text-left`. `numeric` aligns a cell right with `tabular-nums`.
- `components/ui/status-message.tsx` (+ `status-message.test.tsx`): `StatusMessage({ tone, children })`, a live region that is always present. Also `Notice({ tone })`, a bordered box for warnings that aren't live, such as the concentration warnings.
- `components/ui/nav-links.tsx` (+ `nav-links.test.tsx`): the `NavSection` type, `NAV_ITEMS` (Dashboard → `/dashboard`, Import → `/import`, Clubs → `/clubs`) and `NavLinks({ active?: NavSection })`. This is a server component with no hooks and no action import, so the test can render it without pulling in Supabase.
- `components/ui/app-shell.tsx`: `AppShell({ active?, children })`, a server component holding the skip link, the header (a brand link to `/dashboard`, `<NavLinks active={active} />` and the Log out form) and `<main id="main">`.
- `app/dashboard/layout.tsx` (`active="dashboard"`), `app/import/layout.tsx` (`active="import"`), `app/clubs/layout.tsx` (`active="clubs"`), `app/join/layout.tsx` (`active="clubs"`): each is `export default function Layout({ children }: LayoutProps<"/…">) { return <AppShell active="…">{children}</AppShell>; }`.

Changed (markup and classes only, with the same actions, props and Suspense boundaries):
- `app/globals.css`: tokens, the `@theme inline` mapping, the dark overrides, the Geist body font and the base `:focus-visible` rule.
- `app/page.tsx`: the landing page becomes a centered `Card` with the existing copy. Its two links use `buttonClasses` (primary "Create an account", secondary "Log in"), with the same texts and targets.
- `app/(auth)/auth-form.tsx`, `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx`: a centered `Card`, and `Field`, `Button` and `StatusMessage` in place of the local class strings. Same link texts ("Log in", "Create an account").
- `app/dashboard/page.tsx`: drops the "Investment clubs" link and the Log out button. "Signed in as" and the "Import holdings from a CSV" link sit in a `Card`.
- `app/dashboard/portfolio.tsx`: `Card`, `Table`/`Th`/`Td` (`numeric` on money columns) and `Notice` for the warnings. Totals become a responsive `dl` grid.
- `app/import/page.tsx`, `app/import/import-form.tsx`: drops the "Back to dashboard" link. Uses `Card`, `Table`, `Button`, `Checkbox`, `StatusMessage` and `inputClasses` for the file input. The failed-rows list uses the `danger` token. "Download the template" and "Import another file" keep their texts.
- `app/clubs/page.tsx`, `app/clubs/club-forms.tsx`, `app/clubs/[id]/page.tsx`: drops the "Dashboard" link on `/clubs`. Each section becomes a `Card`. `FormMessage` delegates to `StatusMessage`, and `ActionButton` uses `Button size="sm" variant="secondary"`. "All clubs" and all button texts stay.
- `app/join/[token]/page.tsx`: a `Card` around the invitation text and the `JoinButton`.
- `CLAUDE.md`: an Architecture line, "`components/ui/`: shared presentational components (buttons, fields, cards, tables, messages, the signed-in app shell). No data access; server actions are passed in from `app/`."

## TDD cycles
Before any code change, take the **before** screenshots (see Verification). Then:

1. `test(red): cn joins truthy class names`: strings, `false`, `null`, `undefined` and `""`.
   `feat(green): cn class joiner`
2. `test(red): Field ties its label to its input`: the `<label for>` matches the `<input id>`. `name`, `type` and `required` pass through. With `hint`, `aria-describedby` points at the hint's id.
   `feat(green): Field component`
3. `test(red): StatusMessage is always a polite live region`: it renders `aria-live="polite"` when empty, error and success tones render the text, and the error tone uses the danger class.
   `feat(green): StatusMessage and Notice`
4. `test(red): NavLinks marks the active section as the current page`:
   - with `active="clubs"`, the Clubs link has `aria-current="page"` and Dashboard and Import don't;
   - with no `active`, none has `aria-current`;
   - the links point to `/dashboard`, `/import` and `/clubs`.
   `feat(green): NavLinks with an active section`

Then, with no new tests (these are markup only, covered by the existing action tests, `tsc`, the build and the screenshots):

5. `feat: Button, Card and Table components`
6. `feat: theme tokens, focus ring and Geist font in globals.css`
7. `feat: AppShell with top nav, POST log out and per-section layouts`
8. `refactor: landing, login and signup pages use the shared components`
9. `refactor: dashboard uses the shared components and drops its own nav`
10. `refactor: import page uses the shared components`
11. `refactor: clubs and join pages use the shared components`
12. `docs: add components/ui to CLAUDE.md architecture`

If the branch needs changes from main (for example after #38 merges first), merge `origin/main` into it (`git fetch origin`, then `git merge origin/main`); never rebase.

## Verification
- `npm run test`: all existing tests (`app/(auth)/actions.test.ts`, `app/import/actions.test.ts`, `app/clubs/actions.test.ts`, everything in `lib/`) plus the new ones pass.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- **No client JS for the nav:** `grep -n '"use client"' components/ui/nav-links.tsx components/ui/app-shell.tsx` finds nothing.
- **Log out is never a link:** `grep -rn 'logout\|log-out' app components` finds no `href`. Log out is the `logOut` form only.
- **Screenshots (Playwright MCP)** against the dev server on **http://localhost:3001** (`npm run dev -- -p 3001`). They're saved to `.claude/drafts/screenshots-49/` (gitignored) and attached to the PR by hand.
  - **before:** on this branch before the first code commit, which is the same code as `main`. **after:** at the end.
  - Signed-out pages first (`/`, `/login`, `/signup`), because a signed-in session redirects `/login` and `/signup` to `/dashboard`.
  - Then the user signs in themselves in the Playwright browser. Claude doesn't read `.env*` or handle credentials.
  - Then `/dashboard`, `/import` (empty and after a preview), `/clubs`, `/clubs/<id>`, `/join/<token>`. The `/join/<token>` link comes from "Create invite link" on a test club.
  - Sizes: desktop 1280×800 and phone 375×812, in light, plus dark (`browser_emulate_media` with `colorScheme: "dark"`) for the after set.
- **No horizontal scroll at 375px:** on every page, `browser_evaluate` checks `document.documentElement.scrollWidth <= window.innerWidth`.
- **Accessibility:**
  - Every `input` has an accessible name: check in `browser_snapshot`.
  - Tab through each page and confirm the focus ring shows on links, buttons and inputs, and that the skip link appears first.
  - The active nav item has `aria-current="page"` on each section, including `/clubs/<id>` and `/join/<token>`.
  - Check the token contrast ratios in both modes. Record the numbers in the PR.
- **Behavior unchanged:** by hand, log in, log out from the nav, import a CSV (preview, then confirm), create a club, create an invite link, and join through it.
- **PR description:** the "Link and button text changes" table, updated with anything implementation changed, plus the `exact: true` note.
