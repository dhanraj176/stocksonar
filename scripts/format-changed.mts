// Runs Prettier on the files this branch changes, never the whole repo (#66).
//   npm run format:changed                                   writes, against origin/main
//   node scripts/format-changed.mts --check --base origin/x  checks only (CI)
// "Changed" means added, copied, modified or renamed since the merge base with the base ref:
// committed, uncommitted and untracked files. Prettier still skips anything in .prettierignore
// and .gitignore, even when it is named explicitly.
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { isMainModule } from "../.claude/hooks/hook-io.mts";

export type FormatArgs = { mode: "write" | "check"; base: string };

const FORMATTABLE = /\.(ts|tsx|mts|js|mjs|json|css|md|yml)$/;
// Keeps each Prettier command line well under the Windows length limit.
const BATCH_SIZE = 100;

/** The paths Prettier should see: formattable extensions only, trimmed, unique and sorted. */
export function selectFormattable(paths: readonly string[]): string[] {
  const kept = new Set<string>();
  for (const raw of paths) {
    const path = raw.trim();
    if (path !== "" && FORMATTABLE.test(path)) kept.add(path);
  }
  return [...kept].sort();
}

export function parseFormatArgs(argv: readonly string[]): FormatArgs {
  const args: FormatArgs = { mode: "write", base: "origin/main" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      args.mode = "check";
    } else if (arg === "--base") {
      const base = argv[i + 1];
      if (base === undefined || base.startsWith("-")) {
        throw new Error("--base needs a git ref, e.g. --base origin/main");
      }
      args.base = base;
      i++;
    } else {
      throw new Error(`Unknown argument: ${arg}. Use --check and --base <ref>.`);
    }
  }
  return args;
}

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" });
}

function changedPaths(base: string): string[] {
  const mergeBase = git(["merge-base", base, "HEAD"]).trim();
  // Merge base against the working tree: committed and uncommitted changes, without main's newer commits.
  const tracked = git(["diff", "--name-only", "--diff-filter=ACMR", "-z", mergeBase]);
  const untracked = git(["ls-files", "--others", "--exclude-standard", "-z"]);
  return `${tracked}\0${untracked}`.split("\0");
}

function main(): void {
  const { mode, base } = parseFormatArgs(process.argv.slice(2));
  const files = selectFormattable(changedPaths(base));
  if (files.length === 0) {
    console.log(`format-changed: no formattable files changed against ${base}.`);
    return;
  }
  console.log(
    `format-changed: ${mode === "check" ? "checking" : "formatting"} ${files.length} file(s) against ${base}.`,
  );
  const prettier = createRequire(import.meta.url).resolve("prettier/bin/prettier.cjs");
  let failed = false;
  for (let i = 0; i < files.length; i += BATCH_SIZE) {
    const batch = files.slice(i, i + BATCH_SIZE);
    const result = spawnSync(
      process.execPath,
      [prettier, `--${mode}`, "--ignore-unknown", "--no-error-on-unmatched-pattern", "--", ...batch],
      { stdio: "inherit" },
    );
    if (result.status !== 0) failed = true;
  }
  if (failed) {
    if (mode === "check") console.error("format-changed: run `npm run format:changed` and commit the result.");
    process.exitCode = 1;
  }
}

if (isMainModule(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`format-changed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
