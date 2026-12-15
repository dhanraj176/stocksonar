import "server-only";
import { getAnthropicClient, REPORT_MODEL } from "./claude";
import type { ChallengeWriter } from "./devils-advocate";
import { getGeminiConfig } from "./gemini";
import {
  createOpenAiCompatChallengeWriter,
  createOpenAiCompatThesisWriter,
  createOpenAiCompatWriter,
} from "./openai-compat-writer";
import {
  createClaudeChallengeWriter,
  createClaudeThesisWriter,
  createReportWriter,
  getClaudeReportWriter,
  type ReportWriter,
} from "./report-writer";
import { ReportWriterError } from "./report-writer-error";
import type { ThesisWriter } from "./thesis-check";

export type ReportProvider = "gemini" | "claude";

export type AgentWriters = { writeReport: ReportWriter; writeChallenges: ChallengeWriter };

/**
 * The report writer the app uses. REPORT_PROVIDER picks it on each call: gemini (the default,
 * paid from Google's developer credits) or claude. Switching needs only env changes.
 */
export function getReportWriter(): ReportWriter {
  return async (ticker, sources) => {
    if (readProvider() === "claude") return getClaudeReportWriter()(ticker, sources);
    const config = getGeminiConfig();
    return createOpenAiCompatWriter({ ...config, provider: "gemini" })(ticker, sources);
  };
}

/** The devil's-advocate writer, picked from REPORT_PROVIDER on each call like getReportWriter. */
export function getChallengeWriter(): ChallengeWriter {
  return async (ticker, report, sources) => {
    const { provider, model } = checkReportProvider();
    return getAgentWriters(provider, model).writeChallenges(ticker, report, sources);
  };
}

/**
 * Both writers for an explicit provider and model, never from REPORT_PROVIDER or GEMINI_MODEL, so
 * a cache keyed on (provider, model) runs exactly that model. Keys and the Gemini base URL still
 * come from env, read on each call.
 */
export function getAgentWriters(provider: ReportProvider, model: string): AgentWriters {
  if (provider === "claude") {
    return {
      writeReport: async (ticker, sources) =>
        createReportWriter({ client: getAnthropicClient(), model })(ticker, sources),
      writeChallenges: async (ticker, report, sources) =>
        createClaudeChallengeWriter({ client: getAnthropicClient(), model })(ticker, report, sources),
    };
  }
  if (provider === "gemini") {
    const gemini = () => ({ ...getGeminiConfig(), model, provider: "gemini" });
    return {
      writeReport: async (ticker, sources) => createOpenAiCompatWriter(gemini())(ticker, sources),
      writeChallenges: async (ticker, report, sources) =>
        createOpenAiCompatChallengeWriter(gemini())(ticker, report, sources),
    };
  }
  throw new ReportWriterError("config", "The report provider must be gemini or claude.");
}

/**
 * The thesis-check writer for an explicit provider and model, like getAgentWriters (a separate
 * function, so AgentWriters and its fakes don't change). Keys still come from env, on each call.
 */
export function getThesisWriter(provider: ReportProvider, model: string): ThesisWriter {
  if (provider === "claude") {
    return async (ticker, thesis, sources) =>
      createClaudeThesisWriter({ client: getAnthropicClient(), model })(ticker, thesis, sources);
  }
  if (provider === "gemini") {
    return async (ticker, thesis, sources) =>
      createOpenAiCompatThesisWriter({ ...getGeminiConfig(), model, provider: "gemini" })(ticker, thesis, sources);
  }
  throw new ReportWriterError("config", "The report provider must be gemini or claude.");
}

/** Names the provider and model, or throws a config error, without sending anything. */
export function checkReportProvider(): { provider: ReportProvider; model: string } {
  if (readProvider() === "claude") {
    getAnthropicClient();
    return { provider: "claude", model: REPORT_MODEL };
  }
  return { provider: "gemini", model: getGeminiConfig().model };
}

function readProvider(): ReportProvider {
  const value = process.env.REPORT_PROVIDER?.trim().toLowerCase() || "gemini";
  if (value === "gemini" || value === "claude") return value;
  // The value isn't secret, but it's still not echoed.
  throw new ReportWriterError("config", "REPORT_PROVIDER must be gemini or claude (or unset for gemini).");
}
