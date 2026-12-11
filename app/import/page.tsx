import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { linkClasses } from "@/components/ui/link-classes";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import holdings · StockSonar" };

// A static shell: the signed-out redirect happens in proxy.ts, and the server actions
// re-check the user (listMyPositions and upsertMyPositions call requireUser()).
export default function ImportPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl">Import holdings from a CSV or screenshot</h1>
      {/* On a card: on a phone this runs well below the veil's light top band (app/globals.css). */}
      <Card>
        <p className="max-w-prose">
          Columns: <code className="font-mono">ticker</code>, <code className="font-mono">shares</code> and{" "}
          <code className="font-mono">cost_basis</code>, the <strong>total</strong> you paid in dollars (not per share).
          Importing a ticker you already hold replaces it; tickers not in the file are left alone.{" "}
          <a href="/holdings-template.csv" download className={linkClasses}>
            Download the template
          </a>
          .
        </p>
        <p className="max-w-prose">
          <strong>Screenshot:</strong> upload a PNG, JPEG or WebP of your holdings, up to 3 MB. It must show the{" "}
          <strong>total</strong> cost of each position; rows with only a per-share cost are listed as failed. Crop out
          account numbers and your name first. The image is read once to fill the preview and is not stored. Screenshot
          import is limited to some accounts for now; use a CSV if it is not enabled for you.
        </p>
      </Card>
      <ImportForm />
    </div>
  );
}
