# Morning brief: core logic and event gathering

Part of #5 (morning brief of overnight changes). This is the first PR only. It builds the brief's logic and event gathering, with no migration, no UI, no LLM and no persistence.

## Why this slice
None of #5's acceptance criteria depends on #4 (thesis and alerts): #4 has no PR or branch, and #5's criteria use only holdings and events. This slice covers all four criteria at the logic level. It adds no SQL, so the "SQL test must be run" rule does not apply.

| #5 criterion | Covered by |
|---|---|
| Only the user's holdings, only events since the last brief | `buildBrief` filters on `since`; the fetcher is called per ticker |
| Every item cites a fetched source | `BriefEvent.source` is required, and `buildBrief` rejects an event without one |
| Unchanged holdings left out; says so if nothing changed | `buildBrief` drops tickers with no events and sets `empty` |
| Short, with a set limit | `BRIEF_MAX_ITEMS = 8` |

## Decisions
- Cap: 8 items.
- Text is templated and deterministic. No LLM in this PR.
- **Finnhub gate:** a user not on `MARKET_DATA_USER_IDS` gets EDGAR events only (filings, insider trades). For them there are no price or news calls at all. `canUseMarketData(userId)` in `lib/data/market-access.ts` is `server-only`, so the caller computes it and passes `includeMarket` into the fetcher. The fetcher never reads the env itself, and the domain code stays pure.

## Files
1. `lib/domain/brief.ts`
   - `BriefEvent`: `{ ticker, kind: "price" | "filing" | "insider" | "news", occurredAt (UTC ISO), summary, source: { id, url } }`.
   - `BRIEF_MAX_ITEMS = 8`.
   - `buildBrief({ events, since, maxItems })` returns `{ items, groups, empty }`. It keeps events with `occurredAt > since`, drops tickers with none, ranks by kind priority and then newest, caps at `maxItems`, and rejects any event without a source.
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
  - an event with no source is refused.
- `price-move.test.ts`:
  - below the threshold gives no event;
  - at or above the threshold gives an event, in both directions;
  - a zero previous close gives no event.
- `brief-events.test.ts`:
  - with `includeMarket: false`, `getQuote` and `getCompanyNews` are never called, and only filing and insider events come back;
  - with `includeMarket: true`, all four kinds come back;
  - an unknown ticker is skipped;
  - a client error propagates.

## Out of scope (later PRs)
- PR 2: `brief_state` table (`last_brief_at`, owner-only RLS, SQL test run and its result posted on the PR), a `/brief` page and a dashboard link. PR 2 also computes `includeMarket` from `canUseMarketData`.
- PR 3 (optional): LLM-written "why" with citation and advice validators and an injected-instruction fixture, coordinated with #4.

## Verification
`npm run test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
