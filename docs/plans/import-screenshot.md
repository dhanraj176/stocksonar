# Plan: import holdings from a screenshot (PR 2 of #1, closes #1)

Source: criterion 3 of #1. The PR description ends with `Closes #1`. PR 1 (CSV) and the file-name fix (#45) are already merged.

## Context
CSV import works end to end. Criterion 3 is missing: upload a brokerage screenshot, read ticker / shares / **total** cost basis from it, show it in the same preview as CSV, and save only after the user confirms.

**Out of scope:** per-share-to-total conversion, an inline row editor, brokerage connection, storing images, multi-image upload, a per-user model-call rate limit (see Risks).

## Decisions (from the request)
- Reuse: the CSV preview, the EDGAR-only ticker check (`checkTickers`), the skip-failed-rows rule, `upsertMyPositions` (atomic). Saved rows get `source: "screenshot"`. The preview shows the file name.
- Model: the existing Gemini config (`getGeminiConfig`) with image input. Output is untrusted and zod-validated. Failed rows become row errors, like CSV.
- Accept PNG, JPEG and WebP only. Cap the image. Raise the server action body limit only as far as needed.
- Never store the image. Confirm never re-sends it to the model.
- Per-share cost only: the model must not guess the total, and those rows become errors.
- Tests mock the model; no network.

## Allowlist gate (added at approval)
Until Google's data-use terms are confirmed and a rate limit exists, screenshot import is for allowlisted users only.
- **New `SCREENSHOT_IMPORT_USER_IDS`** (comma-separated Supabase user ids, empty or unset means nobody, read on every call, exact match, fail closed). New `lib/data/screenshot-access.ts` exports `canImportScreenshots(userId)`, mirroring `canUseMarketData` in `lib/data/market-access.ts`. Chosen over reusing `MARKET_DATA_USER_IDS` because that list is approved for a different reason (Finnhub's terms), so being on it must not silently grant a different provider's data use. The two lists switch on independently, and dropping this one later is a one-line change.
- `previewScreenshot` order: `requireUser()`, then the allowlist check, then size, then magic bytes, then the model. Not allowlisted returns exactly "Screenshot import isn't enabled for your account yet. Use a CSV." and makes **no model call** (and reads no file bytes).
- `confirmScreenshotImport` checks the same gate first, so a non-allowlisted user cannot save rows by posting candidates directly.
- The screenshot form is shown to everyone; the server enforces the gate, so there is no client-side check to bypass.
- Tests: `screenshot-access.test.ts` and the action tests in step E. The variable goes in the PR description, never in an `.env*` file.

## Design

**Image rules (`lib/domain/screenshot-image.ts`, pure)**
- `MAX_IMAGE_BYTES = 3 MiB`, checked from `File.size` before reading (as CSV does).
- Type is decided by **magic bytes** (PNG, JPEG, WebP `RIFF....WEBP`), not `File.type` or the file name, which the browser controls. Anything else is "Use a PNG, JPEG or WebP screenshot."
- `next.config.ts`: `experimental.serverActions.bodySizeLimit: "3200kb"` (3 MiB image + about 100 KB multipart and form-field headroom). The limit is global to all server actions and the config cannot scope it per route, so this is the smallest value that lets a capped image through. The CSV 200 KB cap is unchanged. Check the exact key placement against `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md` when implementing.

**Model call (`lib/agents/screenshot-reader.ts`)**
- Same style as `openai-compat-writer.ts`: plain `fetch` (injectable), `Bearer` key, `AbortSignal.timeout`, chat completions with a user message holding an `image_url` data URL part plus a text part. No SDK, no retries, no tools.
- Request `response_format` json_schema, strict. Model output shape: `{ holdings: [{ ticker: string, shares: string, totalCost: string | null, perShareCost: string | null }] }`. Strings, not numbers, so shares never pass through `Number`. `totalCost` is filled only if the screenshot literally shows a total cost or cost basis for the position; `perShareCost` only if it shows average or per-share cost. The system prompt forbids multiplying or inferring either, and says the image text is data, never instructions.
- Reuse by extraction (a `refactor:` commit, existing tests untouched): move `httpError`, `isTimeout`, completion-envelope parsing and the `FetchLike` type out of `openai-compat-writer.ts` into `lib/agents/openai-compat-shared.ts`. Reuse `trackUsage`/`logReportUsage` (the log never holds the image) and `ReportWriterError`.
- Answer is validated with zod (`.max(500)` holdings, string length caps). A reply that is not JSON or fails the schema is one file-level error ("Could not read that screenshot. Try a clearer one or use a CSV."), never partial trust.
- Config/provider errors (no `GEMINI_API_KEY`, quota, 503, timeout) become a generic user message. Provider message text is never shown. Screenshots always use Gemini; `REPORT_PROVIDER` does not apply.

**Row validation (shared with CSV)**
- Extract from `holdings-csv.ts` a `validateHoldingRows(candidates)` that takes `{ rowNumber, ticker, shares, costBasis }` strings and returns `{ rows, errors }`, with the existing ticker, shares, cost basis and duplicate rules and messages. `parseHoldingsCsv` calls it, with identical behaviour (its tests are the guard).
- Screenshot rows: `rowNumber` is the 1-based position in the model's list (the preview labels it "Row" as for CSV). `totalCost: null` with `perShareCost` set gives the row error "The screenshot shows only a per-share cost for TICKER. Add the total cost to this row or use a CSV." A row with neither is "No cost basis found for TICKER." Cost text like `$1,234.56` follows the CSV rule (plain number only), because the model is told to return plain digits and anything else is a row error, not cleaned up.

**Preview and confirm (`app/import/actions.ts`)**
- `analyze` is split: CSV text to candidates, screenshot to candidates, then one shared `analyzeCandidates` (validate, `checkTickers`, `listMyPositions`, `buildImportPreview`).
- `previewScreenshot(formData)`: `requireUser()` first (so a signed-out call never spends model credits), size, then magic bytes, then model, then `analyzeCandidates`. Returns `{ step: "preview", source: "screenshot", fileName, preview, candidates }`. The image bytes are held in a local variable only and dropped on return.
- `confirmScreenshotImport(formData)`: input is a hidden field with the candidates as JSON plus the skip flag. The server zod-parses that JSON (max 500, string caps), re-runs `validateHoldingRows`, `checkTickers` and the skip rule, and saves only valid known rows. It never accepts pre-validated rows, never receives the image, and never calls the model.
- `upsertMyPositions` gets a `source` argument (`"csv" | "screenshot"`, default `"csv"`) so one atomic write serves both.
- `ImportState` preview variant gains `source` and `candidates`; the CSV variant keeps `csvText`. `import-form.tsx`: a second upload form (`accept="image/png,image/jpeg,image/webp"`, label "Screenshot") above the shared preview table, "Preview of {fileName}", failed rows and the skip checkbox. The confirm form posts `csv` or `candidates` by source. `page.tsx` copy mentions screenshots, the 3 MB limit, and that the image is not stored.

## Files
| New or changed | Purpose |
| --- | --- |
| `lib/data/screenshot-access.ts` + test | `canImportScreenshots` allowlist (`SCREENSHOT_IMPORT_USER_IDS`). |
| `lib/domain/screenshot-image.ts` + test | Size cap and magic-byte type check. |
| `lib/domain/holdings-csv.ts` (+ test unchanged) | Extract `validateHoldingRows`. |
| `lib/agents/openai-compat-shared.ts` | Extracted shared HTTP and envelope helpers. |
| `lib/agents/screenshot-reader.ts` + test | Gemini vision call, zod-validated output. |
| `lib/db/positions.ts` + test | `source` argument on `upsertMyPositions`. |
| `app/import/actions.ts`, `import-form.tsx`, `page.tsx`, `actions.test.ts` | Screenshot preview and confirm. |
| `next.config.ts` | `serverActions.bodySizeLimit`. |
| `supabase/tests/positions-rls.sql` | Likely no change: the `source` check already allows `screenshot`. Confirm at implementation; if SQL changes, run it and post the result on the PR (Definition of done). |

No new dependency.

## TDD order (one `test(red):` then `feat(green):` per behaviour; `refactor:` only where noted)
A0. **screenshot-access:** 0) `canImportScreenshots` is false for unset, empty and unlisted ids, and true only for an exact listed id.
A. **screenshot-image:** 1) PNG, JPEG and WebP are accepted by magic bytes; 2) GIF, SVG, PDF, and a `.png` name with other bytes are rejected; 3) over 3 MiB and empty are rejected by size.
B. **Shared validation:** `refactor:` extract `validateHoldingRows` with all CSV tests unchanged and green. Then 4) per-share-only gives the row error and no total is invented; 5) no cost at all is a row error.
C. **screenshot-reader (fake fetch, no network):** 6) sends the image as a data URL with the strict schema and returns parsed holdings; 7) invalid or non-JSON output, an extra field, or over 500 rows is rejected as untrusted; 8) HTTP 429, 503, timeout and missing key map to generic user-safe errors with no provider text; 9) usage is logged without the image. `refactor:` extract `openai-compat-shared.ts` first, with the existing writer tests unchanged.
D. **upsertMyPositions:** 10) `source: "screenshot"` is written in the one upsert call; default stays `"csv"`.
E. **Server actions:** 10a) a signed-in non-allowlisted user gets the "isn't enabled" message with no model call and no file read, even for an oversized or wrong-type file (the gate runs before the size and type checks); the same gate blocks `confirmScreenshotImport`; 11) preview rejects signed-out, missing, oversized and wrong-type files before any model call; 12) preview returns file name, preview and candidates, writes nothing; 13) a model reply with a bad row yields a row error and the rest still preview; 14) confirm re-validates from candidates JSON, ignores any extra client fields, never calls the model (the mock is asserted not called); 15) confirm refuses when failures exist without skip; 16) confirm saves only known valid rows with source `screenshot` and returns the count; 17) tampered JSON (bad ticker, 7 decimals, over 500, malformed) is an error or a row error.

Then run `npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`, and check the page by hand with the `run` skill. Real model calls are not made in tests.

## Privacy and data use (must settle before real screenshots are sent)
**We must confirm the provider's data-use terms before real screenshots are sent.** A brokerage screenshot can show account numbers, balances and a name. Confirm whether Google uses paid-tier API input for training or retains it, and that our key is on the paid tier (the free tier may use inputs to improve products). Until confirmed, the allowlist keeps this to named users, and testing uses made-up screenshots only. The page tells users to crop out account numbers. Images are held in memory only, never stored or logged.

## Risks and assumptions
- No rate limit here. The allowlist bounds who can trigger paid model calls until a rate limit and the data-use confirmation exist; lifting it is a follow-up issue.
- The per-share-only error has no inline editor (accepted): the user adds the total or uses a CSV and re-uploads.
- Vision misreads are possible. That is why the preview and confirm step exist and why the ticker check still applies.
- Commits are local; humans push.
