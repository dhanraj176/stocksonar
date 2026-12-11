"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { openReport, type ReportFormState } from "./actions";

// Opens /reports/<TICKER> through the openReport action (a redirect, never a prefetchable link).
export function ReportForm() {
  const [state, formAction, pending] = useActionState<ReportFormState, FormData>(openReport, undefined);

  return (
    <Card title="Research a stock">
      <form action={formAction} className="flex w-full max-w-sm flex-col gap-3">
        <Field
          label="Ticker"
          name="ticker"
          hint="For example AAPL or BRK.B"
          required
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <StatusMessage tone={state ? "error" : "neutral"}>{state?.error}</StatusMessage>
        <Button type="submit" disabled={pending}>
          {pending ? "Opening…" : "Open report"}
        </Button>
      </form>
    </Card>
  );
}
