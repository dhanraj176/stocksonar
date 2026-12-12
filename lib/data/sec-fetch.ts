import { EdgarError } from "./edgar-error";

/** The SEC allows 10 requests/second across its hosts; 125 ms apart is 8/s, leaving headroom. */
const MIN_SPACING_MS = 125;
/** Per request, fetch plus body read. Company facts are the largest response (several MB for big filers). */
const DEFAULT_TIMEOUT_MS = 20_000;
const SEC_HOSTS = new Set(["www.sec.gov", "data.sec.gov"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export type SecFetcherDeps = {
  /** "AppName contact@email", required by the SEC on every request. */
  userAgent: string;
  fetch?: typeof fetch;
  /**
   * Test-only: an origin that replaces www.sec.gov and data.sec.gov, keeping the path and query.
   * https anywhere, http only for localhost / 127.0.0.1. Requests are still limited to SEC URLs first.
   */
  baseUrl?: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Defaults to 20 seconds. A timeout is a "timeout" EdgarError. */
  timeoutMs?: number;
};

export type SecFetcher = {
  getJson(url: string): Promise<unknown>;
  getText(url: string): Promise<string>;
};

/**
 * Every request from one fetcher shares one limiter, so create a single fetcher per process.
 * Each serverless instance still gets its own limiter; caching keeps that traffic low.
 */
export function createSecFetcher(deps: SecFetcherDeps): SecFetcher {
  const fetchImpl = deps.fetch ?? fetch;
  const baseOrigin = deps.baseUrl === undefined ? undefined : parseBaseUrl(deps.baseUrl);
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let nextSlot = 0;

  /** Reserves a start time synchronously, so concurrent callers queue in call order. */
  async function waitForSlot() {
    const current = now();
    const start = Math.max(current, nextSlot);
    nextSlot = start + MIN_SPACING_MS;
    if (start > current) await sleep(start - current);
  }

  /** The timeout covers the fetch and the body read, so a stalled SEC response can't hang a render. */
  async function request(url: string): Promise<string> {
    assertSecUrl(url);
    await waitForSlot();
    const target = baseOrigin ? baseOrigin + url.slice(new URL(url).origin.length) : url;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException("SEC request timed out", "TimeoutError")), timeoutMs);
    try {
      const response = await fetchImpl(target, {
        headers: { "User-Agent": deps.userAgent },
        redirect: "error",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new EdgarError("http", `SEC request failed with ${response.status}: ${url}`, { status: response.status, url });
      }
      return await response.text();
    } catch (error) {
      if (controller.signal.aborted) {
        throw new EdgarError("timeout", `SEC request timed out after ${timeoutMs} ms: ${url}`, { url });
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async getJson(url) {
      const body = await request(url);
      try {
        return JSON.parse(body) as unknown;
      } catch {
        throw new EdgarError("invalid-response", `SEC response is not JSON: ${url}`, { url });
      }
    },
    getText: request,
  };
}

/** Returns the origin of an allowed override, or throws a config EdgarError (the value is not echoed). */
function parseBaseUrl(value: string): string {
  const message = "EDGAR_BASE_URL must be an origin: https, or http for localhost / 127.0.0.1, with no path or credentials.";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new EdgarError("config", message);
  }
  const allowed =
    (parsed.protocol === "https:" || (parsed.protocol === "http:" && LOCAL_HOSTS.has(parsed.hostname))) &&
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.pathname === "/" &&
    parsed.search === "" &&
    parsed.hash === "";
  if (!allowed) throw new EdgarError("config", message);
  return parsed.origin;
}

function assertSecUrl(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Refusing to fetch a non-SEC URL: ${url}`);
  }
  const allowed =
    parsed.protocol === "https:" &&
    SEC_HOSTS.has(parsed.hostname) &&
    parsed.port === "" &&
    parsed.username === "" &&
    parsed.password === "";
  if (!allowed) {
    throw new Error(`Refusing to fetch a non-SEC URL: ${url}`);
  }
}
