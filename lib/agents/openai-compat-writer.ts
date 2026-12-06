import { z } from "zod";
import { type FetchLike, httpError, isTimeout, readCompletion, readTokens } from "./openai-compat-shared";
import { reportSchema } from "./report-pipeline";
import { buildReportPrompt } from "./report-prompt";
import { logReportUsage, trackUsage, type UsageLogger, type UsageTokens } from "./report-usage";
import type { ReportWriter } from "./report-writer";
import { ReportWriterError } from "./report-writer-error";

export type { FetchLike };

export type OpenAiCompatWriterDeps = {
  /** e.g. https://generativelanguage.googleapis.com/v1beta/openai/ */
  baseUrl: string;
  apiKey: string;
  model: string;
  fetch?: FetchLike;
  /** The provider name for the usage log. */
  provider?: string;
  /** Milliseconds, for latency. */
  now?: () => number;
  log?: UsageLogger;
};

/** 10 claims of under 40 words need roughly 600-900 tokens; the rest is headroom for low-effort reasoning. */
const MAX_TOKENS = 2048;
const TIMEOUT_MS = 60_000;

/** Only the JSON schema is sent. The pipeline's reportSchema checks the answer, in one place. */
const REPORT_JSON_SCHEMA = (() => {
  const { $schema, ...schema } = z.toJSONSchema(reportSchema);
  void $schema;
  return schema;
})();

/**
 * A report writer for any OpenAI-compatible chat completions endpoint (Gemini's by default).
 * Plain fetch, no SDK and no retries: a quota or unavailable error should fall back at once, not spend more quota.
 */
export function createOpenAiCompatWriter(deps: OpenAiCompatWriterDeps): ReportWriter {
  const fetch = deps.fetch ?? globalThis.fetch;
  const url = `${deps.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const usage = {
    provider: deps.provider ?? "openai-compat",
    model: deps.model,
    now: deps.now ?? (() => performance.now()),
    log: deps.log ?? logReportUsage,
  };

  return async (ticker, sources) => {
    const prompt = buildReportPrompt(ticker, sources);
    return trackUsage(usage, (setTokens) =>
      send(setTokens).catch((error: unknown) => {
        throw asUnavailable(error);
      }),
    );

    async function send(setTokens: (tokens: UsageTokens) => void): Promise<unknown> {
      const response = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${deps.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: deps.model,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          response_format: { type: "json_schema", json_schema: { name: "report", strict: true, schema: REPORT_JSON_SCHEMA } },
          max_tokens: MAX_TOKENS,
          // Gemini 3+ can't turn reasoning off, and 3.8 Flash rejects "minimal" (HTTP 400), so low is the
          // cheapest level. temperature is ignored there, so it's not sent.
          reasoning_effort: "low",
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw await httpError(response, deps.apiKey);

      // A body that isn't JSON is an api error below, but a timeout while it arrives is not.
      const body: unknown = await response.json().catch((error: unknown) => {
        if (isTimeout(error)) throw error;
        return undefined;
      });
      setTokens(readTokens(body));
      return readAnswer(body, response.status);
    }
  };
}

/**
 * Returns the answer as untrusted data for the pipeline to check. Text that isn't JSON is
 * returned as is, so the pipeline rejects it as malformed-report with the rest.
 */
function readAnswer(body: unknown, status: number): unknown {
  const { content: text, refusal, finishReason } = readCompletion(body, status);
  if (finishReason === "content_filter") {
    throw new ReportWriterError("refusal", "The provider's content filter stopped the report.", { category: "content_filter" });
  }
  if (refusal) {
    throw new ReportWriterError("refusal", "The model declined to write the report.", { category: null });
  }
  if (finishReason === "length") {
    throw new ReportWriterError("truncated", "The report was cut off (length).");
  }

  if (text === null || text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** A timeout is temporary, like HTTP 503: the app falls back. Other errors pass through unchanged. */
function asUnavailable(error: unknown): unknown {
  if (!isTimeout(error)) return error;
  return new ReportWriterError("unavailable", `The provider didn't answer within ${TIMEOUT_MS / 1000} s.`, { cause: error });
}

