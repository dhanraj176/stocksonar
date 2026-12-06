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
      <h1 className="text-2xl font-semibold">Import holdings from a CSV or screenshot</h1>
      <p className="max-w-prose text-sm">
        Columns: <code>ticker</code>, <code>shares</code> and <code>cost_basis</code>, the{" "}
        <strong>total</strong> you paid in dollars (not per share). Importing a ticker you already
        hold replaces it; tickers not in the file are left alone.{" "}
        <a href="/holdings-template.csv" download className="underline">
          Download the template
        </a>
        .
      </p>
      <p className="max-w-prose text-sm">
        <strong>Screenshot:</strong> upload a PNG, JPEG or WebP of your holdings, up to 3 MB. It
        must show the <strong>total</strong> cost of each position; rows with only a per-share
        cost are listed as failed. Crop out account numbers and your name first. The image is read
        once to fill the preview and is not stored. Screenshot import is limited to some accounts
        for now; use a CSV if it is not enabled for you.
      </p>
      <ImportForm />
    </main>
  );
}
