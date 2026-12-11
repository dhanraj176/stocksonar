import { EdgarError } from "@/lib/data/edgar-error";
import type { PipelineError } from "./report-pipeline";
import type { ReviewError } from "./devils-advocate";
import { ReportWriterError } from "./report-writer-error";

export const REPORT_FAILURE_CODES = ["not-found", "rejected", "busy", "sec-unavailable", "failed"] as const;

export type ReportFailureCode = (typeof REPORT_FAILURE_CODES)[number];

const DIGEST_PREFIX = "stocksonar-report:";

/**
 * Why a report couldn't be shown, thrown from inside the report cache. Next hands a cached
 * function's error back as a new object, without its class and, in production, without its
 * message, but it keeps a digest the error already has. So the code travels in `digest`, and
 * the message is the code alone. The original error is the cause, for the server log.
 */
export class ReportFailure extends Error {
  readonly code: ReportFailureCode;
  readonly digest: string;

  constructor(code: ReportFailureCode, options: { cause?: unknown } = {}) {
    super(code, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ReportFailure";
    this.code = code;
    this.digest = `${DIGEST_PREFIX}${code}`;
  }
}

/** The code for an error thrown while building a report, inside the cache. */
export function failureCodeOf(error: unknown): ReportFailureCode {
  if (error instanceof ReportFailure) return error.code;
  if (error instanceof ReportWriterError) {
    return error.kind === "quota" || error.kind === "unavailable" ? "busy" : "failed";
  }
  // A config error (no SEC_USER_AGENT) is ours, not EDGAR being down.
  if (error instanceof EdgarError) return error.kind === "config" ? "failed" : "sec-unavailable";
  return "failed";
}

/** The code for a rejected report: not-found when EDGAR had nothing, otherwise rejected. */
export function rejectionCode(errors: readonly (PipelineError | ReviewError)[]): ReportFailureCode {
  return errors.some((error) => "reason" in error && error.reason === "nothing-fetched") ? "not-found" : "rejected";
}

/**
 * The code an error carries in its digest, as the caller of the cache sees it. Anything without
 * a known code is "failed". Reads only the digest, never the message.
 */
export function readFailureCode(error: unknown): ReportFailureCode {
  if (typeof error !== "object" || error === null || !("digest" in error)) return "failed";
  const { digest } = error;
  if (typeof digest !== "string" || !digest.startsWith(DIGEST_PREFIX)) return "failed";
  const code = digest.slice(DIGEST_PREFIX.length);
  return isFailureCode(code) ? code : "failed";
}

function isFailureCode(value: string): value is ReportFailureCode {
  return (REPORT_FAILURE_CODES as readonly string[]).includes(value);
}
