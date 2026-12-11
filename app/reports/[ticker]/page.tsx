import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { checkReportProvider } from "@/lib/agents/report-provider";
import { requireUser } from "@/lib/db/current-user";
import { Disclaimer, ReportError } from "../disclaimer";
import { loadReport } from "./load-report";
import { getAcceptedReport } from "./report-data";
import { ReportView } from "./report-view";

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
        <Report params={params} />
      </Suspense>
    </div>
  );
}

async function Report({ params }: { params: PageProps<"/reports/[ticker]">["params"] }) {
  await requireUser();
  const { ticker } = await params;
  const loaded = await loadReport(ticker, { checkReportProvider, getAcceptedReport });

  if (loaded.kind === "redirect") redirect(`/reports/${loaded.ticker}`);

  if (loaded.kind === "invalid") {
    return (
      <>
        <h1 className="text-2xl">Stock report</h1>
        <ReportError code="invalid" ticker="" />
      </>
    );
  }

  if (loaded.kind === "error") {
    return (
      <>
        <h1 className="text-2xl">{loaded.ticker} report</h1>
        <ReportError code={loaded.code} ticker={loaded.ticker} />
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl">{loaded.data.ticker} report</h1>
      <Disclaimer />
      <ReportView data={loaded.data} />
    </>
  );
}
