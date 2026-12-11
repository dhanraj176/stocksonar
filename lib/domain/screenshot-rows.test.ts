import { describe, expect, it } from "vitest";
import { validateScreenshotHoldings } from "./screenshot-rows";

describe("validateScreenshotHoldings", () => {
  it("validates rows that show a total cost, numbering them by position in the list", () => {
    const result = validateScreenshotHoldings([
      { ticker: "AAPL", shares: "3", totalCost: "500", perShareCost: null },
      { ticker: "MSFT", shares: "10.5", totalCost: "1234.56", perShareCost: null },
    ]);

    expect(result).toEqual({
      rows: [
        { rowNumber: 1, ticker: "AAPL", quantity: "3", costBasisCents: 50000 },
        { rowNumber: 2, ticker: "MSFT", quantity: "10.5", costBasisCents: 123456 },
      ],
      errors: [],
    });
  });

  it("turns a per-share-only cost into a row error and never invents a total", () => {
    const result = validateScreenshotHoldings([
      { ticker: "AAPL", shares: "3", totalCost: null, perShareCost: "150" },
      { ticker: "MSFT", shares: "2", totalCost: "400", perShareCost: null },
    ]);

    expect(result.rows).toEqual([
      { rowNumber: 2, ticker: "MSFT", quantity: "2", costBasisCents: 40000 },
    ]);
    expect(result.errors).toEqual([
      {
        rowNumber: 1,
        message:
          "The screenshot shows only a per-share cost for AAPL. Add the total cost to this row or use a CSV.",
      },
    ]);
  });

  it("makes a row with no cost at all a row error", () => {
    const result = validateScreenshotHoldings([
      { ticker: "AAPL", shares: "3", totalCost: null, perShareCost: null },
    ]);

    expect(result.rows).toEqual([]);
    expect(result.errors).toEqual([{ rowNumber: 1, message: "No cost basis found for AAPL." }]);
  });

  it("keeps errors in row order and still applies the shared rules", () => {
    const result = validateScreenshotHoldings([
      { ticker: "AAPL", shares: "1", totalCost: "$1,234.56", perShareCost: null },
      { ticker: "MSFT", shares: "1", totalCost: null, perShareCost: null },
      { ticker: "TSLA", shares: "1", totalCost: "10", perShareCost: null },
      { ticker: "TSLA", shares: "2", totalCost: "20", perShareCost: null },
    ]);

    expect(result.errors.map((error) => error.rowNumber)).toEqual([1, 2, 4]);
    expect(result.errors[0].message).toMatch(/plain number/);
    expect(result.errors[2].message).toBe("TSLA already appears on row 3.");
  });
});
