# Security review: theses migration (#4)

Range reviewed: `81bbdad..0bf2e07` (supabase/ only). Findings: 0 Critical, 1 High, 1 Medium, 2 Low, 3 Low (test file), 4 Info.

Produced by the `security-reviewer` sub-agent (`.claude/agents/`), read-only.

## Scope

- Commit range: `git diff 81bbdad 0bf2e07 -- supabase/` on branch `feat/thesis-alerts` (commits `739140a` test(red) and `0bf2e07` feat(green))
- Files:
  - `supabase/migrations/20261212000000_create_theses.sql` (166 lines, new)
  - `supabase/tests/theses-rls.sql` (739 lines, new)
- Context read, not reviewed as part of the change: `docs/plans/thesis.md` (same range), and on `0bf2e07` the existing migrations `create_positions.sql`, `create_set_updated_at.sql` and `create_clubs.sql`, used to check consistency.
- No application code (`lib/db/theses.ts`, server actions, prompt) exists in this range yet. Findings about how the app will call these functions are based on the plan.

## Summary verdict

**Changes requested before merge.** The basic access control is solid and matches the `positions` pattern:

- RLS is enabled.
- There are four owner-only policies, and both insert and update have `WITH CHECK`.
- Privileges start from `revoke all`, followed by column-level insert and update grants that keep the check columns away from the client.
- `anon` has no access.
- Both `SECURITY DEFINER` functions use `set search_path = ''`, take the user from `auth.uid()`, and filter every statement by it.
- The trigger function has execute revoked.
- The SQL test covers each policy with negative cases for another user and for `anon`.

The main problem is the design goal the migration states for itself: "if a client could reset check_started_at ... it could get around the rate limits and spend the app's model quota". It can, by deleting and re-inserting the row, and the limit is per ticker rather than per user. The plan also has no access list for this feature. So any signed-in user can trigger unbounded model calls. Separately, `save_thesis_check` is open to every signed-in user, so the database will store any verdict and evidence, skipping the citation check.

---

## Findings

### [High] The rate limit on model calls can be bypassed: delete and re-insert resets it, and it only applies per ticker

- Where:
  - `supabase/migrations/20261212000000_create_theses.sql:68` (`grant select, delete ... to authenticated`)
  - `:85-87` (delete policy)
  - `:111-121` (the claim reads `check_started_at` from the row itself)
  - `:95` (`claim_thesis_check`, limit keyed on `(user_id, ticker)`)
- Checklist item: 9. Rate limits on model calls
- Risk: the only thing limiting thesis checks is two timestamps on the thesis row. The plan (`docs/plans/thesis.md`, "No allowlist for the thesis check") adds no access list and no other per-user limit. Every check is one Gemini/Claude call paid by the app. A signed-in user can get around the limit in two ways:
  1. **Delete and re-insert.** `authenticated` has `DELETE` on its own rows, and a new row starts with `check_started_at = null` and `checked_at = null`. A user can loop: `DELETE /rest/v1/theses?ticker=eq.AAPL` with their own session JWT and the public anon key, then insert the row again (the `saveThesis` action or PostgREST), then call the `checkThesis` server action. `claim_thesis_check` then grants a fresh claim each time, with no wait. The migration's comment at `:34-36` ("check_started_at stays, so an edit can't reset the 2-minute limit") holds for updates but not for delete plus insert. Deleting a thesis is listed as out of scope in the plan, so this grant isn't needed for any feature.
  2. **Many tickers.** The limit is per `(user, ticker)`, and the number of rows per user has no cap. Using only the app's own server actions, a user can save theses for every US ticker with EDGAR filings (several thousand) and check each one every 2 minutes. That is thousands of model calls per 2 minutes from one account.

  Either path lets any account (signup is open) use up the developer-credit quota. Once quota errors start, every other user's report and thesis check fails too (`ReportWriterError("quota")`, shown as `busy`).

- Evidence:
  ```sql
  grant select, delete on public.theses to authenticated;              -- :68
  v_next := greatest(v_started + interval '2 minutes', v_checked + interval '10 minutes'); -- :121
  ```
  `v_started` and `v_checked` come from the row (`:111-114`), so a new row has nulls and `v_next` is null, which means the claim succeeds.
- Fix:
  1. Revoke `DELETE` from `authenticated` and drop the delete policy until a delete feature exists: `grant select on public.theses to authenticated;`. If delete is added later, the limit state must not live on the deletable row.
  2. Add a per-user limit that does not depend on the thesis row. For example, a `public.thesis_check_attempts (user_id uuid references auth.users on delete cascade, started_at timestamptz not null default now())` table with RLS on, no client grants and no policies. `claim_thesis_check` inserts into it and refuses when the caller has more than N attempts in the last hour or day (for example 20 per hour). It should take a per-user lock first (`pg_advisory_xact_lock(hashtext(v_uid::text))`) so parallel claims across tickers can't race past the count. Keep the per-ticker 2 and 10 minute rules as they are.
  3. Cap the number of theses per user, either with a `before insert` trigger that counts the caller's rows (for example 200 maximum) or by limiting theses to tickers the user holds or watches.
  4. Add SQL tests: delete then re-insert as A, then `claim_thesis_check` is refused; and the per-user cap applies across different tickers.

### [Medium] `save_thesis_check` lets any signed-in user store a verdict and evidence that skipped every validation

- Where: `supabase/migrations/20261212000000_create_theses.sql:142-166` (grant at `:166`); evidence constraint at `:19`
- Checklist item: 6. Prompt injection (output validation and citations), 7. XSS (links from data), 4. zod at every boundary
- Risk: the function is granted to `authenticated`, so any signed-in user can call `POST /rest/v1/rpc/save_thesis_check` directly with any `p_verdict` and `p_evidence`. The database accepts any JSON object of any size, with no claim needed (no check that a claim is in progress). This bypasses the zod schema, `validateThesisCheck` (cited sources must have been fetched), and `findAdvice`. The documented invariant ("model output passes the zod schema and the citation check before it is shown"; "Citations can only point to sources fetched through `lib/data/`") then holds only if every reader re-validates perfectly.
  - Today the harm is limited to the caller's own row.
  - The row feeds `listMyThesisStatuses()` and #5's morning brief.
  - If the read-side `thesisRowSchema` doesn't restrict `sources[].url` to https (and ideally SEC hosts), a `javascript:` or `data:` URL stored this way reaches a link on the card. That is self-XSS today, and stored XSS as soon as theses are shown to anyone else (theses for clubs is listed as a future item).
  - Megabyte-sized evidence also inflates every dashboard read.
  - The plan accepts the "own row only" part on purpose. The missing size limit and URL rules are what turn it into a real path to harm.
- Evidence:
  ```sql
  update public.theses t
  set verdict = p_verdict, evidence = p_evidence, checked_at = now()
  where t.user_id = v_uid and t.ticker = p_ticker and t.thesis = p_thesis;   -- :155-159
  evidence jsonb check (evidence is null or jsonb_typeof(evidence) = 'object'),  -- :19
  ```
- Fix (defence in depth; all of these are cheap):
  1. Bound the size: `check (evidence is null or (jsonb_typeof(evidence) = 'object' and pg_column_size(evidence) <= 16384))`.
  2. Require an open claim inside `save_thesis_check`: add `and t.check_started_at is not null and t.check_started_at > now() - interval '5 minutes' and (t.checked_at is null or t.checked_at < t.check_started_at)` to the `where`, so a save needs a claim made shortly before and each claim is used once.
  3. In the function, refuse any `p_evidence -> 'sources'` element whose `url` doesn't start with `https://www.sec.gov/` or `https://sec.gov/` (loop with `jsonb_array_elements`, raising `22023`). If that's too rigid, at least require `https://`.
  4. Make sure `evidenceSchema`/`thesisRowSchema` in `lib/domain/thesis.ts` (planned) restrict URLs to https on SEC hosts, so a forged row fails closed on read. Add a render test that a `javascript:` URL in stored evidence is never rendered as a link.
  5. Add SQL tests for oversized evidence, saving without a claim, and a non-https source URL.
  6. Optional, stronger: grant execute only to `service_role`, and call it from the server through `lib/db/admin.ts` with a `p_user_id` taken from `requireUser()`. That user id isn't user-controlled input, but the function would then need its own ownership checks. This changes the A01 pattern, so it needs an explicit decision.

### [Low] Changing `ticker` on a row keeps the old ticker's verdict and evidence

- Where: `supabase/migrations/20261212000000_create_theses.sql:70` (`grant update (user_id, ticker, ...)`), `:57` (`when (old.thesis is distinct from new.thesis)`)
- Checklist item: 6. Prompt injection (citations point to fetched sources)
- Risk: update on `ticker` is granted, because PostgREST upsert sets every column in the payload. A direct `PATCH /rest/v1/theses?ticker=eq.AAPL` with `{"ticker":"MSFT"}` moves the row. `verdict`, `evidence` (citing AAPL filings), `checked_at` and `dismissed_source_ids` move with it, because the clear trigger fires only when the text changes. MSFT's card then shows AAPL's evidence as its own. This contradicts the migration's stated invariant ("no verdict ever sits on text it wasn't made for"). It only affects the user's own data and doesn't bypass the rate limit, since `check_started_at` moves with the row.
- Evidence: the trigger condition at `:57` checks only `thesis`.
- Fix: reject changes to the key columns in a `before update` trigger, because an upsert always sends the same value, so a real change is never legitimate: `if new.user_id is distinct from old.user_id or new.ticker is distinct from old.ticker then raise exception 'ticker and owner cannot change' using errcode = '42501'; end if;`. As a minimum, widen the clear trigger to `when (old.thesis is distinct from new.thesis or old.ticker is distinct from new.ticker)`. Add a SQL test that renaming the ticker is refused, or that it clears the check.

### [Low] `dismissed_source_ids` has no size limit, and it is client-writable

- Where: `supabase/migrations/20261212000000_create_theses.sql:22`, grant at `:70`
- Checklist item: 4. zod at every boundary (database constraints on free-text columns)
- Risk: `authenticated` can write any `text[]` with any number of elements of any length. Together with the uncapped row count (see the High finding), one user can store large amounts of data. Every one of their dashboard and morning-brief renders then reads and zod-parses it (`listMyThesisStatuses()` is meant to be called "on every render"). This is a storage and latency problem, not a data leak. The thesis text itself is properly bounded: 1 to 500 code points and not blank.
- Fix: `dismissed_source_ids text[] not null default '{}' check (cardinality(dismissed_source_ids) <= 100 and char_length(array_to_string(dismissed_source_ids, '')) <= 4000)`. Optionally check the id format to match the app's source ids (for example with a small `immutable` function that checks each element against `'^[a-z]+:[A-Za-z0-9._:-]{1,80}$'`). Add tests for both limits.

### [Low] Test: the `search_path` assertion passes for any value, including an unsafe one

- Where: `supabase/tests/theses-rls.sql:359-362`
- Checklist item: 2. RLS on every table (security definer functions)
- Risk: `c like 'search_path=%'` also passes for `search_path=public` or `search_path=public, pg_temp`. Those are exactly the settings that let a hijacked object in the path run with definer rights. A later regression would not be caught. `clear_thesis_check` (`:37-49`) isn't checked at all; it isn't security definer, so the risk there is small.
- Fix: assert the exact value, `c = 'search_path=""'` (how `set search_path = ''` is stored in `proconfig`), and do the same for `clear_thesis_check()`. The same weak pattern may exist in the older RLS tests; that is worth checking separately.

### [Low] Test: the final "B's row is unchanged" check can't see what sections 5 and 6 did

- Where: `supabase/tests/theses-rls.sql:641` and `:694` (`rollback to savepoint pair5` / `pair6`), `:723-733` (section 8), `:561-565` (claim on B's ticker)
- Checklist item: 2. RLS on every table (test coverage)
- Risk: sections 5 and 6 roll back to their savepoints before section 8 runs. So if `claim_thesis_check('MSFT')` or `save_thesis_check('MSFT', ...)` changed B's row, the change is undone and section 8 still passes. For `save`, section 6 checks the `false` return value, which is enough because it comes from `found` after the update. For `claim`, section 5 checks only that no row was returned, so a regression that stamped B's `check_started_at` (for example a missing `user_id` filter in the `update`) would not be caught.
- Fix: in section 5, after the A claims and before `rollback to savepoint pair5`, `reset role` and assert as postgres that B's MSFT row still has `check_started_at is null`. Do the same before `rollback to savepoint pair6` (B's `verdict = 'supported'`, `checked_at` unchanged).

### [Low] Test: missing negative cases

- Where: `supabase/tests/theses-rls.sql` (whole file)
- Checklist item: 2 and 9
- Risk: these paths are untested, and some are the ones in the findings above:
  - (a) `authenticated` with no `sub` claim (`auth.uid()` is null). The functions' `'not signed in'` branches (`:107-109`, `:151-153`) are never run.
  - (b) Delete then re-insert, then claim (the High finding).
  - (c) Ticker rename keeping the verdict (Low finding).
  - (d) Oversized evidence, or save without a claim (Medium finding).
- Fix: add (a) with `set_config('request.jwt.claims', '{"role":"authenticated"}', true)`, expecting `insufficient_privilege` from both functions. Add (b) to (d) together with their fixes, written first as red tests.

### [Info] The test can't distinguish a column-grant refusal from an RLS refusal

- Where: `supabase/tests/theses-rls.sql:412-417`, `:432-441`, `:502-507`
- Both raise SQLSTATE 42501, so `exception when insufficient_privilege` would pass for either cause. I checked each case: the columns involved (`user_id`, `ticker`, `thesis`) are granted, so these tests really do exercise RLS. The "upsert aimed at B's row" test (`:432-441`) is refused by the insert policy's `WITH CHECK` on the proposed row, not by the update policy's `USING`. With `(user_id, ticker)` as the primary key, the conflict branch can't reach another user's row anyway. No action needed. If more tests are added, check the message with `get stacked diagnostics ... message_text` (for example `like '%row-level security%'`).

### [Info] The foreign key targets `auth.users`, while existing tables use `public.profiles`

- Where: `supabase/migrations/20261212000000_create_theses.sql:11`
- `positions` and the club tables reference `public.profiles (id) on delete cascade`. This table references `auth.users` directly, which the plan documents as a deliberate choice. Deleting the auth user still removes theses (tested at `:219-227`). No access-control impact.

### [Info] The ticker format differs from `positions`

- Where: `supabase/migrations/20261212000000_create_theses.sql:13`
- `theses` accepts only canonical `BRK-B`, while `positions` accepts `BRK.B` (`'^[A-Z][A-Z0-9.-]{0,9}$'`). The plan joins them through `parseTicker`. This doesn't affect security. Just make sure no query joins the two tables on the raw ticker column.

### [Info] Thesis text and the prompt

- The 1 to 500 code point limit and the non-blank check are good, and they keep the prompt budget small.
- The column allows control characters, bidi overrides and zero-width characters. One U+200B passes `thesis ~ '\S'`.
- This doesn't matter for injection as long as the planned prompt escapes the thesis with `escapeXml` inside `<thesis>` and the system prompt treats it as data. The plan's TDD cycle 6 covers this.
- Optional hardening: reject C0 control characters, DEL, and the bidi override and isolate ranges (U+202A to U+202E, U+2066 to U+2069) with a `thesis !~ '[...]'` check.

---

## Security Definition of Done (items that apply to migrations)

| DoD item                                                                           | Status           | Notes                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No secrets in code, fixtures, workflows or logs; nothing reads `.env*`             | Pass             | The test uses fixed UUIDs and `@example.com` addresses only. No keys or tokens.                                                                                                           |
| Every new table has RLS enabled                                                    | Pass             | `alter table public.theses enable row level security` (`:60`); the test asserts `relrowsecurity` (`:314`).                                                                                |
| Policies scoped to the user or club                                                | Pass             | Four policies on `(select auth.uid()) = user_id`; no `using (true)`.                                                                                                                      |
| No update can reassign ownership; `WITH CHECK` on insert and update                | Pass             | The update policy has `USING` and `WITH CHECK`; tested at `:501-507`. Moving the row to another ticker is still possible (Low finding).                                                   |
| Grants to anon and authenticated are least-privilege                               | Partial          | `revoke all` first; column-level insert and update; anon gets nothing (tested). `DELETE` is granted with no feature that needs it, and it enables the rate-limit bypass (High).           |
| Security definer functions set `search_path` and check the caller                  | Pass             | Both use `search_path = ''`, `auth.uid()` with a null check, and filter by `user_id`. Execute is revoked from `public` and `anon`. The test's `search_path` check is too loose (Low).     |
| Triggers                                                                           | Pass, with a gap | `set_updated_at` and `clear_thesis_check` are not security definer, use a fixed `search_path`, and have execute revoked. Clearing doesn't fire on a ticker change (Low).                  |
| Free-text columns have length limits                                               | Partial          | `thesis` 1 to 500 and `ticker` up to 10 are bounded. `evidence` (Medium) and `dismissed_source_ids` (Low) are not.                                                                        |
| Model output is validated before it is shown                                       | Gap              | The database accepts any evidence through `save_thesis_check` (Medium). This relies entirely on read-side zod, which isn't written yet.                                                   |
| Model calls bounded by limits, or gated by an access list                          | **Fail**         | No access list by design, and the only limit can be bypassed (High).                                                                                                                      |
| `supabase/tests/*-rls.sql` test exists and covers each policy, with negative cases | Pass, with gaps  | Select, insert, upsert, update, delete, cross-user and anon are all covered. Missing cases: null `sub`, delete then re-insert, ticker rename. One check can't see sections 5 and 6 (Low). |
| SQL test result posted on the PR                                                   | **Not verified** | See below.                                                                                                                                                                                |
| New dependencies or action pins                                                    | N/A              | No `package.json` or workflow changes in this range.                                                                                                                                      |
| Research, not advice                                                               | Pass             | `verdict` allows only `supported`, `mixed`, `weakened`, `insufficient`; `'buy'` is refused (tested at `:154-159`, `:681-685`).                                                            |

Checklist items not applicable to this range (no code in the diff): 3 (`requireUser()`), 5 (SSRF), 8 (open redirects), 10 (dependencies), 11 (error mapping). They should be reviewed when `lib/db/theses.ts`, `app/reports/thesis-actions.ts` and the thesis prompt land.

## Checked, no findings

- 1. Secrets and `.env`: none in either file.
- 2. RLS on every table: enabled, four owner-only policies with `WITH CHECK`, security definer functions with `search_path = ''` and caller checks, and a matching `theses-rls.sql` (test gaps listed above).
- 4. zod at every boundary: `ticker`, `thesis` and `verdict` are constrained in the database. The `evidence` and array size gaps are reported above.
- Cascade: `on delete cascade` from `auth.users`, tested.
- Concurrency: the `for update` row lock in `claim_thesis_check` serializes two claims on the same row under READ COMMITTED. The second claim re-reads the stamped `check_started_at` and is refused.
- `anon`: no table privileges and no function execute, all asserted in the test.

## Could not verify

- **The SQL test was not run against a database.** This review is read-only, with no database access. Under the repo's Definition of done, the PR can't be approved until `supabase db push` has been run, then `supabase/tests/theses-rls.sql` in the SQL Editor, and the "theses RLS: all checks passed" result posted on the PR.
- I did not confirm on a live Postgres that `proconfig` stores the setting as exactly `search_path=""`. That matters for the suggested test fix, so check it once when tightening the assertion.
- The read-side `evidenceSchema`/`thesisRowSchema`, the prompt builder and the server actions don't exist in this range. The Medium finding's real impact depends on how they restrict URLs and render links.
- I did not check whether the older `positions-rls.sql`, `profiles-rls.sql` and `clubs-rls.sql` use the same loose `search_path` assertion.

## Files referenced

- `supabase/migrations/20261212000000_create_theses.sql` (at `0bf2e07`)
- `supabase/tests/theses-rls.sql` (at `0bf2e07`)
- `docs/plans/thesis.md` (at `0bf2e07`, context)
- `supabase/migrations/20261127033928_create_positions.sql` and `supabase/migrations/20261128000000_create_clubs.sql` (at `0bf2e07`, comparison)

## Outcome

- **Medium (`save_thesis_check` callable by signed-in users):** also caught in human review, and fixed in `c745aca` before the migration was applied. Execute is now granted to `service_role` only, and the user id comes from `requireUser()`.
- **High and Low findings:** fixed in a follow-up migration, `supabase/migrations/20261212010000_thesis_limits.sql`, on `feat/thesis-alerts` (#4). It adds a per-user daily cap on checks, a cap of 30 theses per user, size limits on `evidence` and `dismissed_source_ids`, a reset of the check when the ticker changes, and the missing test cases.
