"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/db/current-user";
import { parseTicker } from "@/lib/domain/ticker";

export type ReportFormState = { error: string } | undefined;

// Opens a report by redirecting to its canonical URL. Only a redirect, never a link, so nothing
// prefetches a report (a new report is two model calls).
export async function openReport(_state: ReportFormState, formData: FormData): Promise<ReportFormState> {
  await requireUser();

  const value = formData.get("ticker");
  const ticker = parseTicker(typeof value === "string" ? value : "");
  if (ticker === null) return { error: "Enter a ticker like AAPL or BRK.B." };

  redirect(`/reports/${ticker}`);
}
