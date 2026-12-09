"use client";

import { useActionState, useState } from "react";
import {
  confirmImport,
  confirmScreenshotImport,
  previewImport,
  previewScreenshot,
  type ImportState,
} from "./actions";

const buttonClass =
  "rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60";
const cellClass = "border-b border-black/10 px-3 py-1 text-left dark:border-white/15";

function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function ImportForm() {
  const [previewState, previewAction, previewing] = useActionState<ImportState, FormData>(
    previewImport,
    undefined,
  );
  const [screenshotState, screenshotAction, reading] = useActionState<ImportState, FormData>(
    previewScreenshot,
    undefined,
  );
  const [confirmState, confirmAction, importing] = useActionState<ImportState, FormData>(
    confirmImport,
    undefined,
  );
  const [confirmScreenshotState, confirmScreenshotAction, importingScreenshot] = useActionState<
    ImportState,
    FormData
  >(confirmScreenshotImport, undefined);
  // Whichever upload was used last decides which preview shows.
  const [lastSource, setLastSource] = useState<"csv" | "screenshot">("csv");
  const [skipFailed, setSkipFailed] = useState(false);

  const doneState = [confirmState, confirmScreenshotState].find(
    (state) => state && "step" in state && state.step === "done",
  );
  if (doneState && "imported" in doneState) {
    return (
      <section className="flex flex-col items-start gap-3">
        <p aria-live="polite" className="font-medium">
          Imported {doneState.imported} {doneState.imported === 1 ? "position" : "positions"}.
        </p>
        <a href="/import" className="text-sm underline">
          Import another file
        </a>
      </section>
    );
  }

  const activePreviewState = lastSource === "csv" ? previewState : screenshotState;
  const preview =
    activePreviewState && "step" in activePreviewState && activePreviewState.step === "preview"
      ? activePreviewState
      : undefined;
  const counts = preview?.preview.counts;
  const activeConfirmState = lastSource === "csv" ? confirmState : confirmScreenshotState;
  const confirmError =
    activeConfirmState && "error" in activeConfirmState ? activeConfirmState.error : undefined;

  return (
    <div className="flex flex-col gap-6">
      <form
        action={(formData) => {
          setLastSource("csv");
          setSkipFailed(false);
          previewAction(formData);
        }}
        className="flex flex-col items-start gap-3"
      >
        <input
          name="file"
          type="file"
          accept=".csv,text/csv"
          required
          className="text-sm"
          aria-label="CSV file"
        />
        <button type="submit" disabled={previewing} className={buttonClass}>
          {previewing ? "Checking…" : "Preview"}
        </button>
        <p aria-live="polite" className="min-h-5 text-sm text-red-600 dark:text-red-400">
          {previewState && "error" in previewState ? previewState.error : null}
        </p>
      </form>

      <form
        action={(formData) => {
          setLastSource("screenshot");
          setSkipFailed(false);
          screenshotAction(formData);
        }}
        className="flex flex-col items-start gap-3"
      >
        <input
          name="file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          required
          className="text-sm"
          aria-label="Screenshot"
        />
        <button type="submit" disabled={reading} className={buttonClass}>
          {reading ? "Reading…" : "Preview screenshot"}
        </button>
        <p aria-live="polite" className="min-h-5 text-sm text-red-600 dark:text-red-400">
          {screenshotState && "error" in screenshotState ? screenshotState.error : null}
        </p>
      </form>

      {preview && counts && (
        <section className="flex flex-col gap-4">
          {/* The file input resets after Preview, so say which file this preview is for. */}
          <p className="text-sm">
            Preview of <strong className="break-all">{preview.fileName}</strong>
          </p>
          <h2 className="text-lg font-semibold">
            {counts.valid} ready to import{counts.failed > 0 ? `, ${counts.failed} failed` : ""}
          </h2>

          {counts.valid > 0 && (
            <table className="w-full max-w-xl text-sm">
              <thead>
                <tr>
                  <th className={cellClass}>Row</th>
                  <th className={cellClass}>Ticker</th>
                  <th className={cellClass}>Shares</th>
                  <th className={cellClass}>Total cost</th>
                  <th className={cellClass}></th>
                </tr>
              </thead>
              <tbody>
                {preview.preview.validRows.map((row) => (
                  <tr key={row.ticker}>
                    <td className={cellClass}>{row.rowNumber}</td>
                    <td className={cellClass}>{row.ticker}</td>
                    <td className={cellClass}>{row.quantity}</td>
                    <td className={cellClass}>{formatCents(row.costBasisCents)}</td>
                    <td className={cellClass}>{row.replacesExisting ? "replaces existing" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {counts.failed > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="font-medium">Failed rows</h3>
              <ul className="list-disc pl-5 text-sm text-red-600 dark:text-red-400">
                {preview.preview.errors.map((error) => (
                  <li key={`${error.rowNumber}-${error.message}`}>
                    Row {error.rowNumber}: {error.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form
            action={preview.source === "csv" ? confirmAction : confirmScreenshotAction}
            className="flex flex-col items-start gap-3"
          >
            {/* The server re-parses and re-checks this text; it never trusts the preview. */}
            {preview.source === "csv" ? (
              <input type="hidden" name="csv" value={preview.csvText} />
            ) : (
              <input type="hidden" name="candidates" value={JSON.stringify(preview.candidates)} />
            )}
            {counts.failed > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="skip"
                  value="on"
                  checked={skipFailed}
                  onChange={(event) => setSkipFailed(event.target.checked)}
                />
                Skip {counts.failed} failed {counts.failed === 1 ? "row" : "rows"}
              </label>
            )}
            <button
              type="submit"
              disabled={importing || importingScreenshot || counts.valid === 0 || (counts.failed > 0 && !skipFailed)}
              className={buttonClass}
            >
              {importing || importingScreenshot ? "Importing…" : "Import"}
            </button>
            <p aria-live="polite" className="min-h-5 text-sm text-red-600 dark:text-red-400">
              {confirmError}
            </p>
          </form>
        </section>
      )}
    </div>
  );
}
