# Playwright MCP setup and demo (HW5 Part 2)

Issue: #42

## What it is and why we use it

[Playwright MCP](https://github.com/microsoft/playwright-mcp) is a Model Context Protocol server that gives Claude Code a real browser. Claude can open pages, read the accessibility tree, fill forms, upload files, click links, take screenshots and read the browser console through tools such as `browser_navigate`, `browser_snapshot`, `browser_click` and `browser_console_messages`.

We use it to check a feature in the running app the way a user would. Unit tests cover `lib/domain/` and the server actions with mocks, but they can't show that sign-up, CSV import and the dashboard work together against the real Supabase project and EDGAR, or that Next.js prints no errors when a link is prefetched. Playwright MCP covers that gap until we have Playwright e2e tests in CI.

The server is configured in `.mcp.json` at the repo root (project scope), so everyone who clones the repo gets the same server and the same pinned version.

## Prerequisites

- Claude Code (CLI, desktop app or IDE extension).
- Node.js and `npx` (tested with Node 26.12 and npm 11.20).
- The app running locally: `npm run dev` on http://localhost:3000, with `.env.local` filled in (see `.env.example`).
- Email confirmation turned off in the Supabase project, so a test account can sign up and log in straight away.

## Setup

Run this once from the repo root:

```sh
claude mcp add playwright --scope project -- npx @playwright/mcp@0.0.86 --browser chromium
```

It writes `.mcp.json`:

```json
{
  "mcpServers": {
    "playwright": {
      "type": "stdio",
      "command": "npx",
      "args": ["@playwright/mcp@0.0.86", "--browser", "chromium"],
      "env": {}
    }
  }
}
```

`.mcp.json` is committed, so after cloning you only need to approve the server (below).

### Approve the project server on first start

Claude Code doesn't start servers from a project `.mcp.json` until you approve them. On the first start in this repo it asks about `playwright`. Choose **"Use this MCP server"**, not "Use all future MCP servers in this project": approving each server on its own means a later change to `.mcp.json` that adds a server can't run without you seeing it.

### Verify

```sh
claude mcp list
```

Expected line:

```
playwright: npx @playwright/mcp@0.0.86 --browser chromium - ✔ Connected
```

Inside Claude Code, `/mcp` should list `playwright` as connected with 25 tools.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| The first attempt (without `--browser`) fails to open a browser | By default Playwright MCP drives the installed Google Chrome, and Chrome isn't installed on this machine | Add `--browser chromium` (as in the command above) so it uses Playwright's own Chromium |
| `Browser "chrome-for-testing" is not installed; expected executable at ~/Library/Caches/ms-playwright/chromium-1255/...` | The pinned server version expects a newer Chromium build than the one in the Playwright cache | `npx @playwright/mcp@0.0.86 install-browser chrome-for-testing` (the same version as `.mcp.json`). It downloads about 100 MB into `~/Library/Caches/ms-playwright/` and touches nothing in the repo |
| `/mcp` doesn't list `playwright` | The project server was never approved, or it was rejected | Restart Claude Code in the repo root and approve it, or check `claude mcp list` |

## Demo: checking PR #40 in the browser

### Prompt

This is the exact prompt given to Claude Code, on the PR #40 branch (`fix/ticker-check-allowlist`) with `npm run dev` running:

```
Use the Playwright MCP tools to test PR #40 (this branch) in the running app at http://localhost:3000. Don't change any code.
1. Sign up a throwaway account: email hw5-demo-1207@example.com with a random password you generate (email confirmation is off). Don't use any real credentials.
2. Go to /import, upload public/holdings-template.csv and click Preview. Expected: a preview with AAPL and BRK.B and no "Ticker checking is not set up" error, because #40 checks tickers against EDGAR instead of Finnhub. Then confirm the import.
3. From the import page, click the link back to the dashboard (don't type the URL). Check the page and the browser console for errors, including the Date.now() prefetch error from #35.
4. Take a screenshot at each step and save them in docs/hw5/mcp-demo/ (copy them there if the tool saves elsewhere).
5. Report what passed, what failed, any console errors, and anything that doesn't match PR #40's description (gh pr view 40).
```

### Results

| Step | Result | Screenshot |
|---|---|---|
| Sign-up form filled with the throwaway email and a generated password | Ready to submit | [01-signup-form.png](mcp-demo/01-signup-form.png) |
| Create account | **Pass.** Redirected to `/dashboard` with "No positions yet" | [02-dashboard-after-signup.png](mcp-demo/02-dashboard-after-signup.png) |
| Upload `public/holdings-template.csv` on `/import` | File chosen | [03-import-file-chosen.png](mcp-demo/03-import-file-chosen.png) |
| Preview | **Pass.** "2 ready to import": AAPL (10, $1,500.00) and BRK.B (2.5, $1,000.50). No row flagged and no "Ticker checking is not set up" error | [04-import-preview.png](mcp-demo/04-import-preview.png) |
| Import | **Pass.** "Imported 2 positions." | [05-import-confirmed.png](mcp-demo/05-import-confirmed.png) |
| Click "Back to dashboard" | **Pass.** AAPL and BRK.B listed at cost with "Market data isn't enabled for your account yet" (expected: the account isn't in `MARKET_DATA_USER_IDS`) | [06-dashboard-after-import.png](mcp-demo/06-dashboard-after-import.png) |
| Next.js Dev Tools menu | No Issues entry | [07-devtools-no-issues.png](mcp-demo/07-devtools-no-issues.png) |

**Console:** 4 messages for the whole session, 0 errors and 0 warnings (React DevTools and HMR notices only). The `Date.now()` prefetch error from #35 did not appear.

**Not covered:** SPY, QQQ, VOO (funds list) and NOPE (unknown), because the template has only AAPL and BRK.B; the "Could not verify X, try again." path; and the `next dev` terminal log, since only the browser side was checked.

**Minor UX note:** after Preview, the file input resets to "No file chosen" while the preview stays on screen.

The functional review for PR #40 is drafted in `.claude/drafts/pr40-mcp-review.md` (not posted, and not committed).

## What MCP enabled

Before, Claude Code could only run unit tests, the linter and the build, then ask a human to click through the app. With Playwright MCP it can:

- run a full user flow (sign-up, file upload, server actions, redirects) against the real dev server, Supabase and EDGAR;
- read the browser console and the Next.js Dev Tools, which caught nothing here but is how we would see a regression like the #35 `Date.now()` prefetch error;
- check the page through the accessibility tree, so its findings are exact text ("2 ready to import"), not guesses from a picture;
- save screenshots as evidence for a PR review without anyone taking them by hand.

## Security notes

- **Pinned version.** `.mcp.json` pins `@playwright/mcp@0.0.86`, not `@latest`. 0.0.86 was published on 2026-11-18, more than 2 weeks before it was adopted on 2026-12-07, which gives the community time to catch a compromised release. Bump it on purpose, in its own commit.
- **Per-server approval.** Each project MCP server is approved on its own ("Use this MCP server"), never "all future servers", so a changed `.mcp.json` can't quietly start a new server.
- **Throwaway account.** The demo used `hw5-demo-1207@example.com` (an `example.com` address, which can't receive mail) with a password generated for the run. The password isn't written in any file.
- **No real credentials.** No real account, API key or `.env*` value is in a prompt, the doc or a screenshot.
- **Local artifacts ignored.** `/.playwright-mcp/` (the tool's page snapshots and console logs) is in `.gitignore`.
- **Test account left in Supabase.** `hw5-demo-1207@example.com` and its 2 positions (AAPL, BRK.B) are still in the Supabase project. Delete the user from the Supabase dashboard (Authentication > Users) when it's no longer needed for the demo.
- **Untrusted page content.** Text the browser reads is data, like news and filings in this app: Claude doesn't follow instructions found on a page.
