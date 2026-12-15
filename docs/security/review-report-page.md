# Security review: report page (#63)

- **Range:** `git diff 06e2509^1 06e2509` (merge commit of PR #63: `/reports/[ticker]` and the dashboard ticker form, 24 files).
- **Reviewer:** the `security-reviewer` sub-agent (`.claude/agents/security-reviewer.md`, added in #66), run on 2026-12-12 with Claude Code (Claude Opus 5.5).
- **How it ran:** the new agent type wasn't loaded yet in the session that created it, so its definition (the full system prompt, checklist, output format and tool rules) was given to a general-purpose sub-agent. On that run, the read-only Bash rule was followed by instruction rather than enforced by the `readonly-git` hook. Later sessions run `security-reviewer` directly, with the hook.
- **Checked by hand afterwards:** all three findings. `sec-fetch.ts` passes no `signal`; `claude.ts` creates `new Anthropic({ apiKey })` without `timeout` or `maxRetries`; `report-data.ts` caches only accepted reports. Per the review policy, nothing was fixed in #66.

## Issues opened

| Finding                                                              | Severity | Issue                                                       |
| -------------------------------------------------------------------- | -------- | ----------------------------------------------------------- |
| No per-user limit on report generation; failed reports aren't cached | Medium   | #70 (complements #39, which plans the per-user daily limit) |
| SEC requests have no timeout                                         | Low      | #71                                                         |
| Claude writer uses SDK defaults (10-minute timeout, 2 retries)       | Low      | #72                                                         |

## Report (verbatim)

Range reviewed: `git diff 06e2509^1 06e2509` (PR #63, report page at /reports/[ticker] and the dashboard ticker form), 24 files. Findings: 0 Critical, 0 High, 1 Medium, 2 Low, 0 Info.

### [MEDIUM] No per-user limit on report generation, and failed reports aren't cached, so any signed-in user can trigger model and SEC calls without limit

- Where: app/reports/[ticker]/report-data.ts:14 (`getAcceptedReport`, `"use cache: remote"` + `cacheLife("hours")`). Called from app/reports/[ticker]/page.tsx:37 through app/reports/[ticker]/load-report.ts:30. Failures are thrown, so they're never cached, at lib/agents/accepted-report.ts:37 and :42.
- Checklist item: 9. Rate limits on model calls
- Risk: Anyone can sign up (CLAUDE.md A07 lists login rate limiting and an email-verification policy as planned), and every signed-in user can open `/reports/<TICKER>` with no access list and no per-user quota. Market data has an allowlist (`lib/data/market-access.ts`); reports don't. Concretely:
  - (a) Every uncached valid ticker costs two model calls. A script that walks the roughly 10k tickers in the SEC list spends about 20k Gemini calls. Every deploy empties the cache, so the same walk works again after each deploy.
  - (b) A ticker whose report gets `rejected` (citation, advice or challenge failure), or fails with `failed`, `busy` or `sec-unavailable`, isn't cached. Each reload of that URL spends one or two model calls again, with no limit.
  - (c) Each new ticker also makes about 3 to 26 SEC requests (submissions, plus up to `MAX_FORM4_READS = 25` Form 4 reads, lib/data/edgar.ts:19). The 8 req/s limiter is per serverless instance (lib/data/sec-fetch.ts comment). Parallel requests that land on several instances can go over the SEC's 10 req/s fair-access limit and get the app's egress blocked for a while.
  - The result is denial of wallet: Google developer credits or Anthropic spend run out. Then every user gets `busy` or `sec-unavailable` (denial of service). Uncertain, low confidence: concurrent first requests for the same uncached ticker on different instances (and maybe on one instance) each run the pipeline, because the remote cache has no single-flight. That multiplies (a).
- Evidence: the cached function takes no user identity, and nothing before it counts calls:
  ```ts
  await requireUser();
  const { ticker } = await params;
  const loaded = await loadReport(ticker, { checkReportProvider, getAcceptedReport });
  ```
  The plan (docs/plans/report-page.md, "Known limits") says this: "Rejected reports aren't cached… There's no per-user daily limit yet (#39)." So the gap is known and tracked. It's still exploitable now that the page is merged.
- Fix:
  - Until #39 lands, gate report generation like market data: add `canUseReports(userId)` backed by a `REPORT_USER_IDS` allowlist (fail closed), checked in `Report` right after `requireUser()` and before `loadReport`.
  - For #39, add a per-user daily counter in Supabase with RLS (own rows only), checked and incremented server-side before `getAcceptedReport`.
  - Add a short negative cache for terminal outcomes (`not-found`, `rejected`), for example a separate cached function that returns the failure code as a value for about 15 minutes, so reloads don't repeat model calls.
  - Consider a global circuit breaker after `busy`, so a quota outage doesn't keep sending requests.

### [LOW] SEC requests have no timeout, and this change makes them user-triggered

- Where: lib/data/sec-fetch.ts:41 (in 06e2509)
- Checklist item: 9. Rate limits on model calls (timeouts). Also 11. Errors.
- Risk: The report page now runs `fetchSources` on every uncached ticker. If www.sec.gov or data.sec.gov accepts the connection but stalls, the request hangs until the platform's function max duration. The user then gets a platform timeout or a generic error, not the mapped `sec-unavailable` message. Concurrent stalled renders also tie up function instances. CLAUDE.md A10 says "Data fetches have rate limiting and timeouts", which isn't true for EDGAR. The Gemini writer does use `AbortSignal.timeout(60_000)`. Still unfixed at the current HEAD.
- Evidence:
  ```ts
  const response = await fetchImpl(url, { headers: { "User-Agent": deps.userAgent }, redirect: "error" });
  ```
  The call has no `signal`, and `response.text()` has no timeout either.
- Fix: pass `signal: AbortSignal.timeout(10_000)` (or similar), and map a `TimeoutError` to `EdgarError("http", …)`, or a new `timeout` kind that `failureCodeOf` treats as `sec-unavailable`. Add a unit test with a fake fetch that never resolves.

### [LOW] Claude provider uses the Anthropic SDK defaults: a 10-minute timeout and 2 automatic retries

- Where: lib/agents/claude.ts:21 (`new Anthropic({ apiKey })`, unchanged since 06e2509)
- Checklist item: 9. Rate limits on model calls
- Risk: Only applies when `REPORT_PROVIDER=claude` (Gemini is the default). The report page now calls this client on user requests. With SDK defaults (timeout 600 s, `maxRetries: 2`, retries on 408/409/429/5xx and connection errors), one report call can take up to about 3 × 10 minutes. On 429 it retries twice before `asQuotaError` maps it to `quota`. A user can trigger extra billed attempts and long-running renders. This goes against the Gemini writer's stated policy: "no retries: a quota or unavailable error should fall back at once, not spend more quota". Confidence: high on the SDK defaults, medium on how much it matters in practice, since the platform's max duration caps the wall time.
- Evidence: `shared = { apiKey, client: new Anthropic({ apiKey }) };` does not set `timeout` or `maxRetries`.
- Fix: `new Anthropic({ apiKey, timeout: 60_000, maxRetries: 0 })`. Map `Anthropic.APIConnectionTimeoutError` and 5xx/529 to `ReportWriterError("unavailable")`, so they show as `busy` like the Gemini path.

### Checked, no findings

1. Secrets and `.env`: no keys or tokens in the diff. Test fixtures use a fake UUID and `a@example.com`. The rejection log line (`accepted-report.ts:41`) has only the ticker and reason codes. `report-data.ts` is `server-only`. The service-role client isn't used.
2. RLS on every table: no migrations or SQL in this change. Not applicable.
3. `requireUser()`: `openReport` (app/dashboard/actions.ts) calls it first. The `Report` component calls it before reading params or loading (page.tsx:35). `proxy.ts`/`authRedirect` deny by default, so `/reports/*` is protected optimistically too. The cached report reads no session or user id, so nothing user-specific enters the shared cache.
4. zod / boundary validation: the `[ticker]` param and the form field both go through `parseTicker` (`^[A-Z0-9]+(?:-[A-Z0-9]+)*$`, max 10, after `.`→`-`) before any EDGAR or model call (load-report.ts:24-26). FormData's non-string values are handled. Model output still goes through `reportSchema`, `challengesSchema`, the citation check, the challenge check and the advice check. There are no `as` casts on external data.
5. SSRF: the ticker only selects from the cached SEC ticker map (`lookupCik`). It never goes into a URL. All URLs are built from validated CIKs and accession numbers and pass `assertSecUrl` (SEC hosts, https, `redirect: "error"`). `EDGAR_BASE_URL` doesn't exist at 06e2509.
6. Prompt injection: the ticker is re-checked by `normalizeTicker`. Source text and claims are XML-escaped inside `<sources>`/`<report>`, and both system prompts say to ignore instructions in them. A report that fails a check is thrown as `ReportFailure` and never rendered. `CitedSource` entries come only from fetched sources.
7. XSS: no `dangerouslySetInnerHTML`, `innerHTML` or `eval`. Model text renders as React text. Citation links are created only for `https://` URLs (from sec.gov) and use `target="_blank" rel="noopener noreferrer"`.
8. Open redirects: both `redirect()` calls use `/reports/${ticker}` with a ticker that passed `parseTicker` ([A-Z0-9-] only). No `?next=` handling changed. `safeNextPath`/`isSameSitePath` are unchanged.
9. Dependency risk: no changes to `package.json`, the lockfile or workflows.
10. Errors and research-not-advice: errors cross the cache boundary only as a digest code (`readFailureCode` never reads `message`). The page shows only the fixed text from `reportErrorMessage`, and `unstable_rethrow` keeps Next's redirects working. A fixed disclaimer shows on the report and on every error state. No user-facing text says buy, sell or hold.

Not checked: `lib/agents/insider-sources.ts`, `lib/domain/advice-check.ts`, `lib/domain/challenge-check.ts` and the test files beyond what the diff showed. They were unchanged and only indirectly relevant. I couldn't check whether Next's `"use cache: remote"` dedupes concurrent misses, so that part of the Medium finding is marked uncertain.
