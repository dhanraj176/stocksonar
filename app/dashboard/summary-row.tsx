import { cardClasses } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { formatCents, formatWholePercent } from "@/lib/domain/format";
import type { PositionsSummary } from "@/lib/domain/summarize-positions";

// Frosted tiles above the positions: Holdings, Total cost and Largest position, all at cost.
// With market data on, the portfolio card already shows Cost basis, so the caller leaves Total
// cost out and the row is two tiles side by side. With all three, below lg it's 2 tiles, then
// Total cost full width: money is the longest value, and at 28px a 7-figure amount doesn't fit
// half a phone. Largest position shows only the ticker as its value, with the share under it, so
// the value fits half a phone on one line. Hidden when there are no positions.
export function SummaryRow({ summary, includeTotalCost }: { summary: PositionsSummary; includeTotalCost: boolean }) {
  const { count, tickersLabel, totalCostCents, largest } = summary;
  if (count === 0 || largest === null) return null;

  return (
    <dl
      aria-label="Portfolio summary"
      className={cn("grid grid-cols-2 gap-3 sm:gap-4", includeTotalCost && "lg:grid-cols-3")}
    >
      <Tile label="Holdings" value={String(count)} note={tickersLabel} />
      {includeTotalCost && (
        <Tile
          label="Total cost"
          value={formatCents(totalCostCents)}
          note="at cost"
          className="max-lg:order-last max-lg:col-span-2"
        />
      )}
      <Tile
        label="Largest position"
        value={largest.ticker}
        note={`${formatWholePercent(largest.shareOfCostBps)} of cost`}
      />
    </dl>
  );
}

function Tile({ label, value, note, className }: { label: string; value: string; note: string; className?: string }) {
  return (
    <div
      className={cn(
        cardClasses,
        // The 28x3px ink tab on the top edge, over the border.
        "relative flex min-w-0 flex-col gap-1 p-4 before:absolute before:-top-px before:left-5 before:h-[3px] before:w-7 before:rounded-b-sm before:bg-ink sm:p-5",
        className,
      )}
    >
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[28px] leading-tight font-medium tabular-nums wrap-anywhere">{value}</dd>
      <dd className="text-sm text-muted wrap-break-word">{note}</dd>
    </div>
  );
}
