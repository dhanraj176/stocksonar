import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { linkClasses } from "@/components/ui/link-classes";
import { thesisBadge, type Verdict } from "@/lib/domain/thesis";

// Under each ticker on the dashboard: the thesis status, or a link to write one. `ticker` is
// canonical (BRK-B). The link never prefetches: a report page can start model calls.
export function ThesisBadge({ ticker, verdict }: { ticker: string; verdict: Verdict | null | "none" }) {
  const badge = thesisBadge(verdict);
  if (badge.kind === "add") {
    return (
      <Link href={`/reports/${ticker}`} prefetch={false} className={`${linkClasses} text-xs`}>
        Add a thesis
      </Link>
    );
  }
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
}
