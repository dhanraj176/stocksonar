# Morning brief: core logic and event gathering

Part of #5 (morning brief of overnight changes). This is the first PR only. It builds the brief's logic and event gathering, with no migration, no UI, no LLM and no persistence.

## Why this slice

None of #5's acceptance criteria depends on #4 (thesis and alerts): #5's criteria use only holdings and events. #4 now exists as PR #69 (`feat/thesis-alerts`), which defines the `Verdict` type (`supported | mixed | weakened | insufficient`) and `listMyThesisStatuses()`. This PR only reserves a `thesisVerdict` slot of that type on each group, always null here; PR 2 fills it. This slice covers all four criteria at the logic level. It adds no SQL, so the "SQL test must be run" rule does not apply.

| #5 criterion                                               | Covered by                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Only the user's holdings, only events since the last brief | `buildBrief` filters on `since`; the fetcher is called per ticker                                       |
| Every item cites a fetched source                          | `BriefEvent.source` is required, and `buildBrief` rejects an event without one                          |
| Unchanged holdings left out; says so if nothing changed    | `buildBrief` drops tickers with no events and sets `empty`                                              |
| Short, with a set limit                                    | `BRIEF_MAX_ITEMS = 8`, `BRIEF_MAX_PER_TICKER = 3`, and `Brief.omitted` so the page can say "and N more" |

## Decisions

- Cap: 8 items overall, and at most 3 per ticker, applied first. Without the per-ticker cap one busy holding fills the brief and a quiet holding that changed disappears (found in review of PR #77). `Brief.omitted` counts every event after `since` that either cap left out.
- One insider event per ticker per brief: the fetcher nets shares across every Form 4 accepted after `since` and cites the newest. Form 4s at or before `since` are left out of the net.
- `since` must be a UTC ISO datetime (`z.iso.datetime()`); anything else throws instead of reporting "nothing changed". `source.url` must be https.
- A filing's description is skipped when it only repeats the form name.
- Text is templated and deterministic. No LLM in this PR.
- **Finnhub gate:** a user not on `MARKET_DATA_USER_IDS` gets EDGAR events only (filings, insider trades). For them there are no price or news calls at all. `canUseMarketData(userId)` in `lib/data/market-access.ts` is `server-only`, so the caller computes it and passes `includeMarket` into the fetcher. The fetcher never reads the env itself, and the domain code stays pure.

## Files

1. `lib/domain/brief.ts`
   - `BriefEvent`: `{ ticker, kind: "price" | "filing" | "insider" | "news", occurredAt (UTC ISO), summary, source: { id, url } }`.
   - `BRIEF_MAX_ITEMS = 8`.
   - `buildBrief({ events, since, maxItems })` returns `{ items, groups, empty, omitted }`. It keeps events with `occurredAt > since`, drops tickers with none, ranks by kind priority and then newest, caps each ticker at `BRIEF_MAX_PER_TICKER` and then the list at `maxItems`, and rejects an invalid `since` and any event without an https source. Each group carries `thesisVerdict: Verdict | null` (null until PR 2).
2. `lib/domain/price-move.ts`: turns a `Quote` into a price event when the move from the previous close is at or above a threshold. It uses integer basis points. A zero previous close gives no event.
3. `lib/agents/brief-events.ts`: `createBriefEventFetcher({ edgar, market })` returns `(tickers, since, { includeMarket }) => BriefEvent[]`.
   - EDGAR: `lookupCik`, then `getRecentFilings` and `getInsiderTrades`. Unknown tickers are skipped.
   - Market, only when `includeMarket` is true: `getQuote` and `getCompanyNews`.
   - When `includeMarket` is false, the market client is never called.
   - Summary text comes from fixed templates. It states facts only and never says buy or sell.

## Tests (TDD: `test(red):`, then `feat(green):`, then `refactor:`)

All mocked, no network.

- `brief.test.ts`:
  - the `since` boundary is exclusive;
  - tickers with no events are left out;
  - an empty result sets `empty`;
  - the cap is applied after ranking;
  - a busy ticker is capped so a quiet ticker that changed still appears, and `omitted` counts what both caps cut;
  - an invalid `since` and a non-https source url are refused;
  - an event with no source is refused.
- `price-move.test.ts`:
  - below the threshold gives no event;
  - at or above the threshold gives an event, in both directions;
  - a zero previous close gives no event.
- `brief-events.test.ts`:
  - with `includeMarket: false`, `getQuote` and `getCompanyNews` are never called, and only filing and insider events come back;
  - with `includeMarket: true`, all four kinds come back;
  - one insider event per ticker, netting shares across Form 4s accepted after `since`, with its summary text asserted;
  - a filing description that repeats the form name is skipped;
  - an unknown ticker is skipped;
  - a client error propagates.

## Out of scope (later PRs)

- PR 2: `brief_state` table (`last_brief_at`, owner-only RLS, SQL test run and its result posted on the PR), a `/brief` page and a dashboard link. PR 2 also computes `includeMarket` from `canUseMarketData`.
- PR 3 (optional): LLM-written "why" with citation and advice validators and an injected-instruction fixture, coordinated with #4.

## Verification

`npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
