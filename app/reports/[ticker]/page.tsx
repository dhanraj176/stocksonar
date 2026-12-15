import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingCard } from "@/components/ui/loading-card";
import { checkReportProvider } from "@/lib/agents/report-provider";
import { requireUser } from "@/lib/db/current-user";
import { parseTicker } from "@/lib/domain/ticker";
import { Disclaimer, ReportError } from "../disclaimer";
import { loadReport } from "./load-report";
import { getAcceptedReport } from "./report-data";
import { ReportView } from "./report-view";
import { ThesisSection } from "./thesis-section";

export const metadata: Metadata = { title: "Report · StockSonar" };

// The static shell is only the fallback. The ticker is URL data, so everything that depends on
// it streams in behind Suspense. proxy.ts sends signed-out visitors to /login first, and
// requireUser() re-checks. Nothing links here with prefetch={true}, so a prefetch never starts a
// report.
export default function ReportPage({ params }: PageProps<"/reports/[ticker]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense
        fallback={
          <>
            <h1 className="text-2xl">Stock report</h1>
            <p className="text-sm text-muted">Building the report… this can take a minute.</p>
          </>
        }
      >
        <ReportBody params={params} />
      </Suspense>
    </div>
  );
}

// Checks the ticker before anything else loads: an invalid one shows the error, a non-canonical
// one redirects. Then the thesis card and the report stream in side by side, so the card never
// waits for the report's model calls.
async function ReportBody({ params }: { params: PageProps<"/reports/[ticker]">["params"] }) {
  await requireUser();
  const { ticker: rawTicker } = await params;
  const ticker = parseTicker(rawTicker);

  if (ticker === null) {
    return (
      <>
        <h1 className="text-2xl">Stock report</h1>
        <ReportError code="invalid" ticker="" />
      </>
    );
  }
  if (ticker !== rawTicker) redirect(`/reports/${ticker}`);

  return (
    <>
      <h1 className="text-2xl">{ticker} report</h1>
      <Suspense fallback={<LoadingCard>Loading your thesis…</LoadingCard>}>
        <ThesisSection ticker={ticker} />
      </Suspense>
      <Suspense fallback={<LoadingCard>Building the report… this can take a minute.</LoadingCard>}>
        <Report ticker={ticker} />
      </Suspense>
    </>
  );
}

async function Report({ ticker }: { ticker: string }) {
  const loaded = await loadReport(ticker, { checkReportProvider, getAcceptedReport });

  // ReportBody already sent invalid and non-canonical tickers away; kept as loadReport's contract.
  if (loaded.kind === "redirect") redirect(`/reports/${loaded.ticker}`);
  if (loaded.kind === "invalid") return <ReportError code="invalid" ticker="" />;
  if (loaded.kind === "error") return <ReportError code={loaded.code} ticker={loaded.ticker} />;

  return (
    <>
      <Disclaimer />
      <ReportView data={loaded.data} />
    </>
  );
}
