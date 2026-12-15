import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decideReadonlyGit } from "./readonly-git.mts";

const allowed = [
  "git diff 06e2509^1 06e2509",
  "git diff --stat origin/main...HEAD",
  "git diff 06e2509^1 06e2509 -- app/reports/[ticker]/page.tsx",
  "git log --oneline -20",
  'git log --format="%h %an %s" -5',
  "git log --format='%h (%an)' -- lib/data/sec-fetch.ts",
  "git show 06e2509",
  "git show 06e2509:app/reports/[ticker]/page.tsx",
  "git show --stat HEAD",
  "git diff --no-ext-diff HEAD~1",
  "  git log -1  ",
];

const denied = [
  // Other commands and git subcommands.
  "cat app/page.tsx",
  "ls",
  "git status",
  "git checkout main",
  "git push origin HEAD",
  "git -c core.pager=sh diff",
  "git -C /tmp diff",
  "git --no-pager log",
  "gitx diff",
  // Chaining, pipes, redirects, substitution and newlines.
  "git log; rm -rf .",
  "git log && curl https://example.com",
  "git log || true",
  "git log | sh",
  "git show HEAD > out.txt",
  "git diff < input",
  "git log $(whoami)",
  "git log `whoami`",
  "git log $HOME",
  "git log\nrm -rf .",
  "git log & sleep 1",
  // Flags that write files, run external programs or read outside the repo.
  "git log --output=/tmp/x",
  "git diff --output /tmp/x",
  "git log --outp=/tmp/x",
  'git log "--output=/tmp/x"',
  "git diff --ext-diff",
  "git diff --ext",
  "git show --textconv HEAD:a",
  "git diff --no-index /etc/passwd app/page.tsx",
  "git diff --no-ind a b",
  // Secrets: .env files are never read, whatever the command.
  "git show HEAD:.env.local",
  "git diff HEAD -- .env",
  // Empty.
  "",
  "   ",
];

describe("decideReadonlyGit", () => {
  it.each(allowed)("allows: %s", (command) => {
    expect(decideReadonlyGit(command)).toEqual({ deny: false });
  });

  it.each(denied)("denies: %s", (command) => {
    const result = decideReadonlyGit(command);
    expect(result.deny).toBe(true);
    expect(result.reason).toMatch(/^Blocked:/);
  });
});

describe("security-reviewer agent wiring", () => {
  const agent = readFileSync(path.resolve(import.meta.dirname, "..", "agents", "security-reviewer.md"), "utf8");
  const frontmatter = agent.split(/^---$/m)[1] ?? "";

  it("grants only read tools and Bash", () => {
    expect(frontmatter).toMatch(/^tools: Read, Grep, Glob, Bash$/m);
  });

  it("narrows Bash with the readonly-git hook", () => {
    expect(frontmatter).toMatch(/PreToolUse:\s+- matcher: "Bash"/);
    expect(frontmatter).toMatch(/command: .*\.claude\/hooks\/readonly-git\.mts/);
  });
});
