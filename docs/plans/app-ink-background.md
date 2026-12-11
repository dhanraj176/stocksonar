# Plan: blurred ink background and dashboard summary row (#62)

Branch `feat/app-ink-background`, stacked on `feat/landing-hero` (#58 / PR #59, which adds `HeroVideo`).
Rules for this branch: no new npm dependencies, no new database queries, no change to auth logic or server actions.

## Assets
- `public/hero/ink-blur.mp4`: 640x360, about 61 KB, pre-blurred, seamless 8 s loop.
- `public/hero/ink-blur-still.webp`: about 3 KB, pre-blurred. Used as both the poster and the still.

## Step 1: background layer
1. **Playback helper (TDD).** `components/ui/video-playback.ts` exports `startVideoPlayback(video, doc, playbackRate)`. It sets `muted`, `defaultPlaybackRate` and `playbackRate`, plays only while the document is visible, pauses on `visibilitychange` to hidden, resumes when visible again, and returns a cleanup that removes the listener. Tests use small fakes for the video and the document, because Vitest runs in Node with no DOM and adding jsdom would be a new dependency.
2. **HeroVideo** gets an optional `playbackRate` (default 1). Its effect calls `startVideoPlayback` after mount. The server HTML stays the same (no `<video>`).
3. **AppShell** renders a fixed layer first: `fixed inset-0 -z-10 pointer-events-none bg-paper`, `aria-hidden`. Inside it:
   - `HeroVideo`: src `/hero/ink-blur.mp4`; poster and still `/hero/ink-blur-still.webp`; `objectPosition` "60% 55%"; `minWidth` 768; `playbackRate` 0.5; `eager`.
   - The frame is `absolute -inset-[6%]` (112% of the viewport), so the blurred edges never show. HeroVideo's layers are already `object-cover`.
   - An overlay `bg-veil` on top. `--veil` is a token in `globals.css`: canvas mixed with transparent.
4. **Frosted surfaces** are utilities in `globals.css`:
   - `frost-bar` on the header: surface at 82%, `backdrop-filter: blur(14px)`, line border at 80%.
   - `frost-card`, applied by every Card, takes effect only inside `[data-frost]` (AppShell's `<main>`): surface at 86%, blur 10px, line border at 90%. Login, signup and the landing page also use Card, but they are outside AppShell and stay solid.
   - `@supports not (backdrop-filter: blur(1px))`: both fall back to solid surface.
   - Table rows keep their solid `bg-surface`.
5. The pop-in stays on page content: templates wrap only `children`, and the layer lives in AppShell, outside any template.

### Contrast (measured before building)
The darkest pixel across 6 frames of the loop (0, 1.33, 2.67, 4, 5.33 and 6.67 s) and the still is rgb(118,122,96). At the specced 20% veil, muted text on the background measures 2.46:1 and ink links measure 1.91:1. Both fail. Following the rule "raise the overlay, don't change text colors":
- muted (text-sm loading lines) needs at least 66%.
- ink text-sm links over the background (the club page's "Clubs" back link) need 86%.

So the veil starts at **86%**. It is re-measured from screenshots in Step 3 and reported.

## Step 2: summary row (TDD)
- `lib/domain/summarize-positions.ts`: `summarizePositions(positions: { ticker; costBasisCents }[])` returns `{ count, tickersLabel, totalCostCents, largest }`.
  - Sorted by cost, highest first; ties go to the alphabetically first ticker.
  - `tickersLabel`: the first 3 tickers, then " +N more".
  - `largest` is `{ ticker, shareOfCostBps }` or null. Integer math, using BigInt for the share so large values stay exact. An all-zero portfolio gives 0 bps. A total above `Number.MAX_SAFE_INTEGER` throws RangeError, like the other money helpers.
- `formatWholePercent(bps)` in `lib/domain/format.ts` (TDD): rounds half up to a whole percent ("60%").
- `app/dashboard/summary-row.tsx`: a `<dl>` of three frosted cards (Holdings, Total cost, Largest position), each with a 28x3px ink tab. Values are 28px, weight 500, tabular-nums. On phones it's a 2-column grid and the third card spans both columns; from `sm` up, 3 columns.
- `Portfolio` renders it above the positions card in both branches (market data on and off), from the rows or positions already loaded. The empty state returns early, so the row is hidden there.

## Step 3: verify
- `npm test`, `npm run lint`, `npx tsc --noEmit` and `npm run build`; then the dev server on port 3001.
- Playwright: screenshots of dashboard, import and clubs at 1440x900 and 390x844, in light and dark color schemes. Network checks (no mp4 at 390 or under reduced motion; at 1440 the rate is 0.5). A hidden-tab pause check, contrast from screenshots, no horizontal scroll, and the header stays still.
- Write `.claude/drafts/pr-62.md`.
