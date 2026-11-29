import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/db/current-user";
import { joinWithLinkAction } from "@/app/clubs/actions";
import { JoinButton } from "@/app/clubs/club-forms";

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
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Join a club</h1>
      <Suspense fallback={<p className="text-sm">Loading…</p>}>
        <Join params={params} />
      </Suspense>
    </main>
  );
}

async function Join({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  await requireUser();

  return (
    <section className="flex max-w-sm flex-col gap-4 text-sm">
      <p>You have been invited to join an investment club on StockSonar.</p>
      <JoinButton action={joinWithLinkAction} token={token} />
    </section>
  );
}
