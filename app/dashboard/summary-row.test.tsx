import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { summarizePositions } from "@/lib/domain/summarize-positions";
import { SummaryRow } from "./summary-row";

const summary = summarizePositions([
  { ticker: "AAPL", costBasisCents: 150_000 },
  { ticker: "BRK.B", costBasisCents: 100_050 },
]);

function labels(html: string): string[] {
  return [...html.matchAll(/<dt\b[^>]*>([^<]*)<\/dt>/g)].map((m) => m[1]);
}

describe("SummaryRow", () => {
  it("shows Holdings, Total cost and Largest position when the total cost is included", () => {
    const html = renderToStaticMarkup(<SummaryRow summary={summary} includeTotalCost />);
    expect(labels(html)).toEqual(["Holdings", "Total cost", "Largest position"]);
    expect(html).toContain("$2,500.50");
  });

  it("shows the largest position's ticker as the value and its share as the line under it", () => {
    const html = renderToStaticMarkup(<SummaryRow summary={summary} includeTotalCost />);
    const tile = html.match(/<dt\b[^>]*>Largest position<\/dt><dd\b[^>]*>([^<]*)<\/dd><dd\b[^>]*>([^<]*)<\/dd>/);
    expect(tile?.slice(1)).toEqual(["AAPL", "60% of cost"]);
    expect(html).not.toContain("·");
  });

  it("drops the Total cost tile when it's left out (market data on: the portfolio card has Cost basis)", () => {
    const html = renderToStaticMarkup(<SummaryRow summary={summary} includeTotalCost={false} />);
    expect(labels(html)).toEqual(["Holdings", "Largest position"]);
    expect(html).not.toContain("$2,500.50");
    expect(html).not.toContain("lg:grid-cols-3");
  });

  it("renders nothing when there are no positions", () => {
    expect(renderToStaticMarkup(<SummaryRow summary={summarizePositions([])} includeTotalCost />)).toBe("");
  });
});
