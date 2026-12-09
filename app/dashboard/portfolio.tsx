import { connection } from "next/server";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/status-message";
import { Table, Td, Th } from "@/components/ui/table";
import { getPortfolioSnapshot, type SnapshotRow } from "@/lib/db/portfolio-snapshot";
import { formatBps, formatCents, formatShares, formatUtcTimestamp } from "@/lib/domain/format";

// A thin render of the snapshot: all math and rules live in lib/domain.
export async function Portfolio() {
  // Quotes, positions and the token-expiry check all read the clock: keep them out of the cached shell.
  await connection();
  const snapshot = await getPortfolioSnapshot();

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
                <Td className="font-medium">{p.ticker}</Td>
                <Td numeric>{formatShares(p.quantity)}</Td>
                <Td numeric>{formatCents(p.costBasisCents)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    );
  }

  const { rows, totals, unpricedTickers, warnings } = snapshot;

  return (
    <Card title="Your portfolio">
      {totals ? (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-border px-3 py-2">
            <dt className="text-sm text-muted">Total value</dt>
            <dd className="text-xl font-semibold tabular-nums">{formatCents(totals.valueCents)}</dd>
          </div>
          <div className="rounded-md border border-border px-3 py-2">
            <dt className="text-sm text-muted">Cost basis</dt>
            <dd className="text-xl font-semibold tabular-nums">{formatCents(totals.costBasisCents)}</dd>
          </div>
          <div className="rounded-md border border-border px-3 py-2">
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

      <Table>
        <thead>
          <tr>
            <Th>Ticker</Th>
            <Th numeric>Shares</Th>
            <Th numeric>Price</Th>
            <Th numeric>Value</Th>
            <Th numeric>Cost basis</Th>
            <Th numeric>Gain / loss</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <PositionRowView key={row.ticker} row={row} />
          ))}
        </tbody>
      </Table>

      <p className="text-xs text-muted">Prices may be delayed. Each price shows when it was last updated.</p>
      {unpricedTickers.length > 0 && (
        <p className="text-xs text-muted">
          Left out of the totals and allocation checks because no price was available:{" "}
          {unpricedTickers.join(", ")}.
        </p>
      )}
    </Card>
  );
}

function PositionRowView({ row }: { row: SnapshotRow }) {
  if (row.priceCents === null || row.valueCents === null || row.gainCents === null) {
    return (
      <tr>
        <Td className="font-medium">{row.ticker}</Td>
        <Td numeric>{formatShares(row.quantity)}</Td>
        <Td colSpan={2} className="text-muted">
          price unavailable
        </Td>
        <Td numeric>{formatCents(row.costBasisCents)}</Td>
        <Td numeric>n/a</Td>
      </tr>
    );
  }

  return (
    <tr>
      <Td className="font-medium">{row.ticker}</Td>
      <Td numeric>{formatShares(row.quantity)}</Td>
      <Td numeric>
        {formatCents(row.priceCents)}
        {row.asOf && <div className="text-xs text-muted">as of {formatUtcTimestamp(row.asOf)}</div>}
      </Td>
      <Td numeric>{formatCents(row.valueCents)}</Td>
      <Td numeric>{formatCents(row.costBasisCents)}</Td>
      <Td numeric className="whitespace-nowrap">
        {formatCents(row.gainCents, { signed: true })} (
        {row.percentBps === null ? "n/a" : formatBps(row.percentBps, { signed: true })})
      </Td>
    </tr>
  );
}
