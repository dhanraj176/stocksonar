"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { linkClasses } from "@/components/ui/link-classes";
import { Notice, StatusMessage } from "@/components/ui/status-message";
import { dismissThesisAlert, type DismissThesisState } from "@/app/reports/thesis-actions";

// One weakened holding. Dismissing hides it in place, with no refresh, so the dashboard doesn't
// fetch quotes again; the next visit reads fresh rows. `checkedAt` is the check the user saw, so
// a newer check is never dismissed unseen.
export function ThesisAlertNotice({ ticker, checkedAt }: { ticker: string; checkedAt: string }) {
  const [state, formAction, pending] = useActionState<DismissThesisState, FormData>(dismissThesisAlert, undefined);

  if (state?.status === "dismissed") return null;

  return (
    <Notice tone="warning" className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <p>
          Your thesis for{" "}
          <Link href={`/reports/${ticker}`} prefetch={false} className={linkClasses}>
            {ticker}
          </Link>{" "}
          is weakened by recent filings.
        </p>
        {state?.status === "error" && <StatusMessage tone="error">{state.error}</StatusMessage>}
      </div>
      <form action={formAction}>
        <input type="hidden" name="ticker" value={ticker} />
        <input type="hidden" name="checkedAt" value={checkedAt} />
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? "Dismissing…" : "Dismiss"}
        </Button>
      </form>
    </Notice>
  );
}
