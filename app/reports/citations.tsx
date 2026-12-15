import { linkClasses } from "@/components/ui/link-classes";
import type { CitedSource } from "@/lib/agents/report-pipeline";

// Citation links for a report's claims and challenges, and for a thesis check's evidence. A
// presentational component with no client JavaScript, usable from server and client components.
export function Citations({ ids, sources }: { ids: string[]; sources: Map<string, CitedSource> }) {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
      <span>Sources:</span>
      {ids.map((id) => (
        <Citation key={id} id={id} source={sources.get(id)} />
      ))}
    </p>
  );
}

// Every URL comes from the EDGAR client (sec.gov), but only an https URL becomes a link.
function Citation({ id, source }: { id: string; source: CitedSource | undefined }) {
  const label = source?.title ?? id;
  if (!source || !source.url.startsWith("https://")) return <span className="break-all">{label}</span>;

  return (
    <a href={source.url} target="_blank" rel="noopener noreferrer" className={`${linkClasses} break-all`}>
      {label}
      <span className="sr-only">{" (opens in a new tab)"}</span>
    </a>
  );
}
