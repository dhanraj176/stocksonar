import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import holdings · StockSonar" };

// A static shell: the signed-out redirect happens in proxy.ts, and the server actions
// re-check the user (listMyPositions and upsertMyPositions call requireUser()).
export default function ImportPage() {
  return (
    <main className="flex flex-1 flex-col gap-6 p-8">
      <Link href="/dashboard" className="text-sm underline">
        Back to dashboard
      </Link>
      <h1 className="text-2xl font-semibold">Import holdings from a CSV</h1>
      <p className="max-w-prose text-sm">
        Columns: <code>ticker</code>, <code>shares</code> and <code>cost_basis</code>, the{" "}
        <strong>total</strong> you paid in dollars (not per share). Importing a ticker you already
        hold replaces it; tickers not in the file are left alone.{" "}
        <a href="/holdings-template.csv" download className="underline">
          Download the template
        </a>
        .
      </p>
      <ImportForm />
    </main>
  );
}
