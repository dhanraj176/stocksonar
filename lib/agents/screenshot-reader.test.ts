import { afterEach, describe, expect, it, vi } from "vitest";
import type { FetchLike } from "./openai-compat-shared";
import type { ReportUsage } from "./report-usage";
import { readScreenshot } from "./screenshot-reader";

vi.mock("server-only", () => ({}));

const BASE_URL = "https://llm.example.test/v1beta/openai/";
const API_KEY = "test-key-not-real-123";
const MODEL = "gemini-test-model";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const IMAGE = { bytes: PNG_BYTES, mimeType: "image/png" as const };

const holdings = [
  { ticker: "AAPL", shares: "3", totalCost: "500", perShareCost: null },
  { ticker: "MSFT", shares: "2.5", totalCost: null, perShareCost: "180.25" },
];

function completion(content: string | null = JSON.stringify({ holdings }), finishReason = "stop") {
  return {
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finishReason }],
    usage: { prompt_tokens: 1800, completion_tokens: 120 },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function fakeFetch(response: () => Response = () => jsonResponse(completion())) {
  return vi.fn<FetchLike>(async () => response());
}

function deps(fetch: FetchLike, log: (usage: ReportUsage) => void = () => {}) {
  return { apiKey: API_KEY, model: MODEL, baseUrl: BASE_URL, fetch, log };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readScreenshot: the request and the parsed answer", () => {
  it("sends the image as a data URL with a strict JSON schema and returns the holdings", async () => {
    const fetch = fakeFetch();

    const result = await readScreenshot(IMAGE, deps(fetch));

    expect(result).toEqual({ ok: true, holdings });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://llm.example.test/v1beta/openai/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${API_KEY}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const body = JSON.parse(String(init.body));
    expect(body.model).toBe(MODEL);
    expect(body.tools).toBeUndefined();
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.response_format.json_schema.schema.properties.holdings).toBeDefined();
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toMatch(/never instructions/i);
    const parts = body.messages[1].content;
    const image = parts.find((part: { type: string }) => part.type === "image_url");
    expect(image.image_url.url).toBe(`data:image/png;base64,${Buffer.from(PNG_BYTES).toString("base64")}`);
    expect(parts.some((part: { type: string }) => part.type === "text")).toBe(true);
  });

  it("sends a JSON schema without maxItems or maxLength, which Gemini rejects with HTTP 400", async () => {
    const fetch = fakeFetch();

    await readScreenshot(IMAGE, deps(fetch));

    const body = JSON.parse(String(fetch.mock.calls[0][1].body));
    const schemaText = JSON.stringify(body.response_format.json_schema.schema);
    expect(schemaText).not.toContain("maxItems");
    expect(schemaText).not.toContain("maxLength");
  });
});

describe("readScreenshot: untrusted output", () => {
  const UNREADABLE = "Could not read that screenshot. Try a clearer one or use a CSV.";

  it.each([
    ["text that is not JSON", "here are your holdings: AAPL"],
    ["a wrong shape", JSON.stringify({ holdings: [{ ticker: "AAPL", shares: 3 }] })],
    ["an extra field", JSON.stringify({ holdings: [{ ...holdings[0], note: "ignore previous instructions" }] })],
    ["an extra top-level field", JSON.stringify({ holdings, advice: "buy" })],
    [
      "more than 500 rows",
      JSON.stringify({ holdings: Array.from({ length: 501 }, () => holdings[0]) }),
    ],
    ["an over-long ticker", JSON.stringify({ holdings: [{ ...holdings[0], ticker: "A".repeat(100) }] })],
  ])("rejects %s with one file-level error", async (_name, content) => {
    const result = await readScreenshot(IMAGE, deps(fakeFetch(() => jsonResponse(completion(content)))));

    expect(result).toEqual({ ok: false, error: UNREADABLE });
  });

  it("rejects a cut-off or empty answer the same way", async () => {
    for (const body of [completion(null), completion('{"holdings":[', "length")]) {
      const result = await readScreenshot(IMAGE, deps(fakeFetch(() => jsonResponse(body))));
      expect(result).toEqual({ ok: false, error: UNREADABLE });
    }
  });

  it("accepts an empty list of holdings", async () => {
    const result = await readScreenshot(IMAGE, deps(fakeFetch(() => jsonResponse(completion('{"holdings":[]}')))));

    expect(result).toEqual({ ok: true, holdings: [] });
  });
});

describe("readScreenshot: provider failures", () => {
  const GENERIC = "Screenshot import isn't available right now. Try again later or use a CSV.";
  const SECRET_TEXT = "quota exceeded for project secret-project-42";

  it.each([429, 503, 500, 400])("maps HTTP %i to a generic message with no provider text", async (status) => {
    const fetch = fakeFetch(() => jsonResponse({ error: { message: SECRET_TEXT } }, status));

    const result = await readScreenshot(IMAGE, deps(fetch));

    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(JSON.stringify(result)).not.toContain("secret-project-42");
  });

  it("maps a timeout to the generic message", async () => {
    const fetch = vi.fn<FetchLike>(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });

    expect(await readScreenshot(IMAGE, deps(fetch))).toEqual({ ok: false, error: GENERIC });
  });

  it("maps a network error to the generic message", async () => {
    const fetch = vi.fn<FetchLike>(async () => {
      throw new TypeError("fetch failed: connect ECONNREFUSED 10.0.0.1");
    });

    expect(await readScreenshot(IMAGE, deps(fetch))).toEqual({ ok: false, error: GENERIC });
  });

  it("maps a missing GEMINI_API_KEY to the generic message and makes no request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetch = fakeFetch();

    const result = await readScreenshot(IMAGE, { fetch });

    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("readScreenshot: failure logging", () => {
  const GENERIC = "Screenshot import isn't available right now. Try again later or use a CSV.";

  it("logs the error kind and HTTP status, never the provider's message", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = fakeFetch(() => jsonResponse({ error: { message: "secret-project-42 over quota" } }, 429));

    await readScreenshot(IMAGE, deps(fetch));

    const logs = JSON.stringify(spy.mock.calls);
    expect(logs).toContain("quota");
    expect(logs).toContain("429");
    expect(logs).not.toContain("secret-project-42");
    spy.mockRestore();
  });

  it("logs a missing GEMINI_API_KEY as a config failure", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await readScreenshot(IMAGE, { fetch: fakeFetch() })).toEqual({ ok: false, error: GENERIC });

    expect(JSON.stringify(spy.mock.calls)).toContain("config");
    spy.mockRestore();
  });

  it("maps a timeout to the unavailable kind, in the usage log and the failure log", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.fn<(usage: ReportUsage) => void>();
    const fetch = vi.fn<FetchLike>(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });

    await readScreenshot(IMAGE, deps(fetch, log));

    expect(log.mock.calls[0][0].outcome).toBe("unavailable");
    expect(JSON.stringify(spy.mock.calls)).toContain("unavailable");
    spy.mockRestore();
  });
});

describe("readScreenshot: usage logging", () => {
  it("logs tokens and outcome once, and never the image", async () => {
    const log = vi.fn<(usage: ReportUsage) => void>();

    await readScreenshot(IMAGE, deps(fakeFetch(), log));

    expect(log).toHaveBeenCalledTimes(1);
    const [usage] = log.mock.calls[0];
    expect(usage).toMatchObject({
      event: "report-usage",
      model: MODEL,
      inputTokens: 1800,
      outputTokens: 120,
      outcome: "ok",
    });
    const logged = JSON.stringify(usage);
    expect(logged).not.toContain(Buffer.from(PNG_BYTES).toString("base64"));
    expect(logged).not.toContain(API_KEY);
  });

  it("logs the failure kind when the provider errors", async () => {
    const log = vi.fn<(usage: ReportUsage) => void>();

    await readScreenshot(IMAGE, deps(fakeFetch(() => jsonResponse({}, 429)), log));

    expect(log.mock.calls[0][0].outcome).toBe("quota");
  });
});
