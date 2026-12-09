import { connection } from "next/server";
import { getPortfolioSnapshot, type SnapshotRow } from "@/lib/db/portfolio-snapshot";
import { formatBps, formatCents, formatShares, formatUtcTimestamp } from "@/lib/domain/format";

// A thin render of the snapshot: all math and rules live in lib/domain.
export async function Portfolio() {
  // Quotes, positions and the token-expiry check all read the clock: keep them out of the cached shell.
  await connection();
  const snapshot = await getPortfolioSnapshot();

  const empty = snapshot.marketData === "disabled" ? snapshot.positions.length === 0 : snapshot.rows.length === 0;
  if (empty) {
    return <p className="text-sm">No positions yet. Import your holdings to see your portfolio.</p>;
  }

  if (snapshot.marketData === "disabled") {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Your positions</h2>
        <p className="text-sm">Market data isn&apos;t enabled for your account yet, so positions are shown at cost.</p>
        <table className="w-full max-w-2xl text-left text-sm">
          <thead>
            <tr>
              <th className="py-1 pr-4">Ticker</th>
              <th className="py-1 pr-4">Shares</th>
              <th className="py-1">Cost basis</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.positions.map((p) => (
              <tr key={p.ticker}>
                <td className="py-1 pr-4 font-medium">{p.ticker}</td>
                <td className="py-1 pr-4">{formatShares(p.quantity)}</td>
                <td className="py-1">{formatCents(p.costBasisCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    );
  }

  const { rows, totals, unpricedTickers, warnings } = snapshot;

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Your portfolio</h2>

      {totals ? (
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt>Total value</dt>
            <dd className="text-xl font-semibold">{formatCents(totals.valueCents)}</dd>
          </div>
          <div>
            <dt>Cost basis</dt>
            <dd className="text-xl font-semibold">{formatCents(totals.costBasisCents)}</dd>
          </div>
          <div>
            <dt>Gain / loss</dt>
            <dd className="text-xl font-semibold">
              {formatCents(totals.gainCents, { signed: true })}{" "}
              <span className="text-base">
                ({totals.percentBps === null ? "n/a" : formatBps(totals.percentBps, { signed: true })})
              </span>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm">No prices are available right now, so there are no totals.</p>
      )}

      {warnings.length > 0 && (
        <ul className="flex max-w-2xl flex-col gap-2" aria-label="Concentration warnings">
          {warnings.map((w) => (
            <li
              key={w.kind === "position" ? `p-${w.ticker}` : `s-${w.sector}`}
              className="rounded-md border border-amber-600/50 px-3 py-2 text-sm"
            >
              {w.message}
            </li>
          ))}
        </ul>
      )}

      <div className="overflow-x-auto">
        <table className="w-full max-w-4xl text-left text-sm">
          <thead>
            <tr>
              <th className="py-1 pr-4">Ticker</th>
              <th className="py-1 pr-4">Shares</th>
              <th className="py-1 pr-4">Price</th>
              <th className="py-1 pr-4">Value</th>
              <th className="py-1 pr-4">Cost basis</th>
              <th className="py-1">Gain / loss</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <PositionRowView key={row.ticker} row={row} />
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs">Prices may be delayed. Each price shows when it was last updated.</p>
      {unpricedTickers.length > 0 && (
        <p className="text-xs">
          Left out of the totals and allocation checks because no price was available:{" "}
          {unpricedTickers.join(", ")}.
        </p>
      )}
    </section>
  );
}

function PositionRowView({ row }: { row: SnapshotRow }) {
  if (row.priceCents === null || row.valueCents === null || row.gainCents === null) {
    return (
      <tr>
        <td className="py-1 pr-4 font-medium">{row.ticker}</td>
        <td className="py-1 pr-4">{formatShares(row.quantity)}</td>
        <td className="py-1 pr-4" colSpan={2}>
          price unavailable
        </td>
        <td className="py-1 pr-4">{formatCents(row.costBasisCents)}</td>
        <td className="py-1">n/a</td>
      </tr>
    );
  }

  return (
    <tr>
      <td className="py-1 pr-4 font-medium">{row.ticker}</td>
      <td className="py-1 pr-4">{formatShares(row.quantity)}</td>
      <td className="py-1 pr-4">
        {formatCents(row.priceCents)}
        {row.asOf && <div className="text-xs">as of {formatUtcTimestamp(row.asOf)}</div>}
      </td>
      <td className="py-1 pr-4">{formatCents(row.valueCents)}</td>
      <td className="py-1 pr-4">{formatCents(row.costBasisCents)}</td>
      <td className="py-1">
        {formatCents(row.gainCents, { signed: true })} (
        {row.percentBps === null ? "n/a" : formatBps(row.percentBps, { signed: true })})
      </td>
    </tr>
  );
}
