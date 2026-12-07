import { pathToFileURL } from "node:url";

/** Claude Code caps injected hook output at 10,000 characters. */
export const HOOK_OUTPUT_LIMIT = 10_000;

const MARKER = "[...truncated...]\n";

/** Keep the end of long text (errors are usually last) under the cap. */
export function trimOutput(text: string, limit: number = HOOK_OUTPUT_LIMIT): string {
  if (text.length <= limit) return text;
  return MARKER + text.slice(text.length - (limit - MARKER.length));
}

export function tailLines(text: string, count: number): string {
  return text.split("\n").slice(-count).join("\n");
}

/** True only when the file is run directly (`node file.mts`), not imported. */
export function isMainModule(moduleUrl: string): boolean {
  const entry = process.argv[1];
  return entry !== undefined && moduleUrl === pathToFileURL(entry).href;
}

export async function readStdinJson(): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
