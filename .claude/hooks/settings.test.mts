import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const projectDir = path.resolve(import.meta.dirname, "..", "..");

type HookCommand = { type: string; command: string; args?: string[]; timeout?: number };
type HookGroup = { matcher?: string; hooks: HookCommand[] };
type Settings = {
  permissions: unknown;
  hooks: Record<string, HookGroup[]>;
};

const settings = JSON.parse(
  readFileSync(path.join(projectDir, ".claude", "settings.json"), "utf8"),
) as Settings;

const EXPECTED_PERMISSIONS = {
  allow: [
    "Bash(npm run test *)",
    "Bash(npm run lint *)",
    "Bash(npm run build)",
    "Bash(git add *)",
    "Bash(git commit *)",
  ],
  ask: ["Bash(npm install *)", "Edit(./package.json)"],
  deny: [
    "Read(./.env)",
    "Read(./.env.local)",
    "Read(./.env.*.local)",
    "Read(./.env.development)",
    "Read(./.env.production)",
    "Read(./.env.test)",
    "Bash(git push *)",
    "Bash(rm -rf *)",
  ],
};

const EXPECTED_HOOKS = [
  { event: "PostToolUse", matcher: "Edit|Write", script: "lint-edited-file.mts", maxTimeout: 30 },
  { event: "Stop", matcher: undefined, script: "test-on-stop.mts", maxTimeout: 120 },
  { event: "PreToolUse", matcher: "Bash", script: "block-env-reads.mts", maxTimeout: 10 },
];

describe(".claude/settings.json", () => {
  it("keeps the existing permissions block unchanged", () => {
    expect(settings.permissions).toEqual(EXPECTED_PERMISSIONS);
  });

  it.each(EXPECTED_HOOKS)("registers $script on $event", ({ event, matcher, script, maxTimeout }) => {
    const group = settings.hooks[event]?.find((g) => g.hooks.some((h) => h.args?.[0]?.endsWith(`/${script}`)));
    expect(group, `no ${event} hook for ${script}`).toBeDefined();
    expect(group?.matcher).toBe(matcher);

    const hook = group?.hooks.find((h) => h.args?.[0]?.endsWith(`/${script}`));
    expect(hook?.type).toBe("command");
    expect(hook?.command).toBe("node");
    expect(hook?.args).toEqual([`\${CLAUDE_PROJECT_DIR}/.claude/hooks/${script}`]);
    expect(hook?.timeout).toBeGreaterThan(0);
    expect(hook?.timeout).toBeLessThanOrEqual(maxTimeout);
  });

  it("points every hook at a script that exists", () => {
    for (const groups of Object.values(settings.hooks)) {
      for (const group of groups) {
        for (const hook of group.hooks) {
          const script = (hook.args?.[0] ?? "").replace("${CLAUDE_PROJECT_DIR}", projectDir);
          expect(existsSync(script), script).toBe(true);
        }
      }
    }
  });
});
