import type { ReactNode } from "react";
import { Notice } from "@/components/ui/status-message";
import type { CitedSource } from "@/lib/agents/report-pipeline";
import type { ThesisRecord } from "@/lib/db/theses";
import { formatUtcTimestamp } from "@/lib/domain/format";
import { nextCheckAt, verdictLine, type Evidence } from "@/lib/domain/thesis";
import { hasActiveAlert } from "@/lib/domain/thesis-alert";
import { Citations } from "../citations";
import { retryTimeLabel } from "./thesis-error-message";

const DISCLAIMER_LEAD = "Research, not advice.";
const DISCLAIMER_BODY =
  "This check compares your thesis with recent SEC filings and insider trades. It doesn't tell you to buy, sell or hold any security. It's written by an AI model and can be wrong, so check the linked sources.";

/** Fixed page text, never model output. */
export const THESIS_DISCLAIMER_TEXT = `${DISCLAIMER_LEAD} ${DISCLAIMER_BODY}`;

/** Fixed page text under the textarea. */
const DISCLOSURE_TEXT =
  "Checking sends your thesis and recent SEC filings to an AI model (Google Gemini). Don't include personal or account details.";

export function ThesisDisclosure({ id }: { id?: string }) {
  return (
    <p id={id} className="text-xs text-muted">
      {DISCLOSURE_TEXT}
    </p>
  );
}

// "You can check again after …": true at any moment, so it needs no clock to render.
export function NextCheck({ checkStartedAt, checkedAt }: { checkStartedAt: string | null; checkedAt: string | null }) {
  const next = nextCheckAt(checkStartedAt, checkedAt);
  if (next === null) return null;
  return <p className="text-sm text-muted">You can check again after {retryTimeLabel(next)}.</p>;
}

/**
 * A stored check: the fixed verdict line, the evidence grouped for and against with source links,
 * when it was checked, and the disclaimer. Model text is rendered as text (React escapes it).
 * `dismiss` (the Dismiss form) shows only while the alert is active.
 */
export function ThesisResult({ thesis, dismiss }: { thesis: ThesisRecord; dismiss?: ReactNode }) {
  const { verdict, evidence, checkedAt } = thesis;
  if (verdict === null || evidence === null || checkedAt === null) return null;

  const sources = new Map<string, CitedSource>(evidence.sources.map((source) => [source.id, source]));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base font-medium">{verdictLine(verdict)}</p>
      <EvidenceList
        title="Evidence for"
        items={evidence.items.filter((item) => item.stance === "for")}
        sources={sources}
      />
      <EvidenceList
        title="Evidence against"
        items={evidence.items.filter((item) => item.stance === "against")}
        sources={sources}
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted">Checked {formatUtcTimestamp(checkedAt)}</p>
        <NextCheck checkStartedAt={thesis.checkStartedAt} checkedAt={checkedAt} />
      </div>
      {hasActiveAlert(thesis) && dismiss}
      <Notice tone="info">
        <p>
          <strong className="font-semibold">{DISCLAIMER_LEAD}</strong> {DISCLAIMER_BODY}
        </p>
      </Notice>
    </div>
  );
}

function EvidenceList({
  title,
  items,
  sources,
}: {
  title: string;
  items: Evidence["items"];
  sources: Map<string, CitedSource>;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="flex flex-col gap-3">
        {items.map((item, index) => (
          <li key={index} className="flex flex-col gap-1">
            <p>{item.text}</p>
            <Citations ids={item.sourceIds} sources={sources} />
          </li>
        ))}
      </ul>
    </div>
  );
}
