import { z } from "zod";
import type { FetchedSource } from "@/lib/domain/citation-check";
import { EdgarError, parseSecResponse } from "./edgar-error";
import { createMemoryCache, type Cache } from "./memory-cache";
import { Form4IssuerError, parseForm4, type InsiderTrade } from "./form4";
import { createSecFetcher } from "./sec-fetch";

export type { InsiderOwner, InsiderTrade } from "./form4";

const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const FUND_TICKERS_URL = "https://www.sec.gov/files/company_tickers_mf.json";
const TICKERS_TTL_MS = 24 * 60 * 60 * 1000;
const SUBMISSIONS_TTL_MS = 10 * 60 * 1000;
const DEFAULT_FILINGS_LIMIT = 10;
/**
 * The most Form 4 documents getInsiderTrades reads per call. A company that files as a reporting
 * owner (Berkshire) can list hundreds of other issuers' Form 4s, each one a request.
 */
const MAX_FORM4_READS = 25;

export type EdgarClientDeps = {
  /** "AppName contact@email", required by the SEC on every request. */
  userAgent: string;
  fetch?: typeof fetch;
  /** Test-only origin that replaces the SEC hosts (see SecFetcherDeps.baseUrl). */
  baseUrl?: string;
  /** Defaults to an in-memory cache. */
  cache?: Cache;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type CompanyProfile = {
  cik: string;
  name: string;
  sic: string | null;
  sicDescription: string | null;
  tickers: string[];
};

/** A filing is a FetchedSource, so reports can cite it by id. */
export type Filing = FetchedSource & {
  accessionNumber: string;
  form: string;
  filingDate: string;
  reportDate: string | null;
  acceptedAt: string;
  description: string | null;
};

export type EdgarClient = {
  lookupCik(ticker: string): Promise<string | null>;
  /** True if the SEC's funds/ETFs list has the ticker. Separate from lookupCik: a fund is not an operating company. */
  isFundTicker(ticker: string): Promise<boolean>;
  getCompanyProfile(cik: string): Promise<CompanyProfile>;
  /** Newest first. `forms` match exactly ("8-K" does not include "8-K/A"). `limit` defaults to 10. */
  getRecentFilings(cik: string, options: { forms: string[]; limit?: number }): Promise<Filing[]>;
  /**
   * Trades from the newest `limit` Form 4 filings for this issuer (default 10). Amendments (4/A)
   * are skipped, and so are Form 4s for other issuers that the company filed as a reporting owner.
   * Reads at most 25 Form 4 documents, so it can return fewer than `limit`.
   */
  getInsiderTrades(cik: string, options?: { limit?: number }): Promise<InsiderTrade[]>;
};

/** SEC shape: { "0": { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." }, ... } */
const tickerMapSchema = z.record(
  z.string(),
  z.object({ cik_str: z.number().int().nonnegative(), ticker: z.string().min(1) }),
);

/** SEC shape: { fields: ["cik","seriesId","classId","symbol"], data: [[2110,"S000009184","C000024954","LACAX"], ...] } */
const fundMapSchema = z.object({
  fields: z.array(z.string()),
  data: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
});

/** What the client caches for funds: normalized symbols. Re-validated on read. */
const fundSymbolsSchema = z.array(z.string());

/** What the client caches: normalized ticker -> 10-digit CIK. Re-validated on read. */
const cikByTickerSchema = z.record(z.string(), z.string().regex(/^\d{10}$/));

/** filings.recent is columnar: row i of every array describes the same filing. */
const recentFilingsSchema = z
  .object({
    accessionNumber: z.array(z.string().regex(/^\d{10}-\d{2}-\d{6}$/)),
    form: z.array(z.string()),
    filingDate: z.array(z.iso.date()),
    reportDate: z.array(z.union([z.iso.date(), z.literal("")])),
    acceptanceDateTime: z.array(z.iso.datetime({ offset: true })),
    primaryDocument: z.array(z.string()),
    primaryDocDescription: z.array(z.string()),
  })
  .refine((columns) => new Set(Object.values(columns).map((column) => column.length)).size <= 1, {
    message: "filings.recent columns have different lengths",
  });

/**
 * The parts of data.sec.gov/submissions/CIK##########.json the client uses. Unknown keys are
 * stripped. There are no transforms, so the parsed value can be cached and re-validated on read.
 */
const submissionsSchema = z.object({
  cik: z.string().regex(/^\d{10}$/),
  name: z.string().min(1),
  sic: z.string(),
  sicDescription: z.string(),
  tickers: z.array(z.string()),
  filings: z.object({ recent: recentFilingsSchema }),
});

type Submissions = z.infer<typeof submissionsSchema>;

export function createEdgarClient(deps: EdgarClientDeps): EdgarClient {
  const sec = createSecFetcher(deps);
  const cache = deps.cache ?? createMemoryCache({ now: deps.now });

  async function cached<T>(key: string, ttlMs: number, schema: z.ZodType<T>, load: () => Promise<T>): Promise<T> {
    const hit = schema.safeParse(await cache.get(key));
    if (hit.success) return hit.data;
    const value = await load();
    await cache.set(key, value, ttlMs);
    return value;
  }

  async function loadCikByTicker(): Promise<Record<string, string>> {
    const map = parseSecResponse(tickerMapSchema, await sec.getJson(TICKERS_URL), TICKERS_URL);
    const cikByTicker: Record<string, string> = {};
    for (const entry of Object.values(map)) {
      cikByTicker[normalizeTicker(entry.ticker)] = padCik(entry.cik_str);
    }
    return cikByTicker;
  }

  async function loadFundTickers(): Promise<string[]> {
    const map = parseSecResponse(fundMapSchema, await sec.getJson(FUND_TICKERS_URL), FUND_TICKERS_URL);
    const symbolColumn = map.fields.indexOf("symbol");
    if (symbolColumn < 0) {
      throw new EdgarError("invalid-response", `Unexpected SEC response shape: ${FUND_TICKERS_URL}`, {
        url: FUND_TICKERS_URL,
        issues: ["fields: no symbol column"],
      });
    }
    const symbols: string[] = [];
    for (const row of map.data) {
      const symbol = row[symbolColumn];
      if (typeof symbol === "string" && symbol.trim()) symbols.push(normalizeTicker(symbol));
    }
    return symbols;
  }

  async function getRecentFilings(cik: string, forms: string[], limit = DEFAULT_FILINGS_LIMIT): Promise<Filing[]> {
    const submissions = await getSubmissions(cik);
    const recent = submissions.filings.recent;
    const wanted = new Set(forms);
    const filings: Filing[] = [];
    for (let row = 0; row < recent.form.length && filings.length < limit; row++) {
      if (wanted.has(recent.form[row])) filings.push(toFiling(submissions.cik, recent, row));
    }
    return filings;
  }

  async function getSubmissions(cik: string): Promise<Submissions> {
    const url = submissionsUrl(cik);
    return cached(`edgar:submissions:${normalizeCik(cik)}`, SUBMISSIONS_TTL_MS, submissionsSchema, async () =>
      parseSecResponse(submissionsSchema, await sec.getJson(url), url),
    );
  }

  /** The Form 4's trades, or null if it is for another issuer. Every other error propagates. */
  async function readIssuerForm4(source: Filing, issuerCik: string): Promise<InsiderTrade[] | null> {
    try {
      return parseForm4(await sec.getText(rawXmlUrl(source)), { source, issuerCik });
    } catch (error) {
      if (error instanceof Form4IssuerError) return null;
      throw error;
    }
  }

  return {
    async lookupCik(ticker) {
      const cikByTicker = await cached("edgar:tickers", TICKERS_TTL_MS, cikByTickerSchema, loadCikByTicker);
      return cikByTicker[normalizeTicker(ticker)] ?? null;
    },
    async isFundTicker(ticker) {
      const symbols = await cached("edgar:fund-tickers", TICKERS_TTL_MS, fundSymbolsSchema, loadFundTickers);
      return symbols.includes(normalizeTicker(ticker));
    },
    async getCompanyProfile(cik) {
      const submissions = await getSubmissions(cik);
      return {
        cik: submissions.cik,
        name: submissions.name,
        sic: submissions.sic || null,
        sicDescription: submissions.sicDescription || null,
        tickers: submissions.tickers,
      };
    },
    async getRecentFilings(cik, { forms, limit }) {
      return getRecentFilings(cik, forms, limit);
    },
    async getInsiderTrades(cik, { limit = DEFAULT_FILINGS_LIMIT } = {}) {
      const issuerCik = normalizeCik(cik);
      const candidates = await getRecentFilings(issuerCik, ["4"], MAX_FORM4_READS);
      const trades: InsiderTrade[] = [];
      let kept = 0;
      // Reads in batches of the Form 4s still needed, so a list with no owner filings costs no
      // extra requests. The shared limiter spaces them; Promise.all keeps the filings' order.
      for (let next = 0; next < candidates.length && kept < limit; ) {
        const batch = candidates.slice(next, next + (limit - kept));
        next += batch.length;
        const tradesPerFiling = await Promise.all(batch.map((source) => readIssuerForm4(source, issuerCik)));
        for (const filed of tradesPerFiling) {
          if (filed === null) continue;
          trades.push(...filed);
          kept += 1;
        }
      }
      return trades;
    },
  };
}

/** The SEC writes share classes with a dash: BRK.B -> BRK-B. */
function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase().replaceAll(".", "-");
}

function padCik(cik: number | string): string {
  return String(cik).padStart(10, "0");
}

/** Accepts "320193" or "0000320193". Throws RangeError before anything is fetched. */
function normalizeCik(cik: string): string {
  if (!/^\d{1,10}$/.test(cik)) {
    throw new RangeError(`Not a CIK: ${JSON.stringify(cik)}`);
  }
  return padCik(cik);
}

function submissionsUrl(cik: string): string {
  return `https://data.sec.gov/submissions/CIK${normalizeCik(cik)}.json`;
}

function toFiling(cik: string, recent: Submissions["filings"]["recent"], row: number): Filing {
  const accessionNumber = recent.accessionNumber[row];
  const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replaceAll("-", "")}`;
  const document = recent.primaryDocument[row];
  return {
    id: `edgar:${accessionNumber}`,
    url: isSafeDocumentPath(document) ? `${folder}/${document}` : `${folder}/${accessionNumber}-index.htm`,
    accessionNumber,
    form: recent.form[row],
    filingDate: recent.filingDate[row],
    reportDate: recent.reportDate[row] || null,
    acceptedAt: new Date(recent.acceptanceDateTime[row]).toISOString(),
    description: recent.primaryDocDescription[row] || null,
  };
}

/**
 * A Form 4's primary document is the XSL-rendered page (".../xslF345X06/form4.xml"), which is the
 * link people should see. The raw XML sits at the same path without the "xsl…/" folder.
 */
function rawXmlUrl(filing: Filing): string {
  const raw = filing.url.replace(/\/xsl[^/]+\/([^/]+\.xml)$/, "/$1");
  if (!raw.endsWith(".xml")) {
    throw new EdgarError("invalid-response", `Form 4 has no XML document: ${filing.url}`, { url: filing.url });
  }
  return raw;
}

/** primaryDocument comes from SEC data, so it must be a plain relative path before it goes into a URL. */
function isSafeDocumentPath(document: string): boolean {
  return /^[\w./-]+$/.test(document) && !document.split("/").includes("..");
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** "AppName contact@email": at least one word that is an email and one that isn't. */
const userAgentSchema = z
  .string()
  .trim()
  .refine((value) => {
    const words = value.split(/\s+/);
    return words.some((word) => EMAIL.test(word)) && words.some((word) => !word.includes("@"));
  });

let shared: { userAgent: string; baseUrl: string | undefined; client: EdgarClient } | undefined;

/**
 * The process-wide client, built from SEC_USER_AGENT on first use (not at import, so builds need
 * no env). One client means one rate limiter for every request this process makes.
 */
export function getEdgarClient(): EdgarClient {
  const parsed = userAgentSchema.safeParse(process.env.SEC_USER_AGENT);
  if (!parsed.success) {
    // Never echo the value: it holds a contact email.
    throw new EdgarError("config", 'SEC_USER_AGENT must be set to "AppName contact@email", e.g. "StockSonar you@example.com".');
  }
  // Optional, for e2e only: the SEC hosts are replaced by a local fixture server.
  const baseUrl = process.env.EDGAR_BASE_URL?.trim() || undefined;
  if (shared?.userAgent !== parsed.data || shared.baseUrl !== baseUrl) {
    shared = { userAgent: parsed.data, baseUrl, client: createEdgarClient({ userAgent: parsed.data, baseUrl }) };
  }
  return shared.client;
}
