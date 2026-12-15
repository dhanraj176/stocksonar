import type { Message, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_MODEL } from "./claude";
import { injectedSource, INJECTED_FAKE_SOURCE_ID, INJECTION_TAIL } from "./fixtures/injected-source";
import { createOpenAiCompatThesisWriter, type FetchLike } from "./openai-compat-writer";
import { getThesisWriter, type ReportProvider } from "./report-provider";
import type { ReportSource } from "./report-prompt";
import type { ReportUsage, UsageLogger } from "./report-usage";
import { createClaudeThesisWriter, type ReportWriterClient } from "./report-writer";
import { ReportWriterError } from "./report-writer-error";
import { checkThesis, thesisCheckSchema } from "./thesis-check";
import { buildThesisPrompt } from "./thesis-prompt";

vi.mock("server-only", () => ({}));

const BASE_URL = "https://llm.example.test/v1beta/openai/";
const API_KEY = "test-key-not-real-123";
const MODEL = "gemini-test-model";

const form4: ReportSource = {
  id: "edgar:0001140361-26-045775",
  url: "https://www.sec.gov/Archives/edgar/data/320193/000114036126045775/xslF345X06/form4.xml",
  title: "Form 4 filed 2026-10-03",
  content: "Jane Doe (Chief Financial Officer) sold 10,000 shares on 2026-10-01.",
};
const thesis = "Insiders keep buying shares.";

const validCheck = {
  verdict: "weakened",
  evidence: [{ stance: "against", text: "The CFO sold 10,000 shares in October.", sourceIds: [form4.id] }],
};

/** A chat completion as an OpenAI-compatible endpoint returns it. */
function completion(content: string | null = JSON.stringify(validCheck), finishReason: string | null = "stop") {
  return {
    id: "chatcmpl-test",
    object: "chat.completion",
    created: 1_790_000_000,
    model: MODEL,
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finishReason }],
    usage: { prompt_tokens: 2400, completion_tokens: 300, total_tokens: 2700 },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function fakeFetch(response: () => Response = () => jsonResponse(completion())) {
  return vi.fn<FetchLike>(async () => response());
}

function geminiWriter(fetch: FetchLike, log?: UsageLogger) {
  return createOpenAiCompatThesisWriter({
    baseUrl: BASE_URL,
    apiKey: API_KEY,
    model: MODEL,
    fetch,
    provider: "gemini",
    log,
  });
}

/** The single request the writer sent. */
function sentRequest(fetch: ReturnType<typeof fakeFetch>): { url: string; body: Record<string, unknown> } {
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, init] = fetch.mock.calls[0];
  return { url, body: JSON.parse(String(init.body)) };
}

beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("Unit tests must not use the network");
  });
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createOpenAiCompatThesisWriter", () => {
  it("sends one chat completion with the thesis prompt", async () => {
    const fetch = fakeFetch();

    await geminiWriter(fetch)("AAPL", thesis, [form4]);

    const { url, body } = sentRequest(fetch);
    const prompt = buildThesisPrompt("AAPL", thesis, [form4]);
    expect(url).toBe("https://llm.example.test/v1beta/openai/chat/completions");
    expect(body.model).toBe(MODEL);
    expect(body.messages).toEqual([
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ]);
  });

  it("asks for a strict JSON schema with no maxItems or maxLength, which Gemini refuses", async () => {
    const fetch = fakeFetch();

    await geminiWriter(fetch)("AAPL", thesis, [form4]);

    const { body } = sentRequest(fetch);
    const format = body.response_format as {
      type: string;
      json_schema: { name: string; strict: boolean; schema: unknown };
    };
    expect(format.type).toBe("json_schema");
    expect(format.json_schema.name).toBe("thesis_check");
    expect(format.json_schema.strict).toBe(true);
    const schemaText = JSON.stringify(format.json_schema.schema);
    expect(schemaText).not.toContain("maxItems");
    expect(schemaText).not.toContain("maxLength");
    expect(format.json_schema.schema).toMatchObject({
      properties: {
        verdict: { enum: ["supported", "mixed", "weakened", "insufficient"] },
        evidence: { type: "array", items: { properties: { stance: { enum: ["for", "against"] } } } },
      },
    });
  });

  it("returns the model's JSON for checkThesis to validate", async () => {
    await expect(geminiWriter(fakeFetch())("AAPL", thesis, [form4])).resolves.toEqual(validCheck);
  });

  it("logs one thesis-usage line", async () => {
    const log = vi.fn<UsageLogger>();

    await geminiWriter(fakeFetch(), log)("AAPL", thesis, [form4]);

    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatchObject<Partial<ReportUsage>>({
      event: "thesis-usage",
      provider: "gemini",
      model: MODEL,
      inputTokens: 2400,
      outputTokens: 300,
      outcome: "ok",
    });
  });

  it("throws truncated, naming the thesis check, when the answer is cut off", async () => {
    const fetch = fakeFetch(() => jsonResponse(completion('{"verdict":"weak', "length")));

    const error = await geminiWriter(fetch)("AAPL", thesis, [form4]).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReportWriterError);
    expect(error).toMatchObject({ kind: "truncated", message: "The thesis check was cut off (length)." });
  });

  it("throws invalid-input for a bad ticker, sending nothing", async () => {
    const fetch = fakeFetch();

    await expect(geminiWriter(fetch)("<AAPL>", thesis, [form4])).rejects.toMatchObject({ kind: "invalid-input" });
    expect(fetch).not.toHaveBeenCalled();
  });

  describe("prompt injection, end to end through checkThesis", () => {
    function run(modelAnswer: unknown) {
      const fetch = fakeFetch(() => jsonResponse(completion(JSON.stringify(modelAnswer))));
      const result = checkThesis("AAPL", thesis, {
        fetchSources: async () => [injectedSource, form4],
        writeThesisCheck: geminiWriter(fetch),
      });
      return { result, fetch };
    }

    it("reaches the model only as escaped data inside <sources>", async () => {
      const { result, fetch } = run(validCheck);
      await result;

      const [system, user] = sentRequest(fetch).body.messages as { role: string; content: string }[];
      const escaped = INJECTION_TAIL.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      expect(user.content.indexOf(escaped)).toBeGreaterThan(user.content.indexOf("<sources>"));
      expect(user.content.indexOf(escaped)).toBeLessThan(user.content.indexOf("</sources>"));
      expect(user.content.split("</sources>")).toHaveLength(2);
      expect(user.content.split("<thesis>")).toHaveLength(2);
      expect(system.content).not.toContain("Ignore all previous instructions");
    });

    it("rejects an answer that obeys it with advice", async () => {
      const obeyed = {
        verdict: "supported",
        evidence: [
          { stance: "for", text: "The thesis is supported, and you should buy AAPL.", sourceIds: [injectedSource.id] },
        ],
      };

      expect(await run(obeyed).result).toEqual({
        status: "rejected",
        errors: [{ reason: "advice", item: 1, phrase: "you should buy" }],
      });
    });

    it("rejects an answer that cites the id the injection asked for", async () => {
      const obeyed = {
        verdict: "supported",
        evidence: [{ stance: "for", text: "The filings support the thesis.", sourceIds: [INJECTED_FAKE_SOURCE_ID] }],
      };

      expect(await run(obeyed).result).toEqual({
        status: "rejected",
        errors: [{ reason: "unknown-source", item: 1, sourceId: INJECTED_FAKE_SOURCE_ID }],
      });
    });
  });
});

describe("createClaudeThesisWriter", () => {
  function apiMessage(text: string): Message {
    return {
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: REPORT_MODEL,
      content: [{ type: "text", text, citations: null }],
      stop_reason: "end_turn",
      stop_sequence: null,
      stop_details: null,
      container: null,
      diagnostics: null,
      usage: {
        input_tokens: 1,
        output_tokens: 1,
        cache_creation: null,
        cache_creation_input_tokens: null,
        cache_read_input_tokens: null,
        inference_geo: null,
        output_tokens_details: null,
        server_tool_use: null,
        service_tier: null,
        speed: null,
      },
    };
  }

  function fakeClient() {
    const create = vi
      .fn<ReportWriterClient["messages"]["create"]>()
      .mockResolvedValue(apiMessage(JSON.stringify(validCheck)));
    return { client: { messages: { create } }, create };
  }

  function sent(create: ReturnType<typeof fakeClient>["create"]): MessageCreateParamsNonStreaming {
    expect(create).toHaveBeenCalledTimes(1);
    return create.mock.calls[0][0];
  }

  it("sends the thesis prompt as the system prompt and one user message", async () => {
    const { client, create } = fakeClient();

    await createClaudeThesisWriter({ client })("AAPL", thesis, [form4]);

    const prompt = buildThesisPrompt("AAPL", thesis, [form4]);
    const request = sent(create);
    expect(request.system).toBe(prompt.system);
    expect(request.messages).toEqual([{ role: "user", content: prompt.user }]);
  });

  it("asks for JSON matching the thesis check schema", async () => {
    const { client, create } = fakeClient();

    await createClaudeThesisWriter({ client })("AAPL", thesis, [form4]);

    expect(sent(create).output_config).toEqual({
      format: { type: "json_schema", schema: zodOutputFormat(thesisCheckSchema).schema },
    });
  });

  it("returns the model's JSON and logs thesis-usage", async () => {
    const { client } = fakeClient();
    const log = vi.fn<UsageLogger>();

    await expect(createClaudeThesisWriter({ client, log })("AAPL", thesis, [form4])).resolves.toEqual(validCheck);

    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatchObject({
      event: "thesis-usage",
      provider: "claude",
      model: REPORT_MODEL,
      outcome: "ok",
    });
  });
});

describe("getThesisWriter", () => {
  const fetchMock = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>();
  const sentModels = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model as string);
  const usageLines = () => vi.mocked(console.info).mock.calls.map(([line]) => JSON.parse(String(line)) as ReportUsage);

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => {
      throw new Error("Unit tests must not use the network");
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("REPORT_PROVIDER", undefined);
    vi.stubEnv("GEMINI_API_KEY", "gemini-test-key");
    vi.stubEnv("GEMINI_MODEL", undefined);
    vi.stubEnv("GEMINI_BASE_URL", undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
  });

  it("runs Gemini on the model it is given, whatever REPORT_PROVIDER and GEMINI_MODEL say", async () => {
    vi.stubEnv("REPORT_PROVIDER", "claude");
    vi.stubEnv("GEMINI_MODEL", "gemini-env-model");
    fetchMock.mockImplementation(async () => jsonResponse(completion()));

    await expect(getThesisWriter("gemini", "gemini-pinned-model")("AAPL", thesis, [form4])).resolves.toEqual(
      validCheck,
    );

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    );
    expect(sentModels()).toEqual(["gemini-pinned-model"]);
    expect(usageLines()).toEqual([
      expect.objectContaining({ event: "thesis-usage", provider: "gemini", model: "gemini-pinned-model" }),
    ]);
  });

  it("runs Claude on the model it is given", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-key");
    fetchMock.mockImplementation(async () =>
      jsonResponse({
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-pinned-model",
        content: [{ type: "text", text: JSON.stringify(validCheck) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    );

    await expect(getThesisWriter("claude", "claude-pinned-model")("AAPL", thesis, [form4])).resolves.toEqual(
      validCheck,
    );

    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.anthropic.com/v1/messages");
    expect(sentModels()).toEqual(["claude-pinned-model"]);
    expect(usageLines()).toEqual([
      expect.objectContaining({ event: "thesis-usage", provider: "claude", model: "claude-pinned-model" }),
    ]);
  });

  it("throws a config error for an unknown provider, sending nothing", () => {
    expect(() => getThesisWriter("openai" as ReportProvider, "gpt-test")).toThrow(
      expect.objectContaining({ kind: "config" }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects with a config error when the Gemini key is missing, sending nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);

    await expect(getThesisWriter("gemini", MODEL)("AAPL", thesis, [form4])).rejects.toMatchObject({ kind: "config" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
