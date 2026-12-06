# Plan: show the chosen file's name in the import preview

## Problem
After Preview, React 19 resets the form, so the file input shows "No file chosen" while the preview stays on screen. The user can't tell which file the preview is for.

## Design
- `previewImport` returns the uploaded file's `name` as `fileName` in the preview state. The server already has it (`File.name`), so no client-side capture or extra state is needed, and the behaviour is unit-testable without a DOM.
- `ImportForm` shows "Preview of {fileName}" above the counts heading. React escapes the text; the name is display-only and is never used for any decision.
- `confirmImport` is unchanged: it trusts only the CSV text.
- Scope: the import page is CSV-only today. There is no screenshot upload yet, so nothing to change there. When screenshot import is added, its preview state should carry `fileName` the same way.

## TDD
1. `test(red)`: `previewImport` returns `fileName` equal to the uploaded file's name.
2. `feat(green)`: add `fileName` to the state type and the return value, and render it in `import-form.tsx`.

## Verification
`npm run test`, `npm run lint`, `npx tsc --noEmit`. Manual: choose a CSV, click Preview, and confirm the name shows with the preview.
