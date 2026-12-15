import { z } from "zod";
import type { UsageTokens } from "./report-usage";
import { ReportWriterError } from "./report-writer-error";

/** The part of fetch the writer uses. The global fetch satisfies it. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Loose on purpose: Gemini's exact fields aren't documented, so only what the writer reads is checked. */
const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
});

const usageSchema = z.object({
  usage: z.object({
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    completion_tokens_details: z.object({ reasoning_tokens: z.number().nullish() }).nullish(),
  }),
});

export function readTokens(body: unknown): UsageTokens {
  const parsed = usageSchema.safeParse(body);
  if (!parsed.success) return { inputTokens: null, outputTokens: null, reasoningTokens: null };
  const { usage } = parsed.data;
  return {
    inputTokens: usage.prompt_tokens,
    outputTokens: usage.completion_tokens,
    reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? null,
  };
}

/** What the writers read from a chat completion: the text, a refusal, and why it stopped. */
export type Completion = {
  content: string | null | undefined;
  refusal: string | null | undefined;
  finishReason: string | null | undefined;
};

/** Checks the envelope only. What the text means is up to the caller. */
export function readCompletion(body: unknown, status: number): Completion {
  const parsed = completionSchema.safeParse(body);
  if (!parsed.success) {
    throw new ReportWriterError("api", "The provider sent an unexpected response shape.", { status });
  }
  const [{ message, finish_reason: finishReason }] = parsed.data.choices;
  return { content: message.content, refusal: message.refusal, finishReason };
}

/** AbortSignal.timeout rejects with a DOMException named TimeoutError, during fetch or the body read. */
export function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

/** 429 is a rate or quota limit; 402 means prepaid credits are used up. */
const QUOTA_STATUSES = new Set([429, 402]);
/** Temporary overload ("high demand"). Like quota, the app falls back rather than retrying. */
const UNAVAILABLE_STATUS = 503;
const MAX_DETAIL_CHARS = 200;

/** Google's errors come as {error:{message}} or [{error:{message}}]. Anything else gives no detail. */
const errorBodySchema = z.union([
  z.object({ error: z.object({ message: z.string() }) }),
  z.tuple([z.object({ error: z.object({ message: z.string() }) })], z.unknown()),
]);

/** Decided by status alone. The provider's message is untrusted: capped, stripped of control characters, key redacted. */
export async function httpError(response: Response, apiKey: string): Promise<ReportWriterError> {
  const body = errorBodySchema.safeParse(await response.json().catch(() => undefined));
  const message = body.success ? (Array.isArray(body.data) ? body.data[0] : body.data).error.message : "";
  const detail = Array.from(
    (apiKey ? message.replaceAll(apiKey, "[redacted]") : message).replace(/[\u0000-\u001f\u007f-\u009f]/g, ""),
  )
    .slice(0, MAX_DETAIL_CHARS)
    .join("");
  const suffix = detail ? `: ${detail}` : ".";

  if (response.status === UNAVAILABLE_STATUS) {
    return new ReportWriterError("unavailable", `The provider is temporarily unavailable (HTTP 503)${suffix}`, {
      status: 503,
    });
  }
  if (QUOTA_STATUSES.has(response.status)) {
    return new ReportWriterError(
      "quota",
      `The provider's quota or rate limit was hit (HTTP ${response.status})${suffix}`,
      {
        status: response.status,
      },
    );
  }
  return new ReportWriterError("api", `The provider returned HTTP ${response.status}${suffix}`, {
    status: response.status,
  });
}

/** Gemini rejects maxItems and maxLength in a strict schema (HTTP 400, "too many states"). */
const UNSUPPORTED_KEYS = new Set(["maxItems", "maxLength"]);

/**
 * A JSON schema without maxItems and maxLength, at any depth, for Gemini's strict mode. The
 * caller's zod schema still enforces those limits on the answer, in one place.
 */
export function withoutLengthLimits(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withoutLengthLimits);
  if (node === null || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED_KEYS.has(key))
      .map(([key, value]) => [key, withoutLengthLimits(value)]),
  );
}
