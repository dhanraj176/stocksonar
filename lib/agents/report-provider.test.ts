import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_MODEL } from "./claude";
import { GEMINI_DEFAULT_MODEL } from "./gemini";
import type { ReportSource } from "./report-prompt";
// Imported once per file, not re-imported per test after vi.resetModules(). A reset makes every
// test reload about 14 modules through the main Vitest process, inside its 5 s timeout. Under the
// full parallel suite on slower machines that timed tests out at random (#27). No reset is needed:
// the provider reads env on every call, and the Claude client is rebuilt when the key changes.
import { checkReportProvider, getAgentWriters, getChallengeWriter, getReportWriter, type ReportProvider } from "./report-provider";
import { ReportWriterError } from "./report-writer-error";

vi.mock("server-only", () => ({}));

const tenK: ReportSource = {
  id: "edgar:0000320193-26-000026",
  url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm",
  content: "Net sales rose 6% year over year.",
};
const validReport = { bull: [{ text: "Net sales rose 6%.", sourceIds: [tenK.id] }], bear: [{ text: "Thin.", sourceIds: [tenK.id] }] };

const fetchMock = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>();

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

const geminiAnswer = () =>
  json({ choices: [{ message: { content: JSON.stringify(validReport) }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });

const claudeAnswer = () =>
  json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: REPORT_MODEL,
    content: [{ type: "text", text: JSON.stringify(validReport) }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  });

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => {
    throw new Error("Unit tests must not use the network");
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubEnv("REPORT_PROVIDER", undefined);
  vi.stubEnv("GEMINI_API_KEY", "gemini-test-key");
  vi.stubEnv("GEMINI_MODEL", undefined);
  vi.stubEnv("GEMINI_BASE_URL", undefined);
  vi.stubEnv("ANTHROPIC_API_KEY", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getReportWriter", () => {
  it("imports and returns a writer with no env set", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);

    expect(() => getReportWriter()).not.toThrow();
  });

  it.each([
    ["unset", undefined],
    ["blank", "  "],
    ["gemini", "gemini"],
    ["Gemini, with spaces", " Gemini "],
  ])("sends the report to Gemini when REPORT_PROVIDER is %s", async (_label, value) => {
    vi.stubEnv("REPORT_PROVIDER", value);
    fetchMock.mockImplementation(async () => geminiAnswer());

    await expect(getReportWriter()("AAPL", [tenK])).resolves.toEqual(validReport);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer gemini-test-key");
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: GEMINI_DEFAULT_MODEL });
  });

  it("logs usage under the gemini provider", async () => {
    fetchMock.mockImplementation(async () => geminiAnswer());
    const info = vi.mocked(console.info);

    await getReportWriter()("AAPL", [tenK]);

    expect(JSON.parse(String(info.mock.calls[0][0]))).toMatchObject({ provider: "gemini", model: GEMINI_DEFAULT_MODEL });
  });

  it("sends the report to Claude when REPORT_PROVIDER is claude", async () => {
    vi.stubEnv("REPORT_PROVIDER", "claude");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");
    fetchMock.mockImplementation(async () => claudeAnswer());

    await expect(getReportWriter()("AAPL", [tenK])).resolves.toEqual(validReport);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.anthropic.com/v1/messages");
  });

  it("rejects with a config error naming REPORT_PROVIDER for an unknown provider, sending nothing", async () => {
    vi.stubEnv("REPORT_PROVIDER", "openai");

    const error = await getReportWriter()("AAPL", [tenK]).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReportWriterError);
    expect(error).toMatchObject({ kind: "config" });
    expect((error as Error).message).toContain("REPORT_PROVIDER");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects with a config error when Gemini has no key, sending nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);

    const error = await getReportWriter()("AAPL", [tenK]).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReportWriterError);
    expect(error).toMatchObject({ kind: "config" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads env on each call, so switching needs no restart of the module", async () => {
    fetchMock.mockImplementation(async () => geminiAnswer());
    const write = getReportWriter();

    vi.stubEnv("GEMINI_MODEL", "gemini-3.8-flash");
    await write("AAPL", [tenK]);

    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ model: "gemini-3.8-flash" });
  });
});

describe("checkReportProvider", () => {
  it("names the Gemini provider and model by default", async () => {
    expect(checkReportProvider()).toEqual({ provider: "gemini", model: GEMINI_DEFAULT_MODEL });
  });

  it("names Claude and its model when chosen", async () => {
    vi.stubEnv("REPORT_PROVIDER", "claude");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");

    expect(checkReportProvider()).toEqual({ provider: "claude", model: REPORT_MODEL });
  });

  it.each([
    ["Gemini has no key", { GEMINI_API_KEY: undefined }],
    ["Claude has no key", { REPORT_PROVIDER: "claude" }],
    ["the provider is unknown", { REPORT_PROVIDER: "llama" }],
  ])("throws a config error, sending nothing, when %s", async (_label, env: Record<string, string | undefined>) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);

    expect(() => checkReportProvider()).toThrow(ReportWriterError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

const challenges = { challenges: [{ target: { section: "bear", claim: 1 }, text: "Thin evidence.", sourceIds: [tenK.id] }] };

const geminiChallenges = () =>
  json({ choices: [{ message: { content: JSON.stringify(challenges) }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } });

function claudeText(answer: unknown): Response {
  return json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: REPORT_MODEL,
    content: [{ type: "text", text: JSON.stringify(answer) }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  });
}

/** The body of each request sent, in order. */
function sentBodies(): Record<string, unknown>[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

/** The usage lines logged, in order. */
function usageLines(): Record<string, unknown>[] {
  return vi.mocked(console.info).mock.calls.map(([line]) => JSON.parse(String(line)));
}

describe("getChallengeWriter", () => {
  it("sends the challenges to Gemini by default and logs challenge-usage", async () => {
    fetchMock.mockImplementation(async () => geminiChallenges());

    await expect(getChallengeWriter()("AAPL", validReport, [tenK])).resolves.toEqual(challenges);

    expect(String(fetchMock.mock.calls[0][0])).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(sentBodies()[0]).toMatchObject({ model: GEMINI_DEFAULT_MODEL, response_format: { json_schema: { name: "challenges" } } });
    expect(usageLines()).toEqual([expect.objectContaining({ event: "challenge-usage", provider: "gemini" })]);
  });

  it("sends the challenges to Claude when REPORT_PROVIDER is claude", async () => {
    vi.stubEnv("REPORT_PROVIDER", "claude");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");
    fetchMock.mockImplementation(async () => claudeText(challenges));

    await expect(getChallengeWriter()("AAPL", validReport, [tenK])).resolves.toEqual(challenges);

    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.anthropic.com/v1/messages");
  });

  it("rejects with a config error for an unknown provider, sending nothing", async () => {
    vi.stubEnv("REPORT_PROVIDER", "openai");

    const error = await getChallengeWriter()("AAPL", validReport, [tenK]).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReportWriterError);
    expect(error).toMatchObject({ kind: "config" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("getAgentWriters", () => {
  it("runs both Gemini calls on the model it is given, whatever REPORT_PROVIDER and GEMINI_MODEL say", async () => {
    vi.stubEnv("REPORT_PROVIDER", "claude");
    vi.stubEnv("GEMINI_MODEL", "gemini-env-model");
    fetchMock.mockImplementationOnce(async () => geminiAnswer()).mockImplementationOnce(async () => geminiChallenges());
    const writers = getAgentWriters("gemini", "gemini-pinned-model");

    await expect(writers.writeReport("AAPL", [tenK])).resolves.toEqual(validReport);
    await expect(writers.writeChallenges("AAPL", validReport, [tenK])).resolves.toEqual(challenges);

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    ]);
    expect(sentBodies().map((body) => body.model)).toEqual(["gemini-pinned-model", "gemini-pinned-model"]);
    expect(usageLines()).toEqual([
      expect.objectContaining({ event: "report-usage", provider: "gemini", model: "gemini-pinned-model" }),
      expect.objectContaining({ event: "challenge-usage", provider: "gemini", model: "gemini-pinned-model" }),
    ]);
  });

  it("runs both Claude calls on the model it is given, whatever REPORT_PROVIDER says", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");
    fetchMock.mockImplementationOnce(async () => claudeText(validReport)).mockImplementationOnce(async () => claudeText(challenges));
    const writers = getAgentWriters("claude", "claude-pinned-model");

    await expect(writers.writeReport("AAPL", [tenK])).resolves.toEqual(validReport);
    await expect(writers.writeChallenges("AAPL", validReport, [tenK])).resolves.toEqual(challenges);

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.anthropic.com/v1/messages",
      "https://api.anthropic.com/v1/messages",
    ]);
    expect(sentBodies().map((body) => body.model)).toEqual(["claude-pinned-model", "claude-pinned-model"]);
    expect(usageLines()).toEqual([
      expect.objectContaining({ event: "report-usage", provider: "claude", model: "claude-pinned-model" }),
      expect.objectContaining({ event: "challenge-usage", provider: "claude", model: "claude-pinned-model" }),
    ]);
  });

  it("throws a config error for an unknown provider, sending nothing", () => {
    expect(() => getAgentWriters("openai" as ReportProvider, "gpt-test")).toThrow(expect.objectContaining({ kind: "config" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects with a config error when the provider's key is missing, sending nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);

    const error = await getAgentWriters("gemini", "gemini-pinned-model").writeReport("AAPL", [tenK]).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ kind: "config" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
