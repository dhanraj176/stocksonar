import { Card } from "@/components/ui/card";
import type { AcceptedReport } from "@/lib/agents/accepted-report";
import type { CitedSource } from "@/lib/agents/report-pipeline";
import type { Claim } from "@/lib/domain/citation-check";
import { Citations } from "../citations";

// The bull case, the bear case and the devil's-advocate challenges of an accepted report. Model
// text is rendered as text (React escapes it). A server component with no client JavaScript.
export function ReportView({ data }: { data: AcceptedReport }) {
  const sources = new Map(data.sources.map((source) => [source.id, source]));

  return (
    <>
      <ClaimList title="Bull case" claims={data.report.bull} sources={sources} />
      <ClaimList title="Bear case" claims={data.report.bear} sources={sources} />
      <Card title="Devil's advocate">
        <ul className="flex flex-col gap-4">
          {data.challenges.map((challenge, index) => (
            <li key={index} className="flex flex-col gap-1">
              <p className="text-sm text-muted">
                Challenges {challenge.target.section} claim {challenge.target.claim}
              </p>
              <p>{challenge.text}</p>
              <Citations ids={challenge.sourceIds} sources={sources} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function ClaimList({ title, claims, sources }: { title: string; claims: Claim[]; sources: Map<string, CitedSource> }) {
  return (
    <Card title={title}>
      <ol className="flex list-decimal flex-col gap-4 pl-6">
        {claims.map((claim, index) => (
          <li key={index} className="flex flex-col gap-1 pl-1">
            <p>{claim.text}</p>
            <Citations ids={claim.sourceIds} sources={sources} />
          </li>
        ))}
      </ol>
    </Card>
  );
}
