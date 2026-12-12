import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EdgarError } from "./edgar-error";
import { createSecFetcher } from "./sec-fetch";

const USER_AGENT = "StockSonar test@example.com";
const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK0000320193.json";

function okJson(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

/** A clock that only moves when sleep is called, so spacing is measured without real timers. */
function fakeClock(start = 10_000) {
  let time = start;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => time,
    advance: (ms: number) => (time += ms),
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
    },
  };
}

function setup(fetchImpl: typeof fetch = vi.fn(async () => okJson({ ok: true }))) {
  const clock = fakeClock();
  const fetcher = createSecFetcher({ userAgent: USER_AGENT, fetch: fetchImpl, now: clock.now, sleep: clock.sleep });
  return { fetcher, clock, fetchMock: vi.mocked(fetchImpl) };
}

beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("Tests must not use the global fetch");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createSecFetcher", () => {
  it("sends the configured User-Agent on every request", async () => {
    const { fetcher, fetchMock } = setup();

    await fetcher.getJson(TICKERS_URL);
    await fetcher.getText(SUBMISSIONS_URL);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init?.headers).get("user-agent")).toBe(USER_AGENT);
    }
  });

  it("refuses to follow redirects, so a redirect cannot leave the SEC hosts", async () => {
    const { fetcher, fetchMock } = setup();

    await fetcher.getJson(TICKERS_URL);

    expect(fetchMock.mock.calls[0][1]?.redirect).toBe("error");
  });

  it("returns parsed JSON and raw text", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) =>
      String(url) === TICKERS_URL ? okJson({ "0": { ticker: "AAPL" } }) : new Response("<xml/>", { status: 200 }),
    );
    const { fetcher } = setup(fetchMock);

    expect(await fetcher.getJson(TICKERS_URL)).toEqual({ "0": { ticker: "AAPL" } });
    expect(await fetcher.getText(SUBMISSIONS_URL)).toBe("<xml/>");
  });

  it.each([
    "https://example.com/files/company_tickers.json",
    "http://www.sec.gov/files/company_tickers.json",
    "https://www.sec.gov.evil.example/files/company_tickers.json",
    "https://user@www.sec.gov/files/company_tickers.json",
    "https://www.sec.gov:8443/files/company_tickers.json",
    "not a url",
  ])("rejects %s without calling fetch", async (url) => {
    const { fetcher, fetchMock } = setup();

    await expect(fetcher.getJson(url)).rejects.toThrow(/SEC/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("spaces back-to-back requests at least 125 ms apart", async () => {
    // The clock stands still, so each wait is measured from the same instant: starts at +0, +125, +250 ms.
    const waits: number[] = [];
    const fetcher = createSecFetcher({
      userAgent: USER_AGENT,
      fetch: vi.fn(async () => okJson({})),
      now: () => 10_000,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });

    await Promise.all([fetcher.getJson(TICKERS_URL), fetcher.getJson(TICKERS_URL), fetcher.getJson(TICKERS_URL)]);

    expect(waits).toEqual([125, 250]);
  });

  it("does not wait when the previous request started long enough ago", async () => {
    const { fetcher, clock } = setup();

    await fetcher.getJson(TICKERS_URL);
    clock.advance(500);
    await fetcher.getJson(TICKERS_URL);

    expect(clock.sleeps).toEqual([]);
  });

  it("throws an http EdgarError with the status and URL for a non-2xx response", async () => {
    const { fetcher } = setup(vi.fn(async () => new Response("Forbidden", { status: 403 })));

    const error = await fetcher.getJson(TICKERS_URL).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(EdgarError);
    expect(error).toMatchObject({ kind: "http", status: 403, url: TICKERS_URL });
  });

  it("throws an invalid-response EdgarError when the body is not JSON", async () => {
    const { fetcher } = setup(vi.fn(async () => new Response("<html>rate limited</html>", { status: 200 })));

    await expect(fetcher.getJson(TICKERS_URL)).rejects.toMatchObject({ kind: "invalid-response", url: TICKERS_URL });
  });
});

/** A fetch that never answers on its own: it settles only when the request's signal aborts. */
function stalledFetch() {
  return vi.fn(
    (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
}

/** A response whose body starts but never finishes, unless the request's signal aborts. */
function stalledBodyFetch() {
  return vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"partial":'));
        init?.signal?.addEventListener("abort", () => controller.error(init.signal?.reason));
      },
    });
    return new Response(body, { status: 200 });
  });
}

describe("request timeout", () => {
  function setupWithTimeout(fetchImpl: typeof fetch, timeoutMs?: number) {
    const clock = fakeClock();
    return createSecFetcher({ userAgent: USER_AGENT, fetch: fetchImpl, now: clock.now, sleep: clock.sleep, timeoutMs });
  }

  it("passes an abort signal to every request", async () => {
    const fetchMock = vi.fn(async () => okJson({ ok: true }));
    await setupWithTimeout(fetchMock).getJson(TICKERS_URL);

    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("turns a request that never answers into a timeout EdgarError with the URL", async () => {
    const error = await setupWithTimeout(stalledFetch(), 20)
      .getJson(SUBMISSIONS_URL)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(EdgarError);
    expect(error).toMatchObject({ kind: "timeout", url: SUBMISSIONS_URL });
  });

  it("also bounds the body read, not only the headers", async () => {
    await expect(setupWithTimeout(stalledBodyFetch(), 20).getText(TICKERS_URL)).rejects.toMatchObject({
      kind: "timeout",
      url: TICKERS_URL,
    });
  });

  it("defaults to 20 seconds", async () => {
    vi.useFakeTimers();
    try {
      const pending = setupWithTimeout(stalledFetch()).getJson(TICKERS_URL).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(19_999);
      let settled = false;
      void pending.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toMatchObject({ kind: "timeout" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets other fetch errors through unchanged", async () => {
    const failure = new TypeError("fetch failed");
    const fetcher = setupWithTimeout(vi.fn(async () => Promise.reject(failure)), 20);

    await expect(fetcher.getJson(TICKERS_URL)).rejects.toBe(failure);
  });
});

describe("baseUrl override", () => {
  function withBase(baseUrl: string) {
    const fetchMock = vi.fn<typeof fetch>(async () => okJson({ ok: true }));
    const fetcher = createSecFetcher({ userAgent: USER_AGENT, fetch: fetchMock, baseUrl, sleep: async () => {} });
    return { fetcher, fetchMock };
  }

  it("sends www.sec.gov and data.sec.gov requests to the override origin, keeping path and query", async () => {
    const { fetcher, fetchMock } = withBase("http://localhost:4010");

    await fetcher.getJson(TICKERS_URL);
    await fetcher.getJson(`${SUBMISSIONS_URL}?x=1`);

    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
      "http://localhost:4010/files/company_tickers.json",
      "http://localhost:4010/submissions/CIK0000320193.json?x=1",
    ]);
  });

  it("still refuses non-SEC URLs when an override is set", async () => {
    const { fetcher, fetchMock } = withBase("http://localhost:4010");

    await expect(fetcher.getJson("https://evil.example.com/x.json")).rejects.toThrow(/non-SEC URL/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the real SEC URLs when no override is given", async () => {
    const { fetcher, fetchMock } = setup();

    await fetcher.getJson(TICKERS_URL);

    expect(fetchMock.mock.calls[0][0]).toBe(TICKERS_URL);
  });

  it.each([
    ["https://stub.example.com", true],
    ["http://localhost:4010", true],
    ["http://127.0.0.1:4010", true],
    ["http://stub.example.com", false],
    ["ftp://localhost", false],
    ["not a url", false],
    ["http://localhost:4010/path", false],
    ["http://user:pw@localhost:4010", false],
  ])("validates the override %j (accepted: %s)", (baseUrl, accepted) => {
    const create = () => createSecFetcher({ userAgent: USER_AGENT, baseUrl });

    if (accepted) expect(create).not.toThrow();
    else expect(create).toThrow(expect.objectContaining({ name: "EdgarError", kind: "config" }));
  });
});
