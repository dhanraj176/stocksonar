import type { ReportSource } from "./report-prompt";

/** Caps keep prompts small and cheap. Counted in code points, before escaping. */
const MAX_SOURCE_CONTENT_CHARS = 4000;
const MAX_SOURCE_TITLE_CHARS = 200;

/** Every value is escaped, so source text can't close its tag, add a <source> or leave <sources>. */
export function sourceBlock(source: ReportSource): string {
  const title = source.title === undefined ? undefined : cap(source.title, MAX_SOURCE_TITLE_CHARS);
  const content = source.content === undefined ? undefined : cap(source.content, MAX_SOURCE_CONTENT_CHARS);
  const truncated = Boolean(title?.cut || content?.cut);

  const lines = [`<source id="${escapeXml(source.id)}" url="${escapeXml(source.url)}"${truncated ? ' truncated="true"' : ""}>`];
  if (title) lines.push(`<title>${escapeXml(title.text)}</title>`);
  if (content) {
    const marker = content.cut ? `\n[truncated: showing ${MAX_SOURCE_CONTENT_CHARS} of ${content.length} characters]` : "";
    lines.push(`<content>${escapeXml(content.text)}${marker}</content>`);
  }
  lines.push("</source>");
  return lines.join("\n");
}

/** Cuts by code point, so a surrogate pair (an emoji) is never split. */
export function cap(text: string, max: number): { text: string; length: number; cut: boolean } {
  const chars = Array.from(text);
  return chars.length > max
    ? { text: chars.slice(0, max).join(""), length: chars.length, cut: true }
    : { text, length: chars.length, cut: false };
}

const XML_ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => XML_ENTITIES[char]);
}
