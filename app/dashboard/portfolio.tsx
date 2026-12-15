import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/status-message";
import { linkClasses } from "@/components/ui/link-classes";
import { Table, Td, Th } from "@/components/ui/table";
import { getPortfolioSnapshot, type SnapshotRow } from "@/lib/db/portfolio-snapshot";
import { listMyTheses } from "@/lib/db/theses";
import { formatBps, formatCents, formatShares, formatUtcTimestamp } from "@/lib/domain/format";
import { summarizePositions } from "@/lib/domain/summarize-positions";
import type { Verdict } from "@/lib/domain/thesis";
import { parseTicker } from "@/lib/domain/ticker";
import { SummaryRow } from "./summary-row";
import { ThesisBadge } from "./thesis-badge";

// A thin render of the snapshot: all math and rules live in lib/domain. The summary row is computed
// from the positions already loaded, at cost, so it needs no query of its own.
export async function Portfolio() {
  // Quotes, positions and the token-expiry check all read the clock: keep them out of the cached shell.
  await connection();
  const [snapshot, verdicts] = await Promise.all([getPortfolioSnapshot(), loadVerdicts()]);

  const empty = snapshot.marketData === "disabled" ? snapshot.positions.length === 0 : snapshot.rows.length === 0;
  if (empty) {
    return (
      <Card>
        <p className="text-sm text-muted">No positions yet. Import your holdings to see your portfolio.</p>
      </Card>
    );
  }

  if (snapshot.marketData === "disabled") {
    return (
      <>
        <SummaryRow summary={summarizePositions(snapshot.positions)} includeTotalCost />
        <Card title="Your positions">
          <p className="text-sm text-muted">
            Market data isn&apos;t enabled for your account yet, so positions are shown at cost.
          </p>
          <Table>
            <thead>
              <tr>
                <Th>Ticker</Th>
                <Th numeric>Shares</Th>
                <Th numeric>Cost basis</Th>
              </tr>
            </thead>
            <tbody>
              {snapshot.positions.map((p) => (
                <tr key={p.ticker}>
                  <Td className="font-medium">
                    <TickerLink ticker={p.ticker} verdicts={verdicts} />
                  </Td>
                  <Td numeric>{formatShares(p.quantity)}</Td>
                  <Td numeric>{formatCents(p.costBasisCents)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </>
    );
  }

  const { rows, totals, unpricedTickers, warnings } = snapshot;

  return (
    <>
      {/* No Total cost tile here: the totals below already show Cost basis. */}
      <SummaryRow summary={summarizePositions(rows)} includeTotalCost={false} />
      <Card title="Your portfolio">
        {totals ? (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-line px-3 py-2">
              <dt className="text-sm text-muted">Total value</dt>
              <dd className="text-xl font-semibold tabular-nums">{formatCents(totals.valueCents)}</dd>
            </div>
            <div className="rounded-md border border-line px-3 py-2">
              <dt className="text-sm text-muted">Cost basis</dt>
              <dd className="text-xl font-semibold tabular-nums">{formatCents(totals.costBasisCents)}</dd>
            </div>
            <div className="rounded-md border border-line px-3 py-2">
              <dt className="text-sm text-muted">Gain / loss</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {formatCents(totals.gainCents, { signed: true })}{" "}
                <span className="text-base">
                  ({totals.percentBps === null ? "n/a" : formatBps(totals.percentBps, { signed: true })})
                </span>
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted">No prices are available right now, so there are no totals.</p>
        )}

        {warnings.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Concentration warnings">
            {warnings.map((w) => (
              <li key={w.kind === "position" ? `p-${w.ticker}` : `s-${w.sector}`}>
                <Notice tone="warning">{w.message}</Notice>
              </li>
            ))}
          </ul>
        )}

        {/* Below sm the table has 3 columns so it fits a phone: Ticker (shares under it), Value ("as of"
          under it) and Gain / loss (percent under it), with 8px cell padding. From sm up it's the full
          6-column table with the usual padding. The [&_td] variants beat the cells' own px-3. */}
        <Table className="[&_td]:px-2 [&_th]:px-2 sm:[&_td]:px-3 sm:[&_th]:px-3">
          <thead>
            <tr>
              <Th>Ticker</Th>
              <Th numeric className={wide}>
                Shares
              </Th>
              <Th numeric className={wide}>
                Price
              </Th>
              <Th numeric>Value</Th>
              <Th numeric className={wide}>
                Cost basis
              </Th>
              <Th numeric>Gain / loss</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <PositionRowView key={row.ticker} row={row} verdicts={verdicts} />
            ))}
          </tbody>
        </Table>

        <p className="text-xs text-muted">Prices may be delayed. Each price shows when it was last updated.</p>
        {unpricedTickers.length > 0 && (
          <p className="text-xs text-muted">
            Left out of the totals and allocation checks because no price was available: {unpricedTickers.join(", ")}.
          </p>
        )}
      </Card>
    </>
  );
}

// Cells shown only from sm up; below sm their content moves under another cell as a small line.
const wide = "hidden sm:table-cell";
const phoneLine = "block text-xs font-normal text-muted sm:hidden";

/** Canonical ticker → its thesis verdict (null: saved, not checked). null when theses can't be read. */
type Verdicts = Map<string, Verdict | null> | null;

// Badges are extra: if the theses can't be read, the portfolio still renders, without them.
async function loadVerdicts(): Promise<Verdicts> {
  try {
    const theses = await listMyTheses();
    return new Map(theses.map((thesis) => [thesis.ticker, thesis.verdict]));
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}

// The ticker links to its report, never prefetched (a report can start model calls), with the
// thesis badge under it. Positions store BRK.B and theses BRK-B, so both go through parseTicker;
// a stored ticker it rejects gets no link and no badge.
function TickerLink({ ticker, verdicts }: { ticker: string; verdicts: Verdicts }) {
  const canonical = parseTicker(ticker);
  if (canonical === null) return <>{ticker}</>;
  return (
    <span className="flex flex-col items-start gap-1">
      <Link href={`/reports/${canonical}`} prefetch={false} className={linkClasses}>
        {ticker}
      </Link>
      {verdicts && (
        <ThesisBadge
          ticker={canonical}
          verdict={verdicts.has(canonical) ? (verdicts.get(canonical) ?? null) : "none"}
        />
      )}
    </span>
  );
}

function TickerCell({ row, verdicts }: { row: SnapshotRow; verdicts: Verdicts }) {
  const shares = formatShares(row.quantity);
  return (
    <Td className="font-medium">
      <TickerLink ticker={row.ticker} verdicts={verdicts} />
      <span className={phoneLine}>
        {shares} {shares === "1" ? "share" : "shares"}
      </span>
    </Td>
  );
}

function PositionRowView({ row, verdicts }: { row: SnapshotRow; verdicts: Verdicts }) {
  if (row.priceCents === null || row.valueCents === null || row.gainCents === null) {
    return (
      <tr>
        <TickerCell row={row} verdicts={verdicts} />
        <Td numeric className={wide}>
          {formatShares(row.quantity)}
        </Td>
        {/* Spans Price and Value from sm up; below sm Price is hidden, so it fills Value alone. */}
        <Td colSpan={2} className={`${wide} text-muted`}>
          price unavailable
        </Td>
        <Td className="text-muted sm:hidden">price unavailable</Td>
        <Td numeric className={wide}>
          {formatCents(row.costBasisCents)}
        </Td>
        <Td numeric>n/a</Td>
      </tr>
    );
  }

  const asOf = row.asOf ? `as of ${formatUtcTimestamp(row.asOf)}` : null;
  const percent = row.percentBps === null ? "n/a" : formatBps(row.percentBps, { signed: true });
  return (
    <tr>
      <TickerCell row={row} verdicts={verdicts} />
      <Td numeric className={wide}>
        {formatShares(row.quantity)}
      </Td>
      <Td numeric className={wide}>
        {formatCents(row.priceCents)}
        {asOf && <div className="text-xs text-muted">{asOf}</div>}
      </Td>
      <Td numeric>
        {formatCents(row.valueCents)}
        {asOf && <span className={phoneLine}>{asOf}</span>}
      </Td>
      <Td numeric className={wide}>
        {formatCents(row.costBasisCents)}
      </Td>
      <Td numeric className="whitespace-nowrap">
        {formatCents(row.gainCents, { signed: true })}
        <span className="hidden sm:inline"> ({percent})</span>
        <span className={phoneLine}>{percent}</span>
      </Td>
    </tr>
  );
}
