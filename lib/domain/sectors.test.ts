import { describe, expect, it } from "vitest";
import { sicToSector } from "./sectors";

describe("sicToSector", () => {
  it("lets a 4-digit override beat the 2-digit group", () => {
    expect(sicToSector("3571")).toBe("Technology"); // group 35 is Industrials
    expect(sicToSector("3674")).toBe("Technology"); // group 36 would be wrong for chips only by accident
    expect(sicToSector("7372")).toBe("Technology");
    expect(sicToSector("2834")).toBe("Healthcare"); // group 28 is Materials
    expect(sicToSector("2836")).toBe("Healthcare");
    expect(sicToSector("6798")).toBe("Real Estate"); // group 67 is Financials
    expect(sicToSector("3711")).toBe("Consumer"); // group 37 is Industrials
  });

  it("falls back to the 2-digit major group", () => {
    expect(sicToSector("1311")).toBe("Energy");
    expect(sicToSector("2911")).toBe("Energy");
    expect(sicToSector("2800")).toBe("Materials");
    expect(sicToSector("3523")).toBe("Industrials");
    expect(sicToSector("4813")).toBe("Communication");
    expect(sicToSector("4911")).toBe("Utilities");
    expect(sicToSector("5411")).toBe("Consumer");
    expect(sicToSector("6021")).toBe("Financials");
    expect(sicToSector("6512")).toBe("Real Estate");
    expect(sicToSector("8000")).toBe("Healthcare");
  });

  it("returns Other for a valid SIC with no mapping", () => {
    expect(sicToSector("9999")).toBe("Other");
  });

  it.each([null, undefined, "", "   ", "abc", "123", "12345", "35.1", "-357"])(
    "returns null (unclassified) for %j",
    (bad) => {
      expect(sicToSector(bad)).toBeNull();
    },
  );

  it("trims whitespace", () => {
    expect(sicToSector(" 3571 ")).toBe("Technology");
  });
});
