"use client";

import { startTransition, useActionState, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { inputClasses } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import type { ThesisRecord } from "@/lib/db/theses";
import { MAX_THESIS_CHARS, thesisLength } from "@/lib/domain/thesis";
import {
  checkThesis,
  dismissThesisAlert,
  saveThesis,
  type CheckThesisState,
  type DismissThesisState,
  type SaveThesisState,
} from "../thesis-actions";
import { retryTimeLabel } from "./thesis-error-message";
import { ThesisDisclosure, ThesisResult } from "./thesis-result";

type ActionResult = NonNullable<SaveThesisState | CheckThesisState | DismissThesisState>;
/** An action's result, numbered in the order the actions finished. */
type Stamped<S> = { result: NonNullable<S>; at: number } | undefined;

/** The thesis a result carries (null: the row is gone), or undefined for an error. */
function thesisOf(result: ActionResult): ThesisRecord | null | undefined {
  return result.status === "error" ? undefined : result.thesis;
}

/** The status line for the latest result. */
function statusOf(result: ActionResult | undefined): { tone: "neutral" | "error" | "success"; text: string } | null {
  if (result === undefined) return null;
  switch (result.status) {
    case "saved":
      return { tone: "success", text: "Saved." };
    case "dismissed":
      return { tone: "neutral", text: "You dismissed this alert." };
    case "checked":
      return null;
    case "error": {
      // A limit's own text already names the time; any other failure after a claim adds it.
      const addTime =
        "code" in result && result.retryAt && result.code !== "rate-limited" && result.code !== "daily-limit";
      const text =
        addTime && result.retryAt
          ? `${result.error} You can check again after ${retryTimeLabel(result.retryAt)}.`
          : result.error;
      return { tone: "error", text };
    }
  }
}

/**
 * The "Your thesis" card. Its state comes from the server's first render, then from the actions'
 * results: no refresh(), which would rebuild an uncached report (two model calls).
 */
export function ThesisCard({ ticker, initial }: { ticker: string; initial: ThesisRecord | null }) {
  const order = useRef(0);
  const [saved, saveAction, saving] = useActionState<Stamped<SaveThesisState>, FormData>(async (previous, formData) => {
    const result = await saveThesis(previous?.result, formData);
    return result ? { result, at: ++order.current } : previous;
  }, undefined);
  const [checked, checkAction, checking] = useActionState<Stamped<CheckThesisState>, FormData>(
    async (previous, formData) => {
      const result = await checkThesis(previous?.result, formData);
      return result ? { result, at: ++order.current } : previous;
    },
    undefined,
  );
  const [dismissed, dismissAction, dismissing] = useActionState<Stamped<DismissThesisState>, FormData>(
    async (previous, formData) => {
      const result = await dismissThesisAlert(previous?.result, formData);
      return result ? { result, at: ++order.current } : previous;
    },
    undefined,
  );

  const results = [saved, checked, dismissed]
    .filter((stamped) => stamped !== undefined)
    .sort((a, b) => b.at - a.at)
    .map((stamped) => stamped.result as ActionResult);
  const withThesis = results.find((result) => thesisOf(result) !== undefined);
  const thesis = withThesis === undefined ? initial : (thesisOf(withThesis) ?? null);
  const status = statusOf(results[0]);

  const [draft, setDraft] = useState(initial?.thesis ?? "");
  const count = thesisLength(draft.trim());
  const tooLong = count > MAX_THESIS_CHARS;
  const unsaved = thesis === null || draft.trim() !== thesis.thesis;

  const id = useId();
  const countId = `${id}-count`;
  const disclosureId = `${id}-disclosure`;
  const busy = saving || checking || dismissing;

  function onSave(event: FormEvent<HTMLFormElement>) {
    // Dispatched by hand so React doesn't reset the form (the textarea keeps the user's text).
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => saveAction(formData));
  }

  return (
    <Card title="Your thesis">
      <form onSubmit={onSave} className="flex flex-col gap-2">
        <input type="hidden" name="ticker" value={ticker} />
        <label htmlFor={id} className="text-sm font-medium text-text">
          Why do you own {ticker}?
        </label>
        <textarea
          id={id}
          name="thesis"
          rows={4}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-describedby={`${countId} ${disclosureId}`}
          aria-invalid={tooLong || undefined}
          className={cn(inputClasses, "min-h-28 resize-y")}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id={countId} className={cn("text-xs tabular-nums", tooLong ? "text-danger" : "text-muted")}>
            {count} / {MAX_THESIS_CHARS}
          </p>
          <Button type="submit" variant="secondary" size="sm" disabled={busy || tooLong || count === 0}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
        <ThesisDisclosure id={disclosureId} />
      </form>

      <form action={checkAction} className="flex flex-col gap-2">
        <input type="hidden" name="ticker" value={ticker} />
        <Button type="submit" disabled={busy || unsaved} className="w-fit">
          {checking ? "Checking…" : "Check my thesis against the filings"}
        </Button>
        {unsaved && (
          <p className="text-xs text-muted">
            {thesis === null ? "Save your thesis to check it." : "Save your changes before checking."}
          </p>
        )}
      </form>

      <StatusMessage tone={status?.tone ?? "neutral"}>{status?.text}</StatusMessage>

      {thesis !== null && (
        <ThesisResult
          thesis={thesis}
          dismiss={
            <form action={dismissAction}>
              <input type="hidden" name="ticker" value={ticker} />
              <input type="hidden" name="checkedAt" value={thesis.checkedAt ?? ""} />
              <Button type="submit" variant="secondary" size="sm" disabled={busy}>
                {dismissing ? "Dismissing…" : "Dismiss alert"}
              </Button>
            </form>
          }
        />
      )}
    </Card>
  );
}
