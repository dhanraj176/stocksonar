import Papa from "papaparse";
import { describe, expect, it, vi } from "vitest";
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

describe("parseHoldingsCsv: headers and formatting", () => {
  const expected = [{ rowNumber: 2, ticker: "AAPL", quantity: "3", costBasisCents: 50000 }];

  it.each([
    ["symbol,quantity,total cost", "AAPL,3,500"],
    ["Symbol, Qty ,Cost Basis", "AAPL,3,500"],
    ["TICKER,SHARES,COST_BASIS_TOTAL", "AAPL,3,500"],
    ["ticker,shares,total_cost", "AAPL,3,500"],
  ])("accepts the header aliases %s", (header, line) => {
    expect(parseHoldingsCsv(`${header}\n${line}\n`)).toMatchObject({ ok: true, rows: expected });
  });

  it("handles a BOM, CRLF line endings and extra columns in any order", () => {
    const text = "\uFEFFnotes,cost_basis,ticker,shares\r\nlong term,500,aapl,3\r\n";
    expect(parseHoldingsCsv(text)).toMatchObject({ ok: true, rows: expected, errors: [] });
  });
});

describe("parseHoldingsCsv: required columns", () => {
  it.each([
    ["shares,cost_basis", "ticker"],
    ["ticker,cost_basis", "shares"],
    ["ticker,shares", "cost basis"],
  ])("a file with header %s is a file error naming the missing %s column", (header, column) => {
    const result = parseHoldingsCsv(`${header}\nAAPL,1,1\n`);
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.error).toContain(column);
  });

  it("an ambiguous column (two headers for one field) is a file error", () => {
    const result = parseHoldingsCsv("ticker,symbol,shares,cost_basis\nAAPL,AAPL,1,1\n");
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.error).toMatch(/ticker.*more than one/i);
  });
});

describe("parseHoldingsCsv: per-share cost headers", () => {
  it.each(["per share", "Avg Cost", "average_cost"])(
    "a %s column is a file error saying the total is needed",
    (perShare) => {
      const result = parseHoldingsCsv(`ticker,shares,${perShare}\nAAPL,1,1\n`);
      expect(result).toEqual({
        ok: false,
        error: "Cost basis must be the total for the position, not per share.",
      });
    },
  );

  it("is still an error when a total cost column is also present", () => {
    const result = parseHoldingsCsv("ticker,shares,cost_basis,avg cost\nAAPL,1,1,1\n");
    expect(result).toMatchObject({ ok: false });
  });
});

const HEADER = "ticker,shares,cost_basis\n";

function rowErrors(lines: string) {
  const result = parseHoldingsCsv(HEADER + lines);
  if (!result.ok) throw new Error(`file error: ${result.error}`);
  return result;
}

describe("parseHoldingsCsv: ticker", () => {
  it("a blank or malformed ticker is a row error with its row number, and good rows survive", () => {
    const { rows, errors } = rowErrors("AAPL,1,1\n ,1,1\n1ABC,1,1\nTOOLONGTICKER,1,1\nMSFT,1,1\n");

    expect(rows.map((row) => row.ticker)).toEqual(["AAPL", "MSFT"]);
    expect(errors).toEqual([
      { rowNumber: 3, message: "Ticker is blank." },
      { rowNumber: 4, message: expect.stringContaining("not a valid ticker") },
      { rowNumber: 5, message: expect.stringContaining("not a valid ticker") },
    ]);
  });
});

describe("parseHoldingsCsv: share-class tickers", () => {
  it("stores BRK-B and BRK.B as the one ticker BRK.B, so the second is a duplicate-free single position", () => {
    expect(rowErrors("brk-b,1,1\n").rows[0].ticker).toBe("BRK.B");
    expect(rowErrors("BRK.B,1,1\n").rows[0].ticker).toBe("BRK.B");
  });
});

describe("parseHoldingsCsv: shares", () => {
  it.each([
    ["0", "greater than zero"],
    ["0.000000", "greater than zero"],
    ["-5", "plain positive number"],
    ["1.1234567", "6 decimal"],
    ["1e3", "plain positive number"],
    ["1,000", "plain positive number"],
    ["", "blank"],
  ])("shares %j is a row error", (shares, reason) => {
    const { rows, errors } = rowErrors(`AAPL,${JSON.stringify(shares)},1\n`);
    expect(rows).toEqual([]);
    expect(errors).toEqual([{ rowNumber: 2, message: expect.stringContaining(reason) }]);
  });

  it("keeps 12 whole digits and 6 decimals exactly", () => {
    expect(rowErrors("AAPL,123456789012.123456,1\n").rows[0].quantity).toBe("123456789012.123456");
  });
});

describe("parseHoldingsCsv: cost basis", () => {
  it.each([
    ["$1,234.56", "plain number like 1234.56"],
    ["$500", "plain number like 1234.56"],
    ["-5", "plain number like 1234.56"],
    ["1e3", "plain number like 1234.56"],
    ["", "blank"],
    ["90071992547409.92", "too large"],
  ])("cost basis %j is a row error", (cost, reason) => {
    const { rows, errors } = rowErrors(`AAPL,1,${JSON.stringify(cost)}\n`);
    expect(rows).toEqual([]);
    expect(errors).toEqual([{ rowNumber: 2, message: expect.stringContaining(reason) }]);
  });

  it("allows zero and converts dollars to integer cents without floats", () => {
    expect(rowErrors("AAPL,1,0\n").rows[0].costBasisCents).toBe(0);
    expect(rowErrors("AAPL,1,19.99\n").rows[0].costBasisCents).toBe(1999);
    expect(rowErrors("AAPL,1,0.29\n").rows[0].costBasisCents).toBe(29);
  });
});

describe("parseHoldingsCsv: duplicates", () => {
  it("a second row for the same ticker is a row error pointing at the first, including BRK-B vs BRK.B", () => {
    const { rows, errors } = rowErrors("AAPL,1,1\nMSFT,1,1\naapl,2,2\nBRK.B,1,1\nBRK-B,1,1\n");

    expect(rows.map((row) => row.ticker)).toEqual(["AAPL", "MSFT", "BRK.B"]);
    expect(errors).toEqual([
      { rowNumber: 4, message: "AAPL already appears on row 2." },
      { rowNumber: 6, message: "BRK.B already appears on row 5." },
    ]);
  });

  it("a duplicate of a row that itself failed validation is not a duplicate", () => {
    const { rows, errors } = rowErrors("AAPL,0,1\nAAPL,1,1\n");
    expect(rows.map((row) => row.rowNumber)).toEqual([3]);
    expect(errors).toHaveLength(1);
  });
});

describe("parseHoldingsCsv: column count", () => {
  it("a row with too few or too many cells is a row error, not a crash", () => {
    const { rows, errors } = rowErrors("AAPL,1\nMSFT,1,1\nGOOG,1,1,oops\n");

    expect(rows.map((row) => row.ticker)).toEqual(["MSFT"]);
    expect(errors).toEqual([
      { rowNumber: 2, message: "Expected 3 columns but found 2." },
      { rowNumber: 4, message: "Expected 3 columns but found 4." },
    ]);
  });

  it("a quoted comma stays inside one cell", () => {
    const text = 'ticker,shares,cost_basis,notes\nAAPL,1,1,"long, term"\n';
    expect(parseHoldingsCsv(text)).toMatchObject({ ok: true, errors: [] });
  });
});

describe("parseHoldingsCsv: blank lines", () => {
  it("skips blank lines but they still count, so row numbers match a spreadsheet", () => {
    const text = "ticker,shares,cost_basis\n\nAAPL,1,1\n\n\nMSFT,0,1\n   \nGOOG,1,1\n\n";
    const { rows, errors } = rowErrors(text.slice("ticker,shares,cost_basis\n".length));

    expect(rows.map((row) => [row.ticker, row.rowNumber])).toEqual([
      ["AAPL", 3],
      ["GOOG", 8],
    ]);
    expect(errors.map((error) => error.rowNumber)).toEqual([6]);
  });
});

describe("parseHoldingsCsv: limits", () => {
  const manyRows = (count: number) =>
    Array.from({ length: count }, (_, i) => `T${i.toString(36).toUpperCase()},1,1`).join("\n");

  it("accepts exactly 500 data rows, with a trailing newline", () => {
    const result = parseHoldingsCsv(`${HEADER}${manyRows(500)}\n`);
    expect(result).toMatchObject({ ok: true, errors: [] });
    expect(result.ok && result.rows).toHaveLength(500);
  });

  it("rejects more than 500 data rows as a file error", () => {
    expect(parseHoldingsCsv(`${HEADER}${manyRows(501)}\n`)).toEqual({
      ok: false,
      error: "Too many rows: the limit is 500 positions per file.",
    });
  });

  it("bounds the parse, so a huge file is never fully parsed", () => {
    const parse = vi.spyOn(Papa, "parse");
    parseHoldingsCsv(`${HEADER}${manyRows(501)}\n`);
    expect(parse).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ preview: 502 }));
    parse.mockRestore();
  });

  it.each(["", "\n\n", HEADER, `${HEADER}\n\n  \n`])("%j has no data rows", (text) => {
    expect(parseHoldingsCsv(text)).toEqual({ ok: false, error: "The file has no data rows." });
  });

  it("rejects a file over 200 KB before parsing it", () => {
    const parse = vi.spyOn(Papa, "parse");
    const text = `${HEADER}AAPL,1,1\n${"x".repeat(200 * 1024)}`;
    expect(parseHoldingsCsv(text)).toEqual({
      ok: false,
      error: "The file is too large: the limit is 200 KB.",
    });
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });
});

describe("parseHoldingsCsv: echoed cell text", () => {
  it("caps the length and strips control characters in error messages", () => {
    const hostile = `A\u0000B\u001b[31m${"Z".repeat(500)}`;
    const { errors } = rowErrors(`${hostile},1,1\n`);

    expect(errors).toHaveLength(1);
    expect(errors[0].message).not.toMatch(/[\u0000-\u001f\u007f]/);
    expect(errors[0].message.length).toBeLessThan(80);
    expect(errors[0].message).toContain("…");
  });
});
