import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { listMyPositions } from "@/lib/db/positions";
import { listMyTheses } from "@/lib/db/theses";
import { weakenedHoldings } from "@/lib/domain/thesis-alert";
import { ThesisAlertNotice } from "./thesis-alert-notice";

// One Notice per holding whose thesis is weakened by a source the user hasn't dismissed. Only
// stored checks: no model, EDGAR or news call. Renders nothing when there's nothing to say, or
// when the rows can't be read (the portfolio below shows its own error).
export async function ThesisAlerts() {
  await connection();

  let tickers: string[];
  let checkedAt: Map<string, string>;
  try {
    const [positions, theses] = await Promise.all([listMyPositions(), listMyTheses()]);
    tickers = weakenedHoldings(
      positions.map((position) => position.ticker),
      theses,
    );
    checkedAt = new Map(
      theses.flatMap((thesis) => (thesis.checkedAt ? [[thesis.ticker, thesis.checkedAt] as const] : [])),
    );
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }

  const alerts = tickers.flatMap((ticker) => {
    const at = checkedAt.get(ticker);
    return at ? [{ ticker, checkedAt: at }] : [];
  });
  if (alerts.length === 0) return null;

  return (
    <ul className="flex flex-col gap-2" aria-label="Thesis alerts">
      {alerts.map((alert) => (
        <li key={alert.ticker}>
          <ThesisAlertNotice ticker={alert.ticker} checkedAt={alert.checkedAt} />
        </li>
      ))}
    </ul>
  );
}
