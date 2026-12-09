import type { Metadata } from "next";
import { linkClasses } from "@/components/ui/link-classes";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import holdings · StockSonar" };

// A static shell: the signed-out redirect happens in proxy.ts, and the server actions
// re-check the user (listMyPositions and upsertMyPositions call requireUser()).
export default function ImportPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Import holdings from a CSV</h1>
      <p className="max-w-prose text-sm">
        Columns: <code className="font-mono">ticker</code>, <code className="font-mono">shares</code> and{" "}
        <code className="font-mono">cost_basis</code>, the <strong>total</strong> you paid in dollars (not per
        share). Importing a ticker you already hold replaces it; tickers not in the file are left alone.{" "}
        <a href="/holdings-template.csv" download className={linkClasses}>
          Download the template
        </a>
        .
      </p>
      <ImportForm />
    </div>
  );
}
