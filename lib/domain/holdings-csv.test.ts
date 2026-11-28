import { describe, expect, it } from "vitest";
import { parseHoldingsCsv } from "./holdings-csv";

describe("parseHoldingsCsv: valid file", () => {
  it("gives one row per line, with shares kept as exact strings and cost in cents", () => {
    const result = parseHoldingsCsv("ticker,shares,cost_basis\nAAPL,0.123456,1234.56\nMSFT,10.5,0\n");

    expect(result).toEqual({
      ok: true,
      rows: [
        { rowNumber: 2, ticker: "AAPL", quantity: "0.123456", costBasisCents: 123456 },
        { rowNumber: 3, ticker: "MSFT", quantity: "10.5", costBasisCents: 0 },
      ],
      errors: [],
    });
  });
});
