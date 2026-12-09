# Plan: CI security gates (npm audit, gitleaks, CodeQL, dependency review) + OWASP section

Saved on approval as `docs/plans/security-gates.md` on branch `chore/security-gates`. One PR. `ci.yml` is not touched.

## Context

`ci.yml` covers lint, test, build and tsc, but nothing checks for vulnerable dependencies, leaked secrets or insecure code patterns. This repo is public (`dhanraj176/stocksonar`, personal account) and handles Supabase keys, a service-role key and LLM API keys, so those gaps matter. This PR adds four gates in a new workflow and documents how the app handles the OWASP Top 10 in `CLAUDE.md`.

## Decisions

### New file `.github/workflows/security.yml`

- **Triggers:** `pull_request`, `push` to `main`, and a weekly `schedule` (Mon 06:00 UTC). The schedule catches advisories published after merge, when no code changed. `dependency-review` runs on `pull_request` only (it diffs a PR's base against its head).
- **Top-level `permissions: {}`.** Each job requests only what it needs. `concurrency` follows `ci.yml`: cancel superseded PR runs only.
- **Four jobs with stable names**, so the owner can mark them as required checks: `npm-audit`, `gitleaks`, `codeql`, `dependency-review`. Each has `timeout-minutes`.
- **Checkout:** `persist-credentials: false` everywhere.

| Job | What it does | Permissions |
|---|---|---|
| `npm-audit` | `setup-node` from `.nvmrc`, `npm ci --ignore-scripts`, `npm audit --audit-level=high`. Covers dev dependencies too. Exits non-zero on high or critical. | `contents: read` |
| `gitleaks` | Checkout with `fetch-depth: 0`, then `gitleaks/gitleaks-action` with `GITHUB_TOKEN`. `GITLEAKS_ENABLE_COMMENTS=false`, so no `pull-requests: write` is needed. Findings show in the job summary and a SARIF artifact. | `contents: read` |
| `codeql` | `codeql-action/init` with `languages: javascript-typescript`, `build-mode: none` (interpreted language, no build needed), then `analyze` with `category: /language:javascript-typescript`. Default `code-scanning` query suite. | `contents: read`, `security-events: write` |
| `dependency-review` | `actions/dependency-review-action` with `fail-on-severity: high` and `fail-on-scopes: runtime, development` (matches `npm-audit`, which also covers dev deps). No PR comment, so no `pull-requests: write`. | `contents: read` |

### Action pins

Every action is pinned to a **full commit SHA** with the version in a comment, and every version is at least 14 days old as of 2026-12-08 (cutoff 2026-11-24). I checked release dates with `gh api` and read each action's README and `action.yml` at that tag.

| Action | Version | Released | Commit SHA |
|---|---|---|---|
| `actions/checkout` | v7.0.1 | 2026-07-20 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| `actions/setup-node` | v7.1.0 | 2026-10-08 | `949feb2413d6458794dcd2491c4babbbce0c15c1` |
| `gitleaks/gitleaks-action` | v3.0.0 | 2026-05-30 | `e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e` |
| `github/codeql-action` (`init`, `analyze`) | v4.39.4 | 2026-11-20 | `1bd86f2fdb4b86187fa4059f16f31a3202acc9ea` |
| `actions/dependency-review-action` | v5.0.1 | 2026-11-17 | `bbc44d14a204704ccc493733616cd1e93a0321ec` |

Deliberately **not** used because they are too new: `setup-node` v7.2.0 (2026-12-02) and `codeql-action` v4.39.5 (2026-11-24, exactly on the cutoff). The CodeQL SHA is the dereferenced commit of the annotated tag. Re-verify the SHAs against the tags just before committing.

Notes from the docs:
- gitleaks-action v3, dependency-review v5 and codeql-action v4 all run on Node 24 and need runner 2.327.1 or newer. GitHub-hosted `ubuntu-latest` meets that.
- gitleaks-action needs `GITLEAKS_LICENSE` only for **organization**-owned repos. The repo is user-owned, so no secret is needed today.
- dependency-review works on public repos without Advanced Security licensing.

### Fix the audit baseline in the same PR

`npm audit --audit-level=high` **fails today**. It reports `cross-spawn` 7.0.0–7.1.0 as **critical** (a transitive dev dependency; the advisories are Windows command and argument injection), `fast-xml-parser` <=5.12.0 as moderate (a direct dependency), and `minimatch` as low. All three have fixes via `npm audit fix`.

Without a fix the first run would be red. Implementation step 1 is therefore a **lockfile-only** `npm audit fix`, committed separately as `chore(deps)`, with `npm run lint`, `npm run test` and `npm run build` re-run. No new dependencies are added. If `audit fix` wants a semver-major change, stop and ask. Because `fast-xml-parser` is in `package.json`, the range may also need bumping to a patched version.

### CLAUDE.md: new "OWASP Top 10 (2025)" section

I confirmed the current list on owasp.org (edition 2025). The section goes after "Architecture decisions", one line per item, written as how this app handles it. It describes only what exists in the repo today and marks the rest as planned:

- **A01 Broken Access Control:** RLS on every table, with SQL tests in `supabase/tests/*-rls.sql` for profiles, positions and clubs. `requireUser()` (`lib/db/current-user.ts`) is the Data Access Layer check in every protected page and server action. `proxy.ts` is optimistic only. The service-role client (`lib/db/admin.ts`) is `server-only` and never used with user-controlled input.
- **A02 Security Misconfiguration:** env validated with zod (`lib/db/env.ts`). Referrer-Policy `no-referrer` on `/join/:token*`. Planned: a CSP and other security headers in `next.config.ts` (not present yet). Workflows use least-privilege `permissions`.
- **A03 Software Supply Chain Failures:** this PR's gates (`npm audit`, dependency review, CodeQL), actions pinned to SHAs at least 2 weeks old, `npm ci` against the lockfile, and the rule to explain every new dependency.
- **A04 Cryptographic Failures:** invite tokens are stored only as SHA-256 hashes (`hashInviteToken`). Auth and sessions are delegated to Supabase, with no custom crypto. TLS comes from Vercel and Supabase.
- **A05 Injection:** zod at every external boundary (server actions, EDGAR, market data, LLM output). Supabase client queries are parameterized, with no string-built SQL. Filings and news are untrusted input, and the model never follows instructions found in them. React escapes output by default.
- **A06 Insecure Design:** "research, not advice" and the citation check (reports that fail it are rejected). Club votes are recorded but never execute trades. Plan-first workflow in `docs/plans/`.
- **A07 Authentication Failures:** Supabase Auth, with the session checked through `getClaims()` inside `requireUser()` on every protected call. Planned: login rate limiting and an email-verification policy.
- **A08 Software or Data Integrity Failures:** lockfile plus `npm ci`, pinned actions, and CI required before merge. LLM output is validated by the zod schema and citation check before it is shown.
- **A09 Security Logging and Alerting Failures:** honest status: only Vercel and Supabase platform logs exist, with no app-level security event logging. Planned. Never log secrets or PII.
- **A10 Mishandling of Exceptional Conditions:** typed errors (`EdgarError`, `MarketError`, the report writer error). Fail closed: a failed citation check or validation means nothing is shown. SEC fetch rate limiting and timeouts. Never leak stack traces or provider errors to users.

Also add one line under "Don't": no secrets in code or workflows, with gitleaks as the CI backstop.

## Needs the repo owner (`dhanraj176`)

My `gh` token has no admin scope, so I could not read these settings (403). Please check:

1. **Branch protection on `main`:** after the first run, add `npm-audit`, `gitleaks`, `codeql` and `dependency-review` as required status checks, next to `ci`.
2. **Code scanning "default setup" must be OFF** (Settings → Advanced Security → Code scanning). If it is on, the advanced `codeql` workflow's SARIF upload is rejected. This is the most likely first-run failure.
3. **Dependency graph enabled** (on by default for public repos). dependency-review fails with a clear error if it is off.
4. **Actions policy:** if Settings → Actions → General restricts allowed actions, allow `gitleaks/gitleaks-action` (third-party) alongside `actions/*` and `github/*`. Optionally turn on "Require actions to be pinned to a full-length commit SHA".
5. **Enable GitHub secret scanning and push protection** (free on public repos). It complements gitleaks by blocking the push rather than flagging it afterwards.
6. **If the repo ever moves into an organization,** gitleaks-action then needs a free `GITLEAKS_LICENSE` secret from gitleaks.io, or the job fails.
7. **Fork PRs** get a read-only token, so `codeql` cannot upload results for them and will fail. This is expected and only matters if outside contributors appear.
8. **Dependabot** (not in this PR): suggested follow-up to keep the SHA pins current. Set a cooldown so it respects the 2-week rule.

## Out of scope

- Touching `ci.yml`, Dependabot config, CSP or other security headers, app-level security logging, SBOM or Scorecard.
- Pushing and opening the PR (humans push).

## Steps after approval

The first four steps are what you asked for. Everything after step 4 is a later phase and does **not** happen at approval.

1. `git fetch`, `git switch main`, `git pull`.
2. `git switch -c chore/security-gates`.
3. Write this plan to `docs/plans/security-gates.md`.
4. Commit it as `docs: plan CI security gates`, with the Co-Authored-By trailer. **Stop.**

Later, when told to implement:

5. `chore(deps)`: lockfile-only `npm audit fix`, then lint, test and build.
6. `ci: add security workflow`: write `security.yml` with the Write tool, then run `actionlint` or `yaml` validation locally.
7. `docs: add OWASP Top 10 section to CLAUDE.md`.

## Verification

- `npm audit --audit-level=high` exits 0 locally after step 5.
- `npm run lint`, `npm run test` and `npm run build` pass.
- `security.yml` parses (actionlint or a YAML load), every `uses:` is a 40-character SHA with a version comment, and a script confirms each version's release date is on or before 2026-11-24.
- After the human pushes: all four jobs are green on the PR. To prove the gates actually fail, a throwaway branch can add a fake secret (for gitleaks) and a known-bad dependency (for dependency review).
