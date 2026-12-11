import type { ReportFailureCode } from "@/lib/agents/report-failure";

/** A failure code, or "invalid" for a ticker in the URL that parseTicker rejected. */
export type ReportErrorCode = ReportFailureCode | "invalid";

/**
 * The text the page shows for a failure. It depends only on the code (and, for not-found, on
 * the canonical ticker), never on an error, so nothing internal can reach the page.
 */
export function reportErrorMessage(code: ReportErrorCode, ticker: string): string {
  switch (code) {
    case "invalid":
      return "That isn't a valid ticker. Use a symbol like AAPL or BRK.B.";
    case "not-found":
      return `We couldn't find SEC filings for ${ticker}. Check the ticker and try again.`;
    case "rejected":
      return "This report didn't pass our checks, so we're not showing it. Try again later.";
    case "busy":
      return "The report service is busy. Try again in a few minutes.";
    case "sec-unavailable":
      return "SEC EDGAR didn't respond. Try again in a few minutes.";
    case "failed":
      return "We couldn't build this report. Try again later.";
  }
}
