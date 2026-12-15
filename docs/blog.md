# Building StockSonar with Claude Code

Published on dev.to: https://dev.to/dhanraj176/building-stocksonar-with-claude-code-21kd

_By Dhanraj Pandya and Nakul Shivaraj_

Most of us buy a stock for a reason we can explain that day. A month later, we can't say whether that reason still holds. The evidence is out there and free (SEC filings, insider trades, earnings news), but it's scattered and hard to read.

StockSonar is our answer to that. You import your holdings from a CSV or a brokerage screenshot, and you get a dashboard with allocation warnings. You can open a bull/bear report on any US stock. Every claim in it links to an SEC filing the app actually fetched, and a second "devil's advocate" AI challenges the report before you see it. You can also write down why you own each stock, and the app checks that reason against new filings. One rule runs through all of it: research, not advice. StockSonar never tells you to buy or sell.

We built it in two sprints, with Claude Code writing most of the code. Here's what worked, what didn't, and how we stayed in charge.

## The model only writes sentences

If you ask a model about a stock, it will happily make up a revenue number or an insider sale. So we gave it as little to be trusted with as possible. **Our code fetches the data, does the math and checks the result. The model only writes sentences.**

A report works like this:

1. Code fetches recent 10-K, 10-Q and 8-K filings and Form 4 insider trades from SEC EDGAR, plus the company's reported financials (revenue, margins, cash flow, debt) from SEC XBRL data, and gives each one an id. Our code computes the growth rates and margins; the model only quotes them.
2. The model gets those sources as data, never as instructions, and writes up to five bull and five bear claims, each citing source ids.
3. Code checks the answer's shape, checks that every claim cites a source we really fetched, and checks that nothing says buy, sell or hold. If anything fails, the whole report is rejected.
4. The devil's advocate writes one to five challenges, and code checks those the same way.
5. Only then is the report shown. A rejected report never reaches the screen; the user sees a fixed message instead.

The portfolio math never touches a model. Money is stored as integer cents, share counts are exact, and the warnings come from plain functions we tested with thousands of random inputs.

This doesn't make a report true. The citation check proves a claim points at a real source, not that the sentence reads the source correctly. But it changes "trust the model" into "trust a few hundred lines of tested code, and read the sources yourself."

## What worked

**Plans before code.** Every feature started as a plan in `docs/plans/`: what "done" means, the decisions, what's out of scope, and the order of commits. We read it and said yes before any code was written. Arguing over a short plan was much easier than arguing over a big diff, and reading plans caught real problems early. One example: a plan for our "run the tests before Claude stops" hook would have fought our own test-first workflow, because a TDD "red" step fails on purpose. We caught that in the plan, not after it started blocking us.

**Real test-first cycles.** For most features, Claude Code worked in pairs: a `test(red):` commit with a failing test, then a `feat(green):` commit with just enough code to pass. There are 205 red commits on `main`.

**Asking "how do you know?"** Claude works fast, but it also guesses with confidence. When it wrote our end-to-end CI job, several action versions and Supabase settings came from memory and were out of date. Once we asked it to check them against the real releases and source code, the job passed on its first run. We learned to make it show evidence instead of trusting a confident summary.

**A framework surprise caught early.** We're on Next.js 16, which works differently from the version most training data describes. Before building the report page, we ran a small experiment first: what happens to an error thrown inside a cached function? It turned out the error loses its message in production and keeps only a short code. So we designed every report failure around that code from the start, and no provider error can ever leak to the screen.

## What went wrong

**Gemini's limits.** Twice, Gemini rejected something our plan assumed it would accept. The first live call failed because the model didn't support a setting we sent. Later, screenshot import sent a strict schema with length limits, and Gemini returned "too many states." We now send the schema without those limits and check them ourselves afterwards. Lesson: make one real test call before building on a provider feature.

**A flaky test we ignored too long.** A few tests timed out at random, mostly on Nakul's Windows laptop, and two PRs went up with a known red test. The cause was a test setup that reloaded every module before each test. Loading them once per file fixed it without changing a single check. We should have fixed it the first time we saw it.

**SQL tests that had never run.** Two of our database security tests had bugs that meant they could never pass, including one where the Windows shell quietly ate `$$` from the SQL. Nobody had run them before approving. We fixed both and added a rule: a PR that changes the database can't be approved until its SQL test has run and the result is posted on the PR.

**Too many stacked PRs.** To keep moving, we built PRs on top of other PRs. Near the end of Sprint 2, eight PRs merged in under an hour, three needed fixing up, and a new button name broke our end-to-end test. Smaller, earlier merges would have avoided that.

**A dark-mode false alarm.** Our theme is light-only on purpose. One day Safari showed black pages, and we went looking for a bug. It turned out a dev server started before the theme change was still serving old CSS. Restarting it fixed everything. Lesson: reproduce a bug in a clean setup before changing code.

## How we stayed in control

Claude Code wrote most of the lines in this repo. We made sure it never made the decisions.

- **Plans approved first.** No implementation started until one of us had read the plan and agreed.
- **Hard stops.** Our two project skills, `/start-issue` and `/ship-pr`, stop and wait for a yes before anything the team can see or that's hard to undo. Version 1 treated those as suggestions and ran past them in auto mode, so version 2 makes them real stops.
- **Humans push and merge.** Our shared settings block `git push`, and a hook blocks any shell command that names a `.env` file. That hook blocked Claude's own command the first time it ran, which is how we knew it worked.
- **Separate reviewers.** Each PR gets a human review in the C.L.E.A.R. format (Context, Logic, Evidence, Architecture, Risk), plus an automated Claude review. A review in a separate session found that our CSV import was calling our market-data provider for users who weren't on its allowlist.
- **Terms and cost were our call.** Finnhub's free plan is for personal use, so we kept its data behind an allowlist of our own accounts and moved the import's ticker check to SEC's free company and fund lists. Claude found the facts quickly, but deciding what was allowed was our job.
- **AI disclosure.** Every PR says which tool was used, roughly how much it wrote, and what we did.

## What's next

The thesis check is in: you can record why you own a stock, check it against filings, and get a dashboard alert when the evidence weakens it. The morning brief's logic is built and tested, but its page isn't. Next we'd add that page, alerts that re-check your thesis when new filings arrive, club trade proposals and voting, and turning email confirmation back on before a real launch.

On the process side, we'd merge smaller and sooner, read the whole course rubric on day one, and keep one Claude session per branch. And we'd keep the core rule exactly as it is. The most useful thing Claude Code did wasn't writing code fast. It was writing code we could check.

_Drafted with help from Claude and edited by us._
