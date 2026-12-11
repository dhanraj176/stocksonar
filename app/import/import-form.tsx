"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox, fileInputClasses } from "@/components/ui/field";
import { linkClasses } from "@/components/ui/link-classes";
import { StatusMessage } from "@/components/ui/status-message";
import { Table, Td, Th } from "@/components/ui/table";
import {
  confirmImport,
  confirmScreenshotImport,
  previewImport,
  previewScreenshot,
  type ImportState,
} from "./actions";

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
      <Card className="items-start">
        <StatusMessage tone="success" className="text-base font-medium">
          Imported {doneState.imported} {doneState.imported === 1 ? "position" : "positions"}.
        </StatusMessage>
        {/* A full page load, so both forms start empty again. */}
        <a href="/import" className={`text-sm ${linkClasses}`}>
          Import another file
        </a>
      </Card>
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
      <Card>
        <form
          action={(formData) => {
            setLastSource("csv");
            setSkipFailed(false);
            previewAction(formData);
          }}
          className="flex flex-col items-start gap-3"
        >
          {/* The visible label gives the input the same accessible name it had ("CSV file"). */}
          <label className="flex w-full flex-col gap-1.5 text-sm font-medium">
            CSV file
            <input name="file" type="file" accept=".csv,text/csv" required className={fileInputClasses} />
          </label>
          <Button type="submit" disabled={previewing}>
            {previewing ? "Checking…" : "Preview"}
          </Button>
          <StatusMessage tone="error">
            {previewState && "error" in previewState ? previewState.error : null}
          </StatusMessage>
        </form>
      </Card>

      <Card>
        <form
          action={(formData) => {
            setLastSource("screenshot");
            setSkipFailed(false);
            screenshotAction(formData);
          }}
          className="flex flex-col items-start gap-3"
        >
          {/* The visible label gives the input the same accessible name it had ("Screenshot"). */}
          <label className="flex w-full flex-col gap-1.5 text-sm font-medium">
            Screenshot
            <input
              name="file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              required
              className={fileInputClasses}
            />
          </label>
          <Button type="submit" disabled={reading}>
            {reading ? "Reading…" : "Preview screenshot"}
          </Button>
          <StatusMessage tone="error">
            {screenshotState && "error" in screenshotState ? screenshotState.error : null}
          </StatusMessage>
        </form>
      </Card>

      {preview && counts && (
        <Card>
          {/* The file input resets after Preview, so say which file this preview is for. */}
          <p className="text-sm text-muted">
            Preview of <strong className="break-all text-text">{preview.fileName}</strong>
          </p>
          <h2 className="text-lg">
            {counts.valid} ready to import{counts.failed > 0 ? `, ${counts.failed} failed` : ""}
          </h2>

          {counts.valid > 0 && (
            // Below sm the table has 3 columns so it fits a phone: Row is hidden, and the note sits
            // as a small line under the ticker. From sm up it's the full 5-column table.
            <Table>
              <thead>
                <tr>
                  <Th numeric className="hidden sm:table-cell">
                    Row
                  </Th>
                  <Th>Ticker</Th>
                  <Th numeric>Shares</Th>
                  <Th numeric>Total cost</Th>
                  <Th className="hidden sm:table-cell">
                    <span className="sr-only">Note</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {preview.preview.validRows.map((row) => {
                  const note = row.replacesExisting ? "replaces existing" : "";
                  return (
                    <tr key={row.ticker}>
                      <Td numeric className="hidden sm:table-cell">
                        {row.rowNumber}
                      </Td>
                      <Td className="font-medium">
                        {row.ticker}
                        {note && <span className="block text-xs font-normal text-muted sm:hidden">{note}</span>}
                      </Td>
                      <Td numeric>{row.quantity}</Td>
                      <Td numeric>{formatCents(row.costBasisCents)}</Td>
                      <Td className="hidden text-muted sm:table-cell">{note}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}

          {counts.failed > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="font-medium">Failed rows</h3>
              <ul className="list-disc pl-5 text-sm text-danger">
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
              <Checkbox
                name="skip"
                value="on"
                checked={skipFailed}
                onChange={(event) => setSkipFailed(event.target.checked)}
                label={`Skip ${counts.failed} failed ${counts.failed === 1 ? "row" : "rows"}`}
              />
            )}
            <Button
              type="submit"
              disabled={importing || importingScreenshot || counts.valid === 0 || (counts.failed > 0 && !skipFailed)}
            >
              {importing || importingScreenshot ? "Importing…" : "Import"}
            </Button>
            <StatusMessage tone="error">{confirmError}</StatusMessage>
          </form>
        </Card>
      )}
    </div>
  );
}
