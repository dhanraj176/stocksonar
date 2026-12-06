import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmScreenshotImport, previewScreenshot } from "./actions";

vi.mock("server-only", () => ({}));

const fake = vi.hoisted(() => ({
  requireUser: vi.fn(),
  readScreenshot: vi.fn(),
  lookupCik: vi.fn(),
  isFundTicker: vi.fn(),
  listMyPositions: vi.fn(),
  upsertMyPositions: vi.fn(),
}));

vi.mock("@/lib/db/current-user", () => ({ requireUser: fake.requireUser }));
vi.mock("@/lib/agents/screenshot-reader", () => ({ readScreenshot: fake.readScreenshot }));
vi.mock("@/lib/data/edgar", () => ({
  getEdgarClient: () => ({ lookupCik: fake.lookupCik, isFundTicker: fake.isFundTicker }),
}));
vi.mock("@/lib/db/positions", () => ({
  listMyPositions: fake.listMyPositions,
  upsertMyPositions: fake.upsertMyPositions,
}));

const ALLOWED = "5d2e8c7a-1b34-4c6f-9a0d-3e8f7b6a2c11";
const OTHER = "0b9f3a52-6c1e-4f0a-8d3e-2a7c5e9b1d44";
const NOT_ENABLED = {
  error: "Screenshot import isn't enabled for your account yet. Use a CSV.",
};
const KNOWN = new Set(["AAPL", "MSFT", "GOOG"]);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4];
const aapl = { ticker: "AAPL", shares: "1.5", totalCost: "100", perShareCost: null };
const msft = { ticker: "MSFT", shares: "2", totalCost: "200", perShareCost: null };

function imageForm(bytes: number[] | Uint8Array = PNG, name = "holdings.png", extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("file", new File([new Uint8Array(bytes)], name, { type: "image/png" }));
  Object.entries(extra).forEach(([key, value]) => data.set(key, value));
  return data;
}

function candidatesForm(candidates: unknown, extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("candidates", typeof candidates === "string" ? candidates : JSON.stringify(candidates));
  Object.entries(extra).forEach(([key, value]) => data.set(key, value));
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", ALLOWED);
  fake.requireUser.mockResolvedValue({ id: ALLOWED, email: null });
  fake.readScreenshot.mockResolvedValue({ ok: true, holdings: [aapl, msft] });
  fake.lookupCik.mockImplementation(async (ticker: string) => (KNOWN.has(ticker) ? "0000000001" : null));
  fake.isFundTicker.mockResolvedValue(false);
  fake.listMyPositions.mockResolvedValue([]);
  fake.upsertMyPositions.mockImplementation(async (rows: unknown[]) => rows.length);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the allowlist gate", () => {
  it("refuses a signed-in user who is not allowlisted before reading the file or calling the model, whatever the file", async () => {
    fake.requireUser.mockResolvedValue({ id: OTHER, email: null });
    const big = new File(["x".repeat(3 * 1024 * 1024 + 1)], "big.gif");
    const arrayBuffer = vi.spyOn(big, "arrayBuffer");
    const bigForm = new FormData();
    bigForm.set("file", big);

    await expect(previewScreenshot(undefined, bigForm)).resolves.toEqual(NOT_ENABLED);
    await expect(previewScreenshot(undefined, imageForm([1, 2, 3], "x.png"))).resolves.toEqual(NOT_ENABLED);
    await expect(previewScreenshot(undefined, new FormData())).resolves.toEqual(NOT_ENABLED);

    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(fake.readScreenshot).not.toHaveBeenCalled();
    expect(fake.lookupCik).not.toHaveBeenCalled();
  });

  it("refuses everyone when the allowlist is unset", async () => {
    vi.stubEnv("SCREENSHOT_IMPORT_USER_IDS", "");

    await expect(previewScreenshot(undefined, imageForm())).resolves.toEqual(NOT_ENABLED);
    expect(fake.readScreenshot).not.toHaveBeenCalled();
  });

  it("blocks confirmScreenshotImport too, so rows cannot be saved by posting candidates directly", async () => {
    fake.requireUser.mockResolvedValue({ id: OTHER, email: null });

    await expect(confirmScreenshotImport(undefined, candidatesForm([aapl]))).resolves.toEqual(NOT_ENABLED);

    expect(fake.lookupCik).not.toHaveBeenCalled();
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });
});

describe("previewScreenshot: input checks before any model call", () => {
  it("throws for a signed-out user, so no model credits are spent", async () => {
    fake.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(previewScreenshot(undefined, imageForm())).rejects.toThrow("NEXT_REDIRECT /login");
    expect(fake.readScreenshot).not.toHaveBeenCalled();
  });

  it("rejects a missing file or a non-file value", async () => {
    const text = new FormData();
    text.set("file", "AAPL,1,1");

    await expect(previewScreenshot(undefined, new FormData())).resolves.toEqual({ error: "Choose a screenshot." });
    await expect(previewScreenshot(undefined, text)).resolves.toEqual({ error: "Choose a screenshot." });
    expect(fake.readScreenshot).not.toHaveBeenCalled();
  });

  it("rejects an oversized file from File.size, before reading it", async () => {
    const big = new File(["x".repeat(3 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    const arrayBuffer = vi.spyOn(big, "arrayBuffer");
    const data = new FormData();
    data.set("file", big);

    await expect(previewScreenshot(undefined, data)).resolves.toEqual({
      error: "The screenshot is too large: the limit is 3 MB.",
    });
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(fake.readScreenshot).not.toHaveBeenCalled();
  });

  it("rejects a file whose bytes are not PNG, JPEG or WebP, whatever its name and type say", async () => {
    await expect(previewScreenshot(undefined, imageForm([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], "x.png"))).resolves.toEqual({
      error: "Use a PNG, JPEG or WebP screenshot.",
    });
    expect(fake.readScreenshot).not.toHaveBeenCalled();
  });
});

describe("previewScreenshot: the preview", () => {
  it("returns the file name, preview and candidates, sends the image to the model, and writes nothing", async () => {
    fake.listMyPositions.mockResolvedValue([{ ticker: "MSFT" }]);

    const result = await previewScreenshot(undefined, imageForm());

    expect(result).toMatchObject({
      step: "preview",
      source: "screenshot",
      fileName: "holdings.png",
      candidates: [aapl, msft],
      preview: {
        validRows: [
          { rowNumber: 1, ticker: "AAPL", quantity: "1.5", costBasisCents: 10000, replacesExisting: false },
          { rowNumber: 2, ticker: "MSFT", quantity: "2", costBasisCents: 20000, replacesExisting: true },
        ],
        errors: [],
        counts: { valid: 2, failed: 0, replacing: 1 },
      },
    });
    expect(fake.readScreenshot).toHaveBeenCalledOnce();
    const [image] = fake.readScreenshot.mock.calls[0];
    expect(image.mimeType).toBe("image/png");
    expect(Array.from(image.bytes)).toEqual(PNG);
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("never puts the image bytes in the returned state", async () => {
    const result = await previewScreenshot(undefined, imageForm());

    expect(JSON.stringify(result)).not.toContain(Buffer.from(new Uint8Array(PNG)).toString("base64"));
    expect(JSON.stringify(result)).not.toContain("137,80,78,71");
  });

  it("turns a bad row into a row error and still previews the rest", async () => {
    fake.readScreenshot.mockResolvedValue({
      ok: true,
      holdings: [
        { ticker: "AAPL", shares: "1", totalCost: null, perShareCost: "150" },
        msft,
        { ticker: "NOPE", shares: "1", totalCost: "5", perShareCost: null },
      ],
    });

    const result = await previewScreenshot(undefined, imageForm());

    expect(result).toMatchObject({
      step: "preview",
      preview: {
        validRows: [{ rowNumber: 2, ticker: "MSFT" }],
        errors: [
          {
            rowNumber: 1,
            message:
              "The screenshot shows only a per-share cost for AAPL. Add the total cost to this row or use a CSV.",
          },
          { rowNumber: 3, message: "NOPE is not a ticker we could find." },
        ],
        counts: { valid: 1, failed: 2 },
      },
    });
  });

  it("passes the reader's file-level error through as an error", async () => {
    fake.readScreenshot.mockResolvedValue({
      ok: false,
      error: "Could not read that screenshot. Try a clearer one or use a CSV.",
    });

    await expect(previewScreenshot(undefined, imageForm())).resolves.toEqual({
      error: "Could not read that screenshot. Try a clearer one or use a CSV.",
    });
  });

  it("says so when no holdings were found", async () => {
    fake.readScreenshot.mockResolvedValue({ ok: true, holdings: [] });

    await expect(previewScreenshot(undefined, imageForm())).resolves.toEqual({
      error: "No holdings found in that screenshot. Try a clearer one or use a CSV.",
    });
  });
});

describe("confirmScreenshotImport: trusts only the candidates", () => {
  it("re-validates from the candidates JSON, ignores extra client fields and never calls the model", async () => {
    const forged = JSON.stringify([{ ticker: "EVIL", quantity: "999", costBasisCents: 1 }]);
    const tampered = [{ ...aapl, costBasisCents: 1, quantity: "999", source: "manual" }, msft];

    const result = await confirmScreenshotImport(
      undefined,
      candidatesForm(tampered, { rows: forged, validRows: forged, ticker: "EVIL", csv: "x" }),
    );

    expect(result).toEqual({ step: "done", imported: 2 });
    expect(fake.readScreenshot).not.toHaveBeenCalled();
    expect(fake.lookupCik).not.toHaveBeenCalledWith("EVIL");
    expect(fake.upsertMyPositions).toHaveBeenCalledOnce();
    expect(fake.upsertMyPositions).toHaveBeenCalledWith(
      [
        { ticker: "AAPL", quantity: "1.5", costBasisCents: 10000 },
        { ticker: "MSFT", quantity: "2", costBasisCents: 20000 },
      ],
      "screenshot",
    );
  });

  it("rejects a missing candidates field without checking or writing", async () => {
    await expect(confirmScreenshotImport(undefined, new FormData())).resolves.toEqual({
      error: "Choose a screenshot.",
    });
    expect(fake.lookupCik).not.toHaveBeenCalled();
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("refuses when rows failed and skip is not ticked, and writes nothing", async () => {
    const withFailures = [aapl, { ...msft, shares: "0" }, { ticker: "NOPE", shares: "1", totalCost: "1", perShareCost: null }];

    const skips: Record<string, string>[] = [{}, { skip: "false" }, { skip: "" }];
    for (const extra of skips) {
      await expect(confirmScreenshotImport(undefined, candidatesForm(withFailures, extra))).resolves.toEqual({
        error: "2 rows failed. Tick “Skip 2 failed rows” to import the rest, or fix the file and upload it again.",
      });
    }
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it("saves only known valid rows with source screenshot and returns the count", async () => {
    fake.isFundTicker.mockImplementation(async (ticker: string) => {
      if (ticker === "FLKY") throw new Error("429");
      return false;
    });
    const candidates = [
      aapl,
      { ticker: "NOPE", shares: "1", totalCost: "1", perShareCost: null },
      { ticker: "FLKY", shares: "1", totalCost: "1", perShareCost: null },
      { ticker: "MSFT", shares: "1", totalCost: null, perShareCost: "5" },
      { ticker: "GOOG", shares: "3", totalCost: "300", perShareCost: null },
    ];

    const result = await confirmScreenshotImport(undefined, candidatesForm(candidates, { skip: "on" }));

    expect(result).toEqual({ step: "done", imported: 2 });
    expect(fake.upsertMyPositions).toHaveBeenCalledWith(
      [
        { ticker: "AAPL", quantity: "1.5", costBasisCents: 10000 },
        { ticker: "GOOG", quantity: "3", costBasisCents: 30000 },
      ],
      "screenshot",
    );
  });

  it("is an error, even with skip ticked, when nothing is valid", async () => {
    const candidates = [{ ticker: "NOPE", shares: "1", totalCost: "1", perShareCost: null }];

    await expect(confirmScreenshotImport(undefined, candidatesForm(candidates, { skip: "on" }))).resolves.toEqual({
      error: "There are no valid rows to import.",
    });
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });
});

describe("confirmScreenshotImport: tampered candidates", () => {
  it.each([
    ["a bad ticker", [{ ...aapl, ticker: "A$$" }]],
    ["seven decimal places", [{ ...aapl, shares: "1.1234567" }]],
    ["a $ in the cost", [{ ...aapl, totalCost: "$100" }]],
  ])("turns %s into a row error and writes nothing", async (_name, candidates) => {
    const result = await confirmScreenshotImport(undefined, candidatesForm(candidates));

    expect(result).toMatchObject({ error: expect.stringContaining("1 row failed") });
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });

  it.each([
    ["more than 500 candidates", Array.from({ length: 501 }, () => aapl)],
    ["malformed JSON", "[{not json"],
    ["a non-array", { holdings: [aapl] }],
    ["a missing field", [{ ticker: "AAPL", shares: "1" }]],
    ["a number instead of a string", [{ ...aapl, shares: 1.5 }]],
    ["an over-long field", [{ ...aapl, ticker: "A".repeat(500) }]],
  ])("rejects %s as an error and writes nothing", async (_name, candidates) => {
    const result = await confirmScreenshotImport(undefined, candidatesForm(candidates, { skip: "on" }));

    expect(result).toEqual({ error: "Could not read the screenshot rows. Upload the screenshot again." });
    expect(fake.lookupCik).not.toHaveBeenCalled();
    expect(fake.upsertMyPositions).not.toHaveBeenCalled();
  });
});
