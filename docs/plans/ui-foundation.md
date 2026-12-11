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
- *Superseded by the Ink & Paper theme below (light mode only).* **Dark mode follows the system** (the user's choice): `prefers-color-scheme`, as `globals.css` already does. There is no toggle and no stored setting, so there's no flash-before-hydration problem. Tailwind v4's `dark:` variant uses the same media query by default.
- *Superseded by the Ink & Paper tokens below.* **Theme tokens in `globals.css`.** Define CSS variables for `background`, `foreground`, `muted` (secondary text), `surface` (cards), `border`, `accent` (primary buttons, focus ring, active nav item), `danger`, `success` and `warning`. Each gets a dark-mode override and an `@theme inline` mapping, so components use `bg-surface`, `text-muted`, `border-border` and so on, with no `dark:` repeated in every component. Every text/background pair is checked for WCAG AA: 4.5:1 for body text, 3:1 for large text, UI borders and the focus ring. The body font becomes `var(--font-sans)` (Geist) in place of Arial.
- *Superseded: the ring is ink, see Ink & Paper below.* **Focus states.** Buttons, inputs and nav links get `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`. `globals.css` adds a base `:focus-visible` rule so plain text links get the same ring.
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
- *Padding and width superseded by Ink & Paper below (24px / 64px, 1120px).* **Phone width.** The header wraps: brand and Log out on the first row, the three links below. Content uses `px-4 sm:px-6` inside `max-w-5xl`. Wide tables, like the dashboard's six-column table, scroll inside their own `overflow-x-auto` wrapper, so the page itself never scrolls sideways. Long unbroken strings (file names, invite links, emails) keep or gain `break-all` or `min-w-0`.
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

## Ink & Paper theme (revision, 2026-12-09)
The user replaced the first styling pass with the "Ink & Paper" theme, taken from the new landing video (sage watercolor ink on cream paper). This revision supersedes the color, dark-mode, focus-ring and spacing decisions above. Everything else in this plan still holds: layouts, AppShell, the nav's `active` prop, POST log out and the link-text table.

Scope:
- Restyle `components/ui/`, swap token classes in every page, and update `app/layout.tsx` (font) and `app/globals.css` (tokens).
- No new landing page and no login layout change; that's a separate issue. Landing, login and signup only pick up the new tokens and restyled components.
- No copy, logic, route or server-action changes. There are no report pages on this branch yet (#38 isn't merged).

Decisions:
- **Tokens, light mode only:**
  - `paper #DDD1BA`: hero and section bands; unused until the new landing page.
  - `canvas #F3EDE2`: page background.
  - `surface #FBF8F2`: cards, inputs, table bodies, the top bar.
  - `ink #56664B` and `ink-hover #46553D`: primary buttons, links, the active nav item, the focus ring.
  - `wash #8C9376`: decorative only, never text.
  - `text #2B2F27`, `muted #4A5444`.
  - `line #D6CCB8`: decorative dividers. `field #857D6B`: input borders.
  - `danger #9A3B2E`, `success #3F6B4A`.
  - Defined in `:root` and mapped with `@theme inline`, so classes look like `bg-canvas`, `text-ink`, `border-field`. Body text is `text-text`.
  - The dark-mode block goes, and `color-scheme: light`.
  - The card shadow is a theme token, `--shadow-card: 0 1px 2px rgb(43 47 39 / 0.06)`, so no raw color sits in a class.
- **Contrast (all measured):**
  - white on ink 6.18; text on surface 12.88; muted 5.26 on paper, 6.82 on canvas, 7.50 on surface;
  - ink 5.30 on canvas, 5.83 on surface; field on surface 3.85; danger on surface 6.52; success on surface 5.80; white on danger 6.91.
  - Ink text on paper (4.09) is allowed only at 24px or larger, so the top bar is surface, not paper.
  - Ink text on `line` (3.88) is never used.
- **Rules:** no orange or terracotta, no serif headings, no gradients, no dark mode.
- **Type:**
  - Inter through `next/font/google`, variable, with `axes: ["opsz"]` (next/font lists opsz 14–32 for Inter). It replaces Geist and Geist Mono; `<code>` uses the system monospace stack.
  - Base styles: body 16px with line-height 1.6. h1–h3 at weight 500 with letter-spacing -0.02em (h1 -0.035em), in sentence case. The `font-semibold` heading classes go, so the base rule applies.
  - `tabular-nums` on every price, share count, percentage and date, including `<time>`.
  - `text-sm` stays only on secondary text (labels, hints, table cells, status lines, footnotes).
- **Shape:**
  - Buttons are `rounded-full` pills at least 44px tall (`min-h-11`), in four variants: primary (ink), secondary (surface with field border), ghost (ink text, canvas on hover) and danger (danger background, white text, `bg-danger/90` on hover).
  - Cards: `rounded-2xl`, 1px line border, surface background, `shadow-card`.
  - Inputs: `rounded-lg`, surface background, field border, 2px ink focus ring with a 2px offset.
  - The checkbox stays native, with `accent-ink` and a 44px label row (the user's choice).
  - Page padding: 24px on mobile, 64px on desktop (`px-6 lg:px-16`). Max content width 1120px (`max-w-280`).
- **AppShell:**
  - Canvas page.
  - The top bar is surface with a line bottom border, and holds the wordmark (a small ink dot, then "StockSonar" in Inter 600) and NavLinks.
  - Inactive links are muted and 44px tall. The active link is ink with a 2px ink bottom border.
- **Notice:**
  - Surface box with a line border and a colored left accent: wash for `warning`, danger for `error`, ink for `info`.
  - It gets a `data-tone` attribute (`"warning" | "error" | "info"`), and its test asserts on `data-tone` instead of a class name, so restyles don't break it. The user approved changing that assertion, as a deliberate design change, and it's listed in the PR.
- **CLAUDE.md** gets: "Colors come only from the Ink & Paper tokens in app/globals.css; no raw hex values (outside app/globals.css) or gray/zinc/slate/neutral Tailwind classes in app/ or components/."

Commits:
- This plan revision: `docs: plan Ink & Paper theme (#49)`.
- Then one `feat(ui): apply Ink & Paper theme (#49)`, after test, lint, `tsc` and build pass. Not pushed.

Verification:
- `npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- Grep `app/` and `components/` for hex values and gray/zinc/slate/neutral classes; list any kept and why.
- Playwright MCP, dev server on port 3001: logged-out landing, login and signup at 1440×900 and 390×844, into `.claude/drafts/screenshots-49/after/`.
  - The old "after" shots move to `after-v1/`.
  - The join page is skipped, because signed out it only redirects to login.
- Then open `/login` in the Playwright browser and stop. The user signs in themselves, and the signed-in shots follow.
- PR draft `.claude/drafts/pr-49.md`:
  - "What" becomes "Changes", with "Ink & Paper theme (tokens, Inter, restyled components)".
  - New contrast table and checks.
  - The Notice test change.
  - An "AI disclosure" section that also says the palette was sampled from frames of an AI-generated (Google Veo) video.

## Pop-in page transition (revision, 2026-12-09)

Style A from the user's demo. One commit: `feat(ui): pop-in page transition (#49)`.

- **Tokens (`app/globals.css`):** a non-inline `@theme` block with `--animate-pop-in: pop-in 460ms cubic-bezier(0.2, 0.8, 0.2, 1) backwards` and `@keyframes pop-in` (0% opacity 0, `scale(0.94) translateY(10px)`; 60% opacity 1, `scale(1.012)`; 100% opacity 1, `transform: none`).
- **Fill mode `backwards`** (changed from `both`): it looks the same, because the 100% keyframe is the natural state, but no transform stays on the elements once the animation ends. That avoids leaving a stacking context or a containing block that would trap `position: fixed` and sticky elements (the report page, #38, may add some). Delayed children still hold the 0% state during their delay.
- **Stagger:** a `pop-in-stagger` utility (`@utility`) applies `animate-pop-in` to the children of the page's root element, with delays 0, 50, 100, 150ms and 200ms from the 5th child on. All of it sits inside `@media (prefers-reduced-motion: no-preference)`, so reduced motion gets no animation at all. No inline styles.
- **Wrapper:** `components/ui/page-transition.tsx` renders `<div className="contents pop-in-stagger">`. `display: contents` keeps the page root a direct flex item of `<main>` (or `<body>`), so layout doesn't change. Server component, no client JS.
- **Where:** templates remount when their own segment changes and wrap the page but not the segment's layout. So:
  - `template.tsx` in `dashboard`, `import`, `clubs` and `join`. They sit inside AppShell's `<main>`, so the header never animates, and `clubs/template.tsx` replays on `/clubs` → `/clubs/[id]`.
  - `app/(auth)/template.tsx` for login and signup.
  - The landing page wraps its own content in `PageTransition`. A root `app/template.tsx` would also wrap the AppShell layouts and animate the header, so there is none.
- **Overflow:** `overflow-x-clip` on AppShell's `<main>` and on the landing, login and signup `<main>`, so the 1.012 overshoot never adds a sideways scrollbar.
- **Test:** `components/ui/page-transition.test.tsx`, which checks that the wrapper renders its children inside the `contents pop-in-stagger` element.
- **Verify:**
  - test, lint, `tsc` and build, then restart the dev server on 3001.
  - Playwright at 1440 and 390: dashboard → import → clubs → club page. Sample the scroll width during the animation, check that every animated element ends at opacity 1 with transform none, and check that the header's box doesn't move.
