import type { ReportPrompt } from "./report-prompt";
import type { UsageEvent } from "./report-usage";

/**
 * One structured-output model call, whatever the agent: the prompt, the JSON schema the answer
 * must match (in the provider's own form), its name, and the usage event to log.
 */
export type ModelTask = {
  prompt: ReportPrompt;
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  event: UsageEvent;
  /** What the call writes, for error messages: "report", "challenges" or "thesis check". */
  label: "report" | "challenges" | "thesis check";
};

/** Sends one task and returns the answer as untrusted data for the caller to parse. */
export type ModelCall = (task: ModelTask) => Promise<unknown>;

export function cutOffMessage(label: ModelTask["label"], reason: string): string {
  return `The ${label} ${label === "challenges" ? "were" : "was"} cut off (${reason}).`;
}
