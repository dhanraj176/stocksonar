# Explore: import holdings from CSV or screenshot (#1)

Branch: `feat/import`. Exploration only: no code changed, `.env.local` not read.

Read: `gh issue view 1`, `CLAUDE.md`, `lib/domain/positions.ts`, `lib/domain/money.ts`, `lib/db/positions.ts`, the positions migration, `supabase/tests/positions-rls.sql`, `lib/data/edgar.ts`, `lib/data/market.ts`, `lib/agents/` (`gemini.ts`, `openai-compat-writer.ts`, `report-provider.ts`), `app/`, `proxy.ts`, `next.config.ts`, and the Next.js docs on server action body size.

## What exists today

- **Domain** (`lib/domain/positions.ts`): zod schemas for one position. `tickerSchema` trims, uppercases and matches `^[A-Z][A-Z0-9.-]{0,9}$`. `quantitySchema` is a decimal **string** (up to 12 whole digits and 6 decimals, more decimals are rejected, zero is rejected). `costBasisCentsSchema` is a non-negative safe integer, the TOTAL cost. `positionInputSchema` includes `source`, and `"csv"` and `"screenshot"` are already allowed values.
- **Money** (`lib/domain/money.ts`): `dollarsToCents(string)` converts a plain decimal string to cents without floats, rounding half-up on the third decimal. It throws on signs, exponents, thousands separators and blanks.
- **DB** (`lib/db/positions.ts`): `listMyPositions`, `upsertMyPosition` (one row, `onConflict: "user_id,ticker"`), `deleteMyPosition`. All call `requireUser()` and use the cookie-scoped Supabase client, so RLS applies. There is **no bulk write**.
- **Migration**: `positions` has `unique (user_id, ticker)`, RLS enabled, `anon` has nothing, and `authenticated` has select and delete plus column-limited insert and update. Policies check `auth.uid() = user_id` for select, insert, update and delete.
- **RLS test** (`supabase/tests/positions-rls.sql`): run by hand in the SQL Editor, rolls back at the end. It covers cross-user read, insert, update, delete and upsert, and anon access.
- **EDGAR** (`lib/data/edgar.ts`): `lookupCik(ticker)` returns a CIK or `null`. It loads `company_tickers.json` once and caches it for 24 hours. It converts `BRK.B` to `BRK-B` for the lookup, so share classes work.
- **Market** (`lib/data/market.ts`): `getQuote(ticker)` returns `null` for an unknown symbol. It is cached for 60 seconds and rate limited at 60 calls per minute on the free key.
- **Agents** (`lib/agents/`): the only LLM code is the report writer. `createOpenAiCompatWriter` calls Gemini's OpenAI-compatible `/chat/completions` with plain `fetch`. It sends `response_format: json_schema` built from zod, a 60 s timeout, and maps quota, 503 and timeout errors to `ReportWriterError`. `getGeminiConfig()` reads the key and model from env. The message content is text only. **No image input exists yet.**
- **App** (`app/`): auth routes with server actions, and a `/dashboard` page that only shows "Signed in as …". `proxy.ts` sends signed-out users to `/login`. There is **no upload UI, no import route and no positions list**.
- **Next config**: server action bodies are capped at 1 MB by default (`serverActions.bodySizeLimit` raises it). `next.config.ts` does not set it.
- **Dependencies**: no CSV library. No vision or image code.

## Acceptance criteria mapped

### 1. Valid CSV creates one position per row; fractional shares kept exactly

| Piece | Status |
| --- | --- |
| Per-row schema (ticker, quantity string, cents) | **Exists** (`positionInputSchema`) |
| Dollars to cents without floats | **Exists** (`dollarsToCents`) |
| CSV text to rows (headers, quoting, BOM, line endings) | **Missing** |
| Header mapping and a template | **Missing** |
| Bulk write (one position per row) | **Missing.** Only single-row `upsertMyPosition`. A loop is N round trips and is not atomic. |
| Upload form and server action | **Missing** |
| Tests proving `"0.123456"` survives to the database unchanged | **Missing** (the string path exists, but nothing exercises it end to end) |

Notes: quantity is already a string end to end, which meets "kept exactly". The CSV parser must never pass quantity through `Number`. Quantities with more than 6 decimals are rejected by our schema, which is stricter than the database (it would round). That is the right behaviour for an import and should show up as a row error.

### 2. Bad rows are reported with reasons; nothing imported until fixed or skipped

| Piece | Status |
| --- | --- |
| Per-row validation with zod issues | **Partly exists** (zod gives messages per field) |
| A "preview" result type: `{ valid rows, failed rows with row number, field, reason }` | **Missing** |
| All-or-nothing commit | **Missing.** Needs one transaction (an RPC function, or one multi-row `upsert` call, which PostgREST runs as one statement). |
| UI to show failures and let the user skip them or re-upload | **Missing** |
| Duplicate tickers inside one file | **Missing.** Two rows for `AAPL` would collide in a single upsert (Postgres error "cannot affect row a second time"). Must be detected as a row error. |

The flow needs two steps: **parse and validate (no writes)**, then **commit** only what the user approved. The commit step must re-validate on the server and must not trust what the browser sends back.

### 3. Screenshot read into ticker, shares, cost basis; confirmed before saving

| Piece | Status |
| --- | --- |
| Vision call | **Missing.** The OpenAI-compat writer is text only. Gemini's endpoint does accept `image_url` data URLs, but nothing here sends one. |
| zod schema for the model's output | **Missing** (the report pipeline shows the pattern: JSON schema in, zod check out) |
| Confirm screen with editable rows | **Missing** |
| Save only after confirmation | **Missing**, but it can reuse the commit step from criterion 2 with `source: "screenshot"` |
| Cost basis from a screenshot | Often absent or shown per share or as a gain figure. The model may guess. Needs a rule (see questions). |

The model output is untrusted: it can hallucinate a ticker or invent a number. Every row goes through the same schema and ticker check as CSV rows, and the user confirms.

### 4. Unknown tickers flagged and not saved

| Piece | Status |
| --- | --- |
| Format check | **Exists** (`tickerSchema`), but a well-formed ticker can still be fake |
| Existence check | **Exists as clients** (`lookupCik`, `getQuote`), not wired to imports |
| Flagging in the preview and exclusion from commit | **Missing** |
| Behaviour when the lookup service is down | **Missing.** Decide: block the import, or flag as "could not verify". |

EDGAR's list holds only SEC registrants, so ETFs, mutual funds and some ADRs are missing (see questions). Finnhub's `getQuote` returns `null` for unknown symbols but costs one rate-limited call per row.

### 5. Imported positions visible only to the owner (RLS)

| Piece | Status |
| --- | --- |
| RLS policies and grants | **Exists** and is tested by hand in `positions-rls.sql` |
| Import writes go through the user's cookie client | **Will hold** if the import uses `createServerSupabase()` and `requireUser()` like `lib/db/positions.ts` |
| Risk | Using the admin client (`lib/db/admin.ts`) for a bulk insert would bypass RLS. Avoid it for imports. |
| A bulk path under test | **Missing.** If we add an RPC function, it must be `security invoker`, and `positions-rls.sql` needs a section for it. |

## Proposed shape (for discussion, not a decision)

- `lib/domain/holdings-import.ts` (pure, TDD): parse CSV text, map headers, validate rows, return `{ rows, errors }` with 1-based row numbers. No I/O.
- `lib/data/` or `lib/db/`: ticker check behind a small interface, so tests mock it.
- `lib/db/positions.ts`: add a bulk upsert (one statement, one transaction).
- `app/(app)/import/`: upload form, preview table, confirm button, as server actions with `useActionState`.
- `lib/agents/holdings-vision.ts`: screenshot to rows, with zod validation (second PR).
- A `docs/plans/import.md` is needed before implementation (CLAUDE.md rule).

## Risks found

- **Cost basis units.** Our column is the TOTAL in cents. Most brokerage exports show per-share cost or total cost under different names. A silent mix-up would give wrong gain or loss for every row.
- **Currency and number formats.** `$1,234.56`, `1.234,56` and parentheses for negatives all fail `dollarsToCents`. Failing is safe, but the error must say why.
- **CSV injection** is only a risk if we ever export user data back to CSV. Not in scope now, but do not store cell values that start with `=`, `+`, `-` or `@` as free text.
- **Untrusted file content**: headers, ticker cells and screenshot text could contain prompt-injection text. The screenshot model must have no tools and its output is parsed as data only.
- **Server action body cap** of 1 MB blocks most screenshots. A phone screenshot is often 1 to 4 MB.
- **Rate limits**: checking 50 tickers with Finnhub is 50 calls against 60 per minute.
- **Large upserts**: a 5,000-row file is a big single statement. A row cap is needed.

## Open questions

1. **Cost basis: total or per share?** Our column is the TOTAL in cents. Options: (a) the template says total cost and the header is `cost_basis_total`; (b) accept per-share (`cost_basis_per_share`) and multiply, which needs exact decimal math on strings (quantity up to 6 decimals times price) with no floats; (c) accept both through two header names and reject files that have both. What do brokerages export, and what do we want in our own template? Recommendation: total only for our template, and a clear error if the header says "per share".
2. **Template only, or common brokerage headers?** Our own simple template (`ticker,shares,cost_basis`) is easy to test and document. Fidelity, Schwab, Robinhood and Vanguard exports each use different headers, extra summary rows, and footers. Supporting them is a larger, brittle surface we cannot fully test without real files. Recommendation: own template plus a small header alias list (`symbol`, `quantity`, `total cost`) in the first PR, and no per-broker adapters.
3. **Hand-written parser or a library?** A hand-written split on commas is wrong for quoted fields, embedded commas and newlines, BOM and CRLF. A correct parser is about 60 lines, but it is a place where bugs hide. A library (for example `papaparse` or `csv-parse`) handles these. CLAUDE.md says to explain any new dependency. Recommendation: a small, well-known parser library, because parsing edge cases are not our product, and we keep all validation in our zod layer. Needs your OK before `npm install`.
4. **File size and row limits, and safe rejection.** Proposal: CSV max 256 KB and 500 rows; screenshot max 4 MB (jpeg, png, webp). Check size from `File.size` before reading, check the real content type from the bytes (magic numbers) and not from the filename, read as UTF-8 text with a hard cap, never `eval` or store the raw file, and return one generic error per rejection. Raise `serverActions.bodySizeLimit` only as far as needed (a Next config change). Are those numbers right for a real brokerage account?
5. **How to check tickers?** EDGAR `company_tickers.json`: free, already cached 24 hours, no terms question, one download for all rows. Weakness: it covers SEC registrants only, so many ETFs and funds are missing and would be wrongly flagged as unknown. Finnhub `getQuote`: covers ETFs, but one call per row against a 60 per minute limit, and our Finnhub agreement limits use to our own two accounts for now. Option: EDGAR first, then Finnhub only for the misses. What should happen when the check service is down: block, or save as unverified?
6. **Re-import: replace or ask first?** The database already upserts by `(user_id, ticker)`, so a re-import overwrites quantity, cost basis and source for matching tickers. Options: (a) overwrite silently, (b) show "will replace" rows in the preview and require confirmation (recommended), (c) merge by adding quantities. Also: should tickers missing from the new file be left alone (recommended) or deleted?
7. **Screenshot: which vision model, how is the output validated, and what about privacy?**
   - Model: Gemini through the existing OpenAI-compatible endpoint is the least new code (image as a data URL in the message). Claude (Anthropic API) also reads images and is already an optional provider. Which one, and does `REPORT_PROVIDER` get a sibling setting?
   - Validation: a zod schema with `ticker`, `quantity` as a string, and `costBasis` optional. Use structured output (JSON schema) plus `safeParse`, then the same row rules as CSV. Reject output with more rows than the cap. Never trust the model to say a ticker is real.
   - Privacy: a brokerage screenshot shows holdings, balances and sometimes an account number or name. We pay for Gemini from developer credits, but we have not confirmed that data sent through that API is excluded from training. Free tiers of Google's API may use prompts to improve products, and paid tiers generally do not, but that must be checked in the current terms before we send anything. Mitigations to decide: warn the user and ask for consent before upload, tell them to crop out account numbers and names, do not store the image (process in memory only), do not log image content or model output, and never send real screenshots from other people while testing.
8. **Two PRs: CSV first, screenshot second?** Recommendation: yes. The CSV PR delivers criteria 1, 2, 4 and 5, including the preview and commit flow. The screenshot PR reuses that flow and adds only criterion 3 and the vision call, which is where the privacy and model decisions are. Issue #1 would stay open until the second PR. Do you want the issue split into two?
9. **How will we test RLS for imports?** Reuse `positions-rls.sql`: add a section for whatever bulk path we add (a multi-row upsert as user A including a row that names user B, which must fail, and a check that B's data is unchanged). If the commit stays a PostgREST upsert there is nothing new at the database level, and the existing section 3 already covers it. If we add an RPC function, it needs its own checks (security invoker, execute granted only to `authenticated`). Also want a unit test that the import path calls the cookie client and never the admin client.
10. **Where does the import page live and how do users see results?** `/dashboard` does not list positions yet. Do we add a minimal positions table to the dashboard in this issue, so a user can see what was imported, or leave that to the dashboard issue (#2)?
11. **Duplicate tickers inside one file.** Reject the file, flag the later rows as errors (recommended), or sum quantities?
12. **Share-class tickers.** The brokerage may write `BRK.B` or `BRK-B`. Our schema allows both, EDGAR uses the dash, Finnhub uses the dot. Do we normalise to one form on import so `BRK.B` and `BRK-B` do not become two positions?
