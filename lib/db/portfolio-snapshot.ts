import "server-only";
import { getEdgarClient } from "@/lib/data/edgar";
import { getMarketClient } from "@/lib/data/market";
import { canUseMarketData } from "@/lib/data/market-access";
import {
  allocationWarnings,
  summarizePortfolio,
  type AllocationWarning,
  type PortfolioTotals,
  type PositionSummary,
} from "@/lib/domain/portfolio";
import { sicToSector, type Sector } from "@/lib/domain/sectors";
import { requireUser } from "./current-user";
import { listMyPositions } from "./positions";

export type SnapshotRow = PositionSummary & {
  /** When the quote's price was set (UTC ISO string), or null when unpriced. */
  asOf: string | null;
  sector: Sector | null;
};

export type PortfolioSnapshot =
  | {
      /** This account may not use Finnhub data yet: positions at cost, no value or gain/loss. */
      marketData: "disabled";
      positions: { ticker: string; quantity: string; costBasisCents: number }[];
    }
  | {
      marketData: "enabled";
      rows: SnapshotRow[];
      totals: PortfolioTotals | null;
      unpricedTickers: string[];
      warnings: AllocationWarning[];
    };

type PriceInfo = { priceCents: number; asOf: string };

// A failed or unknown quote is "unpriced", never an error: one bad ticker must not sink the page.
async function fetchPrice(ticker: string): Promise<PriceInfo | null> {
  try {
    const quote = await getMarketClient().getQuote(ticker);
    return quote ? { priceCents: quote.priceCents, asOf: quote.asOf } : null;
  } catch {
    return null;
  }
}

// Any failure, a missing CIK or a missing SIC all mean "unclassified" (null).
async function fetchSector(ticker: string): Promise<Sector | null> {
  try {
    const edgar = getEdgarClient();
    const cik = await edgar.lookupCik(ticker);
    if (cik === null) return null;
    return sicToSector((await edgar.getCompanyProfile(cik)).sic);
  } catch {
    return null;
  }
}

/** The signed-in user's positions, priced and classified, with totals and concentration warnings. */
export async function getPortfolioSnapshot(): Promise<PortfolioSnapshot> {
  const user = await requireUser();
  const positions = await listMyPositions();

  if (!canUseMarketData(user.id)) {
    return {
      marketData: "disabled",
      positions: positions.map((p) => ({
        ticker: p.ticker,
        quantity: p.quantity,
        costBasisCents: p.cost_basis_cents,
      })),
    };
  }

  const prices = await Promise.all(positions.map((p) => fetchPrice(p.ticker)));
  const summary = summarizePortfolio(
    positions.map((p, i) => ({
      ticker: p.ticker,
      quantity: p.quantity,
      costBasisCents: p.cost_basis_cents,
      priceCents: prices[i]?.priceCents ?? null,
    })),
  );

  // Unpriced positions are out of every total, so their sector would not matter.
  const sectors = await Promise.all(
    summary.positions.map((p) => (p.priceCents === null ? null : fetchSector(p.ticker))),
  );
  const rows = summary.positions.map(
    (p, i): SnapshotRow => ({ ...p, asOf: prices[i]?.asOf ?? null, sector: sectors[i] ?? null }),
  );

  return {
    marketData: "enabled",
    rows,
    totals: summary.totals,
    unpricedTickers: summary.unpricedTickers,
    warnings: allocationWarnings(rows),
  };
}
