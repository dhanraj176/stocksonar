import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/db/current-user";
import { joinWithLinkAction } from "@/app/clubs/actions";
import { JoinButton } from "@/app/clubs/club-forms";
import { LoadingCard } from "@/components/ui/loading-card";

// The token is a secret in the URL: keep it out of Referer headers (see
// headers() in next.config.ts) and out of search indexes.
export const metadata: Metadata = {
  title: "Join a club · StockSonar",
  robots: { index: false, follow: false },
};

// proxy.ts sends signed-out visitors to /login?next=/join/<token>, so this page
// only renders for a signed-in user. Opening the link never joins anything: the
// button posts the token to a server action, so link previews and prefetching
// can't use up the invite.
export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 sm:pt-6">
      <h1 className="text-2xl">Join a club</h1>
      <Suspense fallback={<LoadingCard>Loading…</LoadingCard>}>
        <Join params={params} />
      </Suspense>
    </div>
  );
}

async function Join({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  await requireUser();

  return (
    <Card>
      <p>You have been invited to join an investment club on StockSonar.</p>
      <JoinButton action={joinWithLinkAction} token={token} />
    </Card>
  );
}
