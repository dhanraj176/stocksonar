# Plan: ticker check stops retrying a failed SEC list (#44)

## Problem

`checkTickers` looks tickers up one at a time. When an SEC list download fails (SEC down, 403, 429),
`cached()` doesn't remember the failure, so every distinct ticker retries the download, on two lists
(companies and funds). A 500-row CSV can make about 1,000 SEC requests, for the preview and again for
the confirm, using the rate limit the report pipeline shares.

## Approach

Track which source (company list, fund list) has failed within one `checkTickers` call. After a
source's first failure, skip it for the remaining tickers and treat it as "not answered", so a ticker
that no other source finds is `unverified` (never `unknown`, which needs both lists to answer "no").
The other source keeps working: a hit on it still gives `known`.

The failure state is local to the call. A later check (a new preview or confirm) retries the download.
`lib/data/edgar.ts` is unchanged: the in-flight sharing option is not needed.

## Tests (red first, in `lib/data/ticker-check.test.ts`)

- A failing company list is looked up at most once per check, and the rest are `unverified`.
- A failing fund list is looked up at most once per check.
- When the company list fails, the fund list still marks funds `known`.
- Both failing: one call each, all `unverified`.
- A new `checkTickers` call tries again.

## Docs

Remove the stale `MAX_FINNHUB_LOOKUPS` mention in `docs/plans/dashboard.md:24`.
