# Plan: import holdings from a CSV (PR 1 of #1)

Status: **approved** (with one change, see "Approved change"). Source: `docs/explore/import.md`.

**Scope:** acceptance criteria 1, 2, 4 and 5 of #1. The PR description says "Part of #1". The screenshot (criterion 3) is PR 2, which closes the issue.
**Out of scope:** the screenshot and vision model, a positions list on the dashboard (#2), per-broker export adapters, any change to the 1 MB body limit.

## Approved change

ticker-check must call EDGAR with a form `lookupCik` accepts. `lookupCik` already normalises both `BRK.B` and `BRK-B` (`normalizeTicker` in `lib/data/edgar.ts`, covered in `edgar.test.ts`), so ticker-check passes our stored form (`BRK.B`) through unchanged and adds no conversion of its own. A test proves `BRK.B` is "known" via EDGAR with no Finnhub call. It uses the real `createEdgarClient` over the saved `company-tickers.json` fixture (which lists `BRK-B`), so it fails if that normalisation ever breaks. A hand-made EDGAR mock would not catch that.

## Behaviour

1. The user uploads a CSV on `/import`. **Preview** parses and validates it and writes nothing. It shows:
   - the valid rows, with "replaces existing" marked on tickers the user already holds;
   - every failed row with its row number and reason.
2. Row numbers match a spreadsheet: the header is row 1 and data starts at row 2. Blank lines are ignored but still count.
3. If any row failed, **Import** stays disabled until the user ticks "Skip N failed rows". Otherwise they fix the file and re-upload.
4. **Import** saves all confirmed rows in one atomic write and shows "Imported N positions."

## Template and parsing rules

- **Template:** `ticker,shares,cost_basis`, where cost basis is the **total** in dollars. A downloadable `public/holdings-template.csv` is added.
- **Header aliases:**
  - ticker: `ticker`, `symbol`
  - shares: `shares`, `quantity`, `qty`
  - cost basis: `cost_basis`, `cost basis`, `cost_basis_total`, `total cost`, `total_cost`
  - Headers are matched ignoring case, spaces and underscores. Extra columns are ignored.
- **File errors:** a missing or ambiguous required column, or no data rows.
- **Per-share headers:** `per share`, `avg cost` and `average cost` get the error "Cost basis must be the total for the position, not per share."
- **Shares:** kept as a string end to end and never passed through `Number`. Positive, at most 6 decimals.
- **Cost basis:** a plain decimal through `dollarsToCents`. A value like `$1,234.56` gets a clear row error ("use a plain number like 1234.56"). Blank is an error, zero is allowed.
- **Ticker:** trimmed, uppercased, and `-` becomes `.` so `BRK-B` and `BRK.B` are one position.
- **Duplicates:** a second row for the same ticker is a row error that points at the first row.
- **Limits:** a file over 200 KB is rejected from `File.size` before it is read. More than 500 data rows is rejected. The parse is bounded (papaparse `preview: 502`), so an oversized file is never fully parsed.
- **Errors:** cell text echoed in an error is capped in length, with control characters stripped.

## Ticker check (criterion 4)

- Each distinct ticker goes to EDGAR `lookupCik` first, and only the misses go to Finnhub `getQuote`.
- **Known** if either finds it, **unknown** if neither does, **unverified** if the lookups failed.
- Unknown and unverified tickers become row errors and are never saved. "Unverified" says "Could not verify, try again".
- Finnhub lookups are capped at 25 distinct misses per import (60 calls a minute limit). Misses beyond the cap are "unverified".

## Atomic write and RLS (criteria 1, 2 and 5)

- **`upsertMyPositions(rows)`** in `lib/db/positions.ts` is a single PostgREST `upsert` with `onConflict: "user_id,ticker"` and `source: "csv"`. One statement is one transaction, so it is all or nothing.
- It uses `requireUser()` and `createServerSupabase()`, never the admin client. It rejects zero rows or more than 500.
- **Re-import:** the preview marks tickers that will be replaced. Tickers in the user's account but not in the file are left alone.
- **Confirm does not trust the browser.**
  - Preview returns the CSV text in a hidden field (a re-selected file input would be cleared when React resets the form).
  - Confirm re-runs parse, validation and ticker check on the server from that text, plus the "skip" flag. It never accepts pre-validated rows.
  - If the result differs from the preview, the user sees the real count in "Imported N positions."
- **`positions-rls.sql`** gets new checks as user A:
  - a multi-row upsert that includes one of user B's tickers fails with 42501, none of A's other rows from that statement persist (atomicity), and B's row is unchanged;
  - a clean multi-row upsert of A's own rows replaces them;
  - a batch with two rows for the same ticker fails (21000), which is why duplicates are a row error.
  - The file is still run by hand in the SQL Editor.

## Files

| New or changed | Purpose |
| --- | --- |
| `lib/domain/holdings-csv.ts` and test | Pure parse, header mapping and row validation. Returns `{ rows, errors }` or a file error. |
| `lib/domain/import-preview.ts` and test | Combines valid rows, ticker statuses and existing tickers into the preview. |
| `lib/data/ticker-check.ts` and test | EDGAR then Finnhub, clients injected. |
| `lib/db/positions.ts` and test | Adds `upsertMyPositions`. |
| `app/import/page.tsx`, `import-form.tsx`, `actions.ts` and test | Upload, preview and confirm server actions. |
| `app/dashboard/page.tsx` | One link to `/import`, no list. |
| `public/holdings-template.csv` | The template. |
| `supabase/tests/positions-rls.sql` | New checks above. |
| `package.json` | Adds `papaparse` and dev-only `@types/papaparse`. |

At implementation: check that `lib/db/session.ts` and `proxy.ts` protect `/import`, and read the Cache Components docs in `node_modules/next/dist/docs/01-app/` before writing the page.

## Dependency

`papaparse` (runtime) and `@types/papaparse` (dev). The commit message explains why: hand-splitting on commas breaks on quoted fields, embedded commas and newlines, a BOM and CRLF. Parsing edge cases are not our product, and all validation stays in our own zod layer.

## Test order

Each item is one `test(red):` commit then one `feat(green):` commit, with `refactor:` only when needed. Nothing hits the network, and EDGAR, Finnhub and Supabase are mocked or fixture-backed.

**A. `holdings-csv` (strict TDD)**
1. A valid file gives one row per line, and `0.123456` and `10.5` stay exact strings.
2. Aliases, case and spacing, BOM, CRLF and extra columns are handled.
3. A missing or ambiguous required column is a file error.
4. A per-share header is a file error with the clear message.
5. A bad or blank ticker is a row error with its row number.
6. `BRK-B` becomes `BRK.B`.
7. Bad shares are row errors: zero, negative, 7 decimals, `1e3`, `1,000`, blank.
8. Bad cost basis is a row error: `$`, negative, blank, above the safe integer.
9. A duplicate ticker is a row error that points at the first row.
10. A wrong column count is a row error.
11. Blank lines are skipped and row numbers stay right.
12. More than 500 rows, no data rows, and over 200 KB are file errors.
13. Echoed cell text is capped.

**B. `ticker-check`**
14. An EDGAR hit means known and no Finnhub call.
15. **`BRK.B` is known via EDGAR with no Finnhub call** (real EDGAR client over the fixture).
16. An EDGAR miss plus a quote means known, and a null quote means unknown.
17. A Finnhub error means unverified.
18. An EDGAR error falls through to Finnhub.
19. Tickers are de-duplicated and the 25-lookup cap makes the rest unverified.

**C. `import-preview`**
20. Unknown and unverified tickers become row errors, valid rows are separated out, "replaces" is marked, and counts are correct.

**D. `upsertMyPositions`**
21. One upsert call with all rows, `source: "csv"`, the cookie client, and `requireUser`. Empty, over 500 and a DB error each throw a generic error.

**E. Server actions**
22. Preview rejects a missing or oversized file, makes no write, and returns the preview and CSV text.
23. Confirm re-validates from the text and ignores any client-supplied rows.
24. Confirm refuses when failures exist and "skip" isn't set.
25. Confirm saves only known, valid rows and returns "Imported N positions."
26. Confirm with zero valid rows is an error.

**F. RLS SQL**
Written alongside D and run by hand.

Then check the page with the `run` skill, and run `npm run test`, `npm run lint`, `npx tsc --noEmit` and `npm run build`. UI behaviour is checked by hand because Playwright isn't set up yet.

## Assumptions (explore doc recommendations)

- Extra CSV columns are ignored.
- `$` and thousands separators are rejected, not stripped.
- The 25-lookup Finnhub cap and the dash-to-dot ticker change are our choices.
- Tickers missing from a re-import are left alone.
- A preview and confirm can differ if the data changes in between, and confirm reports the real count.
- Commits are local only. Humans push.
