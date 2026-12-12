> **DRAFT, to be edited by the authors.** First draft written by Claude Code from the repo, the PRs and the plans in `docs/plans/`. Dhanraj and Nakul will rewrite it in their own voice before it is published.

# Building StockSonar with Claude Code

Like a lot of new investors, we bought stocks for reasons we could explain on the day we bought them, and a month later couldn't say whether those reasons still held. The evidence is free (SEC filings, insider trades, earnings news) but scattered and dense.

StockSonar is our research copilot for that problem. You import your holdings from a CSV or a brokerage screenshot, see your portfolio with allocation warnings, and open a bull/bear report on any US stock. Every claim links to an SEC filing the app fetched, and a devil's-advocate agent challenges the report before you see it. The rule we never bend: research, not advice.

We built it over two sprints with Claude Code writing most of the code. This is what worked, what didn't, and how we stayed in charge.

## The trust model: the model only writes sentences

A model asked about a stock will happily invent a revenue figure or an insider sale, so we gave it as little to be trusted with as possible.

In StockSonar, **code fetches, code computes and code verifies. The model only writes sentences.** The pipeline:

1. Code fetches sources from SEC EDGAR (recent 10-K, 10-Q and 8-K filings and Form 4 insider trades) and gives each an id.
2. The writer model gets them as escaped XML labelled untrusted data, and returns up to five bull and five bear claims, each with source ids.
3. Code checks the schema, that every claim cites a source we actually fetched, and that no claim gives buy, sell or hold advice. Any failure rejects the whole report.
4. The devil's advocate returns one to five challenges, each aimed at a claim and citing fetched sources. Code checks those too.
5. Only then is the report cached and shown. A rejected report is never shown; the user sees a fixed message.

Portfolio math never touches a model: money is integer cents, quantities are BigInt micro-shares, and the warnings come from pure, property-tested functions.

This doesn't make the reports true. The citation check proves that a claim points at a real source, not that the sentence is faithful to it, and our filing sources are mostly metadata for now. But it turns "trust the model" into "trust a few hundred lines of tested code, and read the sources yourself".

## What Claude Code did well

**Plan first, every time.** Every feature started as a plan in `docs/plans/`: acceptance criteria mapped to code, decisions, out of scope, commit order. We approved it before any code was written. Arguments happened over a 100-line markdown file instead of a 1,000-line diff, and reviewers checked PRs against a document we had both agreed to.

**Real TDD cycles.** For `lib/domain/` and most features, Claude Code worked in red/green pairs: a `test(red):` commit with a failing test, then a `feat(green):` commit with the minimum code to pass. There are more than 170 red commits on `main`. The tests describe behaviour instead of restating the implementation.

**Catching a framework surprise in cycle 0.** We are on Next.js 16 with Cache Components, which works differently from the Next.js most training data describes. Before building the report page, the plan began with a spike rather than a feature: what happens to an error thrown inside a `"use cache"` function? The answer was that the caller gets a new object that keeps the error's `digest` but loses its class and message in production. If we had found that after building the page, every failure would have shown up as a generic error. Instead, report failures were designed from the start to carry their code in the digest, and the page maps each code to fixed text, so no provider error can ever reach the screen.

## What went wrong

**Gemini's schema limits.** We run reports on Gemini through its OpenAI-compatible endpoint, with Claude as an option. Twice, the provider rejected something our plan assumed it would accept. The first live call failed with HTTP 400 because the model didn't support the reasoning setting we sent. Later, screenshot import sent a strict JSON schema with `maxItems` and `maxLength`, and Gemini returned another 400 ("too many states"). The fix was to strip those keys from the schema we send and keep zod enforcing the limits on the reply. The lesson: make one live smoke call before building on a provider feature.

**A flaky timeout test.** Early on, one to four tests in a single file timed out at random, but only under the full parallel suite and mostly on Nakul's Windows machine. Two PRs went up with a known red test. The cause turned out to be a `vi.resetModules()` before every test, which reloaded the module graph inside each test's five-second budget. Loading the modules once per file fixed it without changing a single assertion. We should have stopped and fixed it the first time it appeared.

**Conflicts from stacked PRs.** To keep moving, we stacked PRs: the report writer on the EDGAR client, the landing page on the UI foundation, the ink background on the landing page. Each stack had to merge in order, and on the last day of Sprint 2 eight PRs merged within about half an hour. Three branches needed `main` merged back in, and a new "Preview screenshot" button broke the E2E test's `Preview` selector. Smaller, earlier merges would have avoided it.

**A dark-mode false alarm.** Our "Ink & Paper" theme is light-only on purpose, with a test that fails if anyone adds dark-mode CSS. During one review, a dark-mode problem in Safari was reported. We investigated, and there was nothing to fix in the app. It cost time, and it taught us to reproduce a report in the named browser before touching code.

<!-- TODO (authors): add a sentence on what the Safari report turned out to be. -->

## How we kept humans in control

Claude Code wrote most of the lines in this repo. We wanted to make sure it never made the decisions.

- **Plans approved before code.** No implementation started without a plan we had read and said yes to.
- **STOP points.** Our two project skills, `/start-issue` and `/ship-pr`, have hard stops before anything visible to the team or hard to undo: creating a branch or issue, moving a card on the board, marking a PR ready. Version 1 of the skills treated these as suggestions, and in auto mode it ran straight past them. Version 2 makes Claude end its turn and wait for an explicit yes.
- **Humans push and merge.** The shared settings deny `git push`, and a hook blocks shell commands that name a `.env` file.
- **A separate reviewer.** One Claude Code session writes a feature and a different session, without the writer's context, reviews the PR. That review caught a real problem: the CSV ticker check was calling our market-data provider for users outside its allowlist.
- **AI disclosure.** Our PR descriptions say which tool was used, roughly how much of the diff it wrote, and what the humans did.

## What we'd do next

The two features closest to the original idea are still in progress: recording your thesis for each stock and getting alerted when news weakens it, and a short morning brief of what changed overnight. After that, club trade proposals and voting, storing reports so a provider outage doesn't mean a blank page, and XBRL company facts so reports can cite real numbers computed by code rather than filing metadata.

On the process side, we'd merge smaller and sooner, measure what our hooks cost per turn, and deploy previews for every PR from day one. And we'd keep the trust model exactly as it is. The most useful thing Claude Code did was not writing code fast. It was writing code we could check.

<!-- TODO (authors): rewrite in your own voice and trim to your target length. -->
