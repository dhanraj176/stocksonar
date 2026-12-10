# Landing page and login hero with ink video (#58)

Branch `feat/landing-hero`, stacked on `chore/ui-foundation` (PR #51). Later, main is merged in, never rebased. Auth logic, server actions and signed-in pages don't change.

## Today
- `/` is static and has no auth check. The proxy (`lib/domain/auth-redirect.ts`) treats `/` as public and never redirects it, so signed-in and signed-out visitors see the same page.
- "Signed-in users keep today's behavior" therefore means no redirect and no session read on `/`. The page stays static (`○`).
- `/login` and `/signup` are separate pages with no shared layout, only `app/(auth)/template.tsx` for the pop-in.

## Assets
`public/hero/` (committed with the first feature commit):

| File | Size | Use |
| --- | --- | --- |
| `landing-hero.mp4` | 1920×1080 | landing, 768px and up |
| `landing-hero-sm.mp4` | 1280×720 | landing, below 768px |
| `landing-hero-start.jpg` | 1600×900 | poster (frame 0, blank paper) |
| `landing-hero-still.jpg` | 1600×900 | finished chart; reduced motion and Save-Data |
| `ink-hero.mp4` | 1280×654 | login and signup panel |
| `ink-hero-start.jpg` | 1280×654 | panel poster |
| `ink-hero-still.jpg` | 1280×654 | panel still |

The videos have no audio track, and each loop is seamless.

## 1. `shouldPlayHeroVideo` and `HeroVideo`
- `components/ui/should-play-hero-video.ts`: a pure `shouldPlayHeroVideo({ viewportWidth, minWidth, reducedMotion, saveData })`. It returns true only when `viewportWidth >= minWidth`, `!reducedMotion` and `!saveData`.
  - TDD: tests first for all 8 combinations, plus the edges at `minWidth - 1` and `minWidth`.
- `components/ui/hero-video.tsx` (`"use client"`).
  - **Props:** `src`, `smallSrc?`, `poster`, `still`, `width`, `height`, `objectPosition`, `minWidth`, `eager` and `className`. `width` and `height` are the images' intrinsic size, to avoid layout shift.
  - **Server render:** two `<img>`, both with `alt=""`, `aria-hidden`, `object-cover`, the `objectPosition`, `width`/`height` and `decoding="async"`:
    - the poster, hidden under `motion-reduce`;
    - the still, shown only under `motion-reduce`.
  - **Loading:** with `eager`, the poster gets `loading="eager"` and `fetchpriority="high"`. Otherwise it's `lazy`.
  - **After hydration:** `useSyncExternalStore` reads `innerWidth`, `matchMedia('(prefers-reduced-motion: reduce)')` and `navigator.connection?.saveData` (missing means false). It subscribes to the media query's change event and to resize, and the server snapshot is "pending".
    - The server HTML and the hydration render therefore never contain `<video>`.
    - If reduced motion turns on, the snapshot changes and the video is removed.
  - **Play:** `<video muted loop playsInline autoPlay preload="auto" poster aria-hidden tabIndex={-1}>`, absolutely over the image, with one `<source type="video/mp4">`. The source is `smallSrc` below 768px when it exists, otherwise `src`.
    - An effect sets `el.muted = true` and calls `el.play().catch(() => {})`.
  - **No play** (Save-Data, too narrow, reduced motion): the still is shown instead of the poster.
- **Tests:** the server HTML has no `<video>`; the image attributes for eager and lazy.
- **Commit:** `feat(ui): HeroVideo with reduced-motion and data-saver fallbacks (#58)`.

## 2. Landing page
- **Tokens** in `app/globals.css`:
  - `--bloom: #e2d8c9`, mapped to `--color-bloom`;
  - a `hero-wash` utility: `linear-gradient(90deg, paper 95% at 0%, paper 88% at 32%, transparent at 60%)`, built with `color-mix`. This is the one gradient in the app.
- **Structure:**
  - `<header>`: transparent over the hero from `md`, paper below `md`. It holds the wordmark (ink dot + "StockSonar", Inter 600) and a nav with "How it works" (`#how-it-works`), "Log in" (`/login`) and a primary sm pill "Create an account" (`/signup`).
  - `<main>`:
    - The hero: `md:min-h-dvh` on paper. `HeroVideo` is full-bleed behind it from `md` (`50% 50%`, eager, `minWidth` 0, `smallSrc`), with the wash over it.
    - The copy: left, `max-w-160`, near the top. Eyebrow, then a two-line h1 at `clamp(44px, 5vw, 68px)` (line 2 in ink), the subhead, and the CTAs.
    - The credit "Video generated with Google Veo", bottom-left.
    - Below `md` the video is a full-width 16:9 band after the copy, followed by the credit.
    - "How it works" (`id="how-it-works"`, canvas): an h2 and 3 cards with h3s.
  - `<footer>` (canvas, line top border, muted text-sm): the three lines from the issue.
- **Pop-in:** `PageTransition` wraps only the copy block and the card list, so the header, the video and the wash never animate. The page root clips `overflow-x`.
- **Copy:** "How it works" only describes what exists here, in PR #55 or in #38. Club report sharing isn't built, so card 3 stays generic: create a club and invite members.
- **Tests:** `app/page.test.tsx` covers the headline, both CTA hrefs, the how-it-works anchor and id, and the footer disclaimer.
- **Commit:** `feat(ui): landing page with ink-chart hero (#58)`.

## 3. Login and signup panel
- There's no `(auth)` layout, so both pages get the same split from a shared `components/ui/auth-split.tsx`:
  - `min-h-dvh`, `md:grid-cols-2`, `lg:grid-cols-[5fr_7fr]`;
  - the left column is the existing card and form, unchanged and centered, under the wordmark;
  - the right column is the panel: `hidden md:block` on `bg-bloom`, `HeroVideo` (ink-hero, `80% 50%`, `minWidth` 768, lazy), and the credit at bottom-left.
- **Pop-in:** `(auth)/template.tsx` would animate the whole panel, so it's removed. Each page wraps its left column in `PageTransition` instead, as the landing page does, and pages remount on navigation anyway.
- Form fields, labels, errors, redirects and actions don't change.
- **Commit:** `feat(ui): ink-bloom panel on login and signup (#58)`.

## 4. Verify
- test, lint, `tsc` and build. Then start production on 3002 for Lighthouse, and restart dev on 3001.
- Playwright, in fresh signed-out contexts:
  - screenshots into `.claude/drafts/screenshots-58/`;
  - network per viewport, reduced motion and Save-Data (simulated with an init script);
  - `curl` checks for `<video`;
  - sideways scroll, and the header box during the pop-in;
  - whether the video plays, muted and looping.
- Lighthouse mobile on `/` with Playwright's Chromium, or a PerformanceObserver LCP if it can't run.
- Contrast measured from screenshot pixels behind each text block, over the wash and over the bloom panel.
- PR draft `.claude/drafts/pr-58.md`.
