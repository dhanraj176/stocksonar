import { Notice } from "@/components/ui/status-message";
import { reportErrorMessage, type ReportErrorCode } from "./[ticker]/report-error-message";

const DISCLAIMER_LEAD = "Research, not advice.";
const DISCLAIMER_BODY =
  "This report summarizes SEC filings and insider trades so you can weigh the evidence. It doesn't tell you to buy, sell or hold any security. It's written by an AI model from those filings and can be wrong, so check the linked sources.";

/** Fixed page text, never model output. */
export const DISCLAIMER_TEXT = `${DISCLAIMER_LEAD} ${DISCLAIMER_BODY}`;

// Shown on every report and every error state.
export function Disclaimer() {
  return (
    <Notice tone="info">
      <p>
        <strong className="font-semibold">{DISCLAIMER_LEAD}</strong> {DISCLAIMER_BODY}
      </p>
    </Notice>
  );
}

// The error state: the fixed message for the code, then the disclaimer. Never an error's own text.
export function ReportError({ code, ticker }: { code: ReportErrorCode; ticker: string }) {
  return (
    <>
      <Notice tone="error">
        <p>{reportErrorMessage(code, ticker)}</p>
      </Notice>
      <Disclaimer />
    </>
  );
}
