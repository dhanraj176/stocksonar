"use server";

import { unstable_rethrow } from "next/navigation";
import { checkReportProvider, getThesisWriter } from "@/lib/agents/report-provider";
import { getReportSources } from "@/lib/agents/report-sources";
import { requireUser } from "@/lib/db/current-user";
import {
  claimMyThesisCheck,
  dismissMyThesisAlert,
  getMyThesis,
  saveMyThesis,
  saveThesisCheckAsServer,
  TooManyThesesError,
  type ThesisRecord,
} from "@/lib/db/theses";
import { MAX_THESES_PER_USER, thesisTextSchema } from "@/lib/domain/thesis";
import { parseTicker } from "@/lib/domain/ticker";
import { reportErrorMessage } from "./[ticker]/report-error-message";
import { runThesisCheck, type ThesisErrorCode } from "./[ticker]/run-thesis-check";
import { thesisErrorMessage } from "./[ticker]/thesis-error-message";

// Every action calls requireUser() before it reads the form, returns a plain state the page
// renders, and returns fixed text for every error: never an error's own message.

export type SaveThesisState = undefined | { status: "saved"; thesis: ThesisRecord } | { status: "error"; error: string };

export type CheckThesisState =
  | undefined
  | { status: "checked"; thesis: ThesisRecord }
  | { status: "error"; code: ThesisErrorCode; error: string; retryAt?: string };

export type DismissThesisState =
  | undefined
  | { status: "dismissed"; thesis: ThesisRecord | null }
  | { status: "error"; error: string };

const LENGTH_ERROR = "Write your thesis in 1 to 500 characters.";
const INVISIBLE_ERROR = "Remove invisible or text-direction characters from your thesis.";
const TOO_MANY_ERROR = `You can save up to ${MAX_THESES_PER_USER} theses. Edit one you already have.`;
const SAVE_ERROR = "We couldn't save your thesis. Try again.";
const DISMISS_CHANGED_ERROR = "This alert changed. Reload to see the latest check.";
const DISMISS_ERROR = "We couldn't dismiss this alert. Try again.";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Saves the thesis text for a ticker. New text clears the stored check (in the database). */
export async function saveThesis(_state: SaveThesisState, formData: FormData): Promise<SaveThesisState> {
  await requireUser();

  const ticker = parseTicker(field(formData, "ticker"));
  if (ticker === null) return { status: "error", error: reportErrorMessage("invalid", "") };

  const text = thesisTextSchema.safeParse(field(formData, "thesis"));
  if (!text.success) {
    const invisible = text.error.issues.some((issue) => issue.message === INVISIBLE_ERROR);
    return { status: "error", error: invisible ? INVISIBLE_ERROR : LENGTH_ERROR };
  }

  try {
    return { status: "saved", thesis: await saveMyThesis(ticker, text.data) };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", error: error instanceof TooManyThesesError ? TOO_MANY_ERROR : SAVE_ERROR };
  }
}

/**
 * Checks the saved thesis against the filings: one model call, then every validation, and only
 * then the server-only save. The user id is requireUser()'s, never the form's.
 */
export async function checkThesis(_state: CheckThesisState, formData: FormData): Promise<CheckThesisState> {
  const user = await requireUser();
  const rawTicker = field(formData, "ticker");

  const outcome = await runThesisCheck(user.id, rawTicker, {
    getThesis: getMyThesis,
    checkReportProvider,
    claimCheck: claimMyThesisCheck,
    fetchSources: getReportSources(),
    getThesisWriter,
    saveCheck: saveThesisCheckAsServer,
  });

  if (outcome.kind === "ok") return { status: "checked", thesis: outcome.thesis };
  return {
    status: "error",
    code: outcome.code,
    error: thesisErrorMessage(outcome.code, parseTicker(rawTicker) ?? "", outcome.retryAt),
    ...(outcome.retryAt ? { retryAt: outcome.retryAt } : {}),
  };
}

/**
 * Dismisses the alert of the check the user saw (`checkedAt` from the page). If a newer check has
 * landed since, nothing is dismissed and the user is asked to reload.
 */
export async function dismissThesisAlert(_state: DismissThesisState, formData: FormData): Promise<DismissThesisState> {
  await requireUser();

  const ticker = parseTicker(field(formData, "ticker"));
  const checkedAt = field(formData, "checkedAt");
  if (ticker === null || checkedAt === "") return { status: "error", error: DISMISS_ERROR };

  try {
    const dismissed = await dismissMyThesisAlert(ticker, checkedAt);
    if (!dismissed) return { status: "error", error: DISMISS_CHANGED_ERROR };
    return { status: "dismissed", thesis: await getMyThesis(ticker) };
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", error: DISMISS_ERROR };
  }
}
