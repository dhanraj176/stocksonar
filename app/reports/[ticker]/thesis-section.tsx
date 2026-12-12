import { unstable_rethrow } from "next/navigation";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/db/current-user";
import { getMyThesis, type ThesisRecord } from "@/lib/db/theses";
import { ThesisCard } from "./thesis-card";

// The thesis card's data: the signed-in user's own row, read per request through RLS. Its own
// Suspense boundary on the report page, so it never waits for the report. `ticker` is canonical.
export async function ThesisSection({ ticker }: { ticker: string }) {
  await requireUser();

  let thesis: ThesisRecord | null;
  try {
    thesis = await getMyThesis(ticker);
  } catch (error) {
    unstable_rethrow(error);
    return (
      <Card title="Your thesis">
        <p className="text-sm text-danger">We couldn&apos;t load your thesis. Try again later.</p>
      </Card>
    );
  }

  return <ThesisCard ticker={ticker} initial={thesis} />;
}
