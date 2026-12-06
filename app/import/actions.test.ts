import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmImport, previewImport } from "./actions";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => ({
  lookupCik: vi.fn(),
  isFundTicker: vi.fn(),
  getMarketClient: vi.fn(),
  listMyPositions: vi.fn(),
  upsertMyPositions: vi.fn(),
  edgarError: undefined as Error | undefined,
}));

vi.mock("@/lib/data/edgar", () => ({
  getEdgarClient: () => {
    if (fake.edgarError) throw fake.edgarError;
    return { lookupCik: fake.lookupCik, isFundTicker: fake.isFundTicker };
  },
}));
vi.mock("@/lib/data/market", () => ({
  getMarketClient: () => {
    fake.getMarketClient();
    throw new Error("the import must never build a market client");
  },
}));
vi.mock("@/lib/db/positions", () => ({
  listMyPositions: fake.listMyPositions,
  upsertMyPositions: fake.upsertMyPositions,
}));

const KNOWN = new Set(["AAPL", "MSFT", "GOOG"]);
const CSV = "ticker,shares,cost_basis\nAAPL,1.5,100\nMSFT,2,200\n";

function csvForm(text: string, extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("file", new File([text], "holdings.csv", { type: "text/csv" }));
  Object.entries(extra).forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  fake.edgarError = undefined;
  fake.lookupCik.mockImplementation(async (ticker: string) => (KNOWN.has(ticker) ? "0000000001" : null));
  fake.isFundTicker.mockResolvedValue(false);
  fake.listMyPositions.mockResolvedValue([]);
  fake.upsertMyPositions.mockImplementation(async (rows: unknown[]) => rows.length);
});

describe("previewImport", () => {
  it("rejects a missing file or a non-file value without writing", async () => {
    const empty = new FormData();
    const text = new FormData();
    text.set("file", CSV);

    await expect(previewImport(undefined, empty)).resolves.toEqual({ error: "Choose a CSV file." });
    await expect(previewImport(undefined, text)).resolves.toEqual({ error: "Choose a CSV file." });
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("rejects an oversized file from File.size, before reading it", async () => {
    const big = new File(["x".repeat(200 * 1024 + 1)], "big.csv");
    const textSpy = vi.spyOn(big, "text");
    const data = new FormData();
    data.set("file", big);

    await expect(previewImport(undefined, data)).resolves.toEqual({
      error: "The file is too large: the limit is 200 KB.",
    });
    expect(textSpy).not.toHaveBeenCalled();
  });

  it("returns the preview and the CSV text, and writes nothing", async () => {
    fake.listMyPositions.mockResolvedValue([{ ticker: "MSFT" }, { ticker: "TSLA" }]);

    const result = await previewImport(undefined, csvForm(CSV));

    expect(result).toMatchObject({
      step: "preview",
      csvText: CSV,
      preview: {
        validRows: [
          { ticker: "AAPL", quantity: "1.5", costBasisCents: 10000, replacesExisting: false },
          { ticker: "MSFT", quantity: "2", costBasisCents: 20000, replacesExisting: true },
        ],
        errors: [],
        counts: { valid: 2, failed: 0, replacing: 1 },
      },
    });
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("reports a file-level error as an error, not a preview", async () => {
    const result = await previewImport(undefined, csvForm("shares,cost_basis\n1,1\n"));
    expect(result).toEqual({ error: "Missing a ticker column." });
  });

  it("lists failed rows and unknown tickers in the preview", async () => {
    const result = await previewImport(undefined, csvForm("ticker,shares,cost_basis\nAAPL,0,1\nNOPE,1,1\n"));

    expect(result).toMatchObject({
      step: "preview",
      preview: {
        validRows: [],
        errors: [
          { rowNumber: 2, message: "Shares must be greater than zero." },
          { rowNumber: 3, message: "NOPE is not a ticker we could find." },
        ],
      },
    });
  });
});

function confirmForm(csvText: string, extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("csv", csvText);
  Object.entries(extra).forEach(([key, value]) => data.set(key, value));
  return data;
}

describe("confirmImport: trusts only the CSV text", () => {
  it("re-parses and re-checks from the text and ignores client-supplied rows", async () => {
    const forged = JSON.stringify([{ ticker: "EVIL", quantity: "999", costBasisCents: 1 }]);

    const result = await confirmImport(
      undefined,
      confirmForm(CSV, { rows: forged, validRows: forged, ticker: "EVIL", quantity: "999" }),
    );

    expect(result).toEqual({ step: "done", imported: 2 });
    expect(fake.lookupCik).toHaveBeenCalledWith("AAPL");
    expect(fake.lookupCik).toHaveBeenCalledWith("MSFT");
    expect(fake.lookupCik).not.toHaveBeenCalledWith("EVIL");
    expect(fake.upsertMyPositions).toHaveBeenCalledOnce();
    expect(fake.upsertMyPositions).toHaveBeenCalledWith([
      { ticker: "AAPL", quantity: "1.5", costBasisCents: 10000 },
      { ticker: "MSFT", quantity: "2", costBasisCents: 20000 },
    ]);
  });

  it("rejects a missing csv field without checking or writing", async () => {
    await expect(confirmImport(undefined, new FormData())).resolves.toEqual({
      error: "Choose a CSV file.",
    });
    expect(fake.lookupCik).not.toHaveBeenCalled();
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });
});

describe("confirmImport: failed rows need an explicit skip", () => {
  const WITH_FAILURES = "ticker,shares,cost_basis\nAAPL,1,100\nNOPE,1,1\nMSFT,0,1\n";

  it.each([
    ["no skip field", {}],
    ["skip is not the checkbox value", { skip: "false" }],
    ["skip is empty", { skip: "" }],
  ])("refuses and writes nothing when rows failed and %s", async (_name, extra) => {
    const result = await confirmImport(undefined, confirmForm(WITH_FAILURES, extra));

    expect(result).toEqual({
      error: "2 rows failed. Tick “Skip 2 failed rows” to import the rest, or fix the file and upload it again.",
    });
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("uses the singular for one failed row", async () => {
    const result = await confirmImport(undefined, confirmForm("ticker,shares,cost_basis\nAAPL,1,1\nNOPE,1,1\n"));
    expect(result).toEqual({
      error: "1 row failed. Tick “Skip 1 failed row” to import the rest, or fix the file and upload it again.",
    });
  });

  it("a file with no failures needs no skip", async () => {
    await expect(confirmImport(undefined, confirmForm(CSV))).resolves.toEqual({
      step: "done",
      imported: 2,
    });
  });
});

describe("confirmImport: saving with skip", () => {
  it("saves only known, valid rows: not bad rows, unknown or unverified tickers", async () => {
    fake.isFundTicker.mockImplementation(async (ticker: string) => {
      if (ticker === "FLKY") throw new Error("429");
      return false;
    });
    const text = "ticker,shares,cost_basis\nAAPL,1,100\nNOPE,1,1\nFLKY,1,1\nMSFT,0,1\nGOOG,3,300\n";

    const result = await confirmImport(undefined, confirmForm(text, { skip: "on" }));

    expect(result).toEqual({ step: "done", imported: 2 });
    expect(fake.upsertMyPositions).toHaveBeenCalledOnce();
    expect(fake.upsertMyPositions).toHaveBeenCalledWith([
      { ticker: "AAPL", quantity: "1", costBasisCents: 10000 },
      { ticker: "GOOG", quantity: "3", costBasisCents: 30000 },
    ]);
  });

  it("reports the count the database actually wrote", async () => {
    fake.upsertMyPositions.mockResolvedValue(1);
    await expect(confirmImport(undefined, confirmForm(CSV))).resolves.toEqual({
      step: "done",
      imported: 1,
    });
  });
});

describe("confirmImport: nothing valid", () => {
  it("is an error, even with skip ticked, and never calls the database", async () => {
    const text = "ticker,shares,cost_basis\nNOPE,1,1\nAAPL,0,1\n";

    await expect(confirmImport(undefined, confirmForm(text, { skip: "on" }))).resolves.toEqual({
      error: "There are no valid rows to import.",
    });
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });
});

describe("ticker checking is not set up", () => {
  const NOT_SET_UP = { error: "Ticker checking is not set up. Try again later." };

  it("returns a friendly error from both actions when SEC_USER_AGENT is unset", async () => {
    fake.edgarError = new Error("config: a secret-bearing message that must not reach the user");

    await expect(previewImport(undefined, csvForm(CSV))).resolves.toEqual(NOT_SET_UP);
    await expect(confirmImport(undefined, confirmForm(CSV, { skip: "on" }))).resolves.toEqual(NOT_SET_UP);
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("does not swallow other failures, such as the signed-out redirect", async () => {
    fake.listMyPositions.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(previewImport(undefined, csvForm(CSV))).rejects.toThrow("NEXT_REDIRECT /login");
    await expect(confirmImport(undefined, confirmForm(CSV))).rejects.toThrow("NEXT_REDIRECT /login");
  });
});

describe("the import never uses the market data client", () => {
  it("does not construct it, even with MARKET_DATA_USER_IDS set", async () => {
    vi.stubEnv("MARKET_DATA_USER_IDS", "user-1");
    try {
      await previewImport(undefined, csvForm(CSV));
      await confirmImport(undefined, confirmForm(CSV, { skip: "on" }));
    } finally {
      vi.unstubAllEnvs();
    }

    expect(fake.getMarketClient).not.toHaveBeenCalled();
  });
});

describe("previewImport: file name", () => {
  it("returns the uploaded file's name so the preview can show it", async () => {
    const result = await previewImport(undefined, csvForm(CSV));

    expect(result).toMatchObject({ step: "preview", fileName: "holdings.csv" });
  });
});
