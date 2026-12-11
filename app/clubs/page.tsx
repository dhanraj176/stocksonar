import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { linkClasses } from "@/components/ui/link-classes";
import { listMyPendingInvites } from "@/lib/db/club-invites";
import { listMyClubs } from "@/lib/db/clubs";
import { acceptInviteAction } from "./actions";
import { ActionButton, CreateClubForm } from "./club-forms";
import { LoadingCard } from "@/components/ui/loading-card";

export const metadata: Metadata = { title: "Clubs · StockSonar" };

export default function ClubsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl">Clubs</h1>
      {/* Both lists read the session cookie, so they stream in behind Suspense. */}
      <Suspense fallback={<LoadingCard>Loading your clubs…</LoadingCard>}>
        <Invitations />
        <MyClubs />
      </Suspense>
      <Card title="Start a club">
        <CreateClubForm />
      </Card>
    </div>
  );
}

async function MyClubs() {
  // The token-expiry check reads the clock: keep it out of the prerendered shell.
  await connection();
  const clubs = await listMyClubs();

  return (
    <Card title="Your clubs">
      {clubs.length === 0 ? (
        <p className="text-sm text-muted">You are not in a club yet. Start one below, or accept an invite.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {clubs.map((club) => (
            <li key={club.id} className="min-w-0 break-words">
              <Link href={`/clubs/${club.id}`} className={linkClasses}>
                {club.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

async function Invitations() {
  // The pending filter and the token-expiry check read the clock: keep them out of the prerendered shell.
  await connection();
  const invites = await listMyPendingInvites();
  if (invites.length === 0) return null;

  return (
    <Card title="Your invitations">
      <ul className="flex flex-col gap-3">
        {invites.map((invite) => (
          <li key={invite.id} className="flex flex-col gap-2 text-sm">
            <span>
              An invitation to join a club. Expires{" "}
              <time dateTime={invite.expires_at}>{invite.expires_at.slice(0, 10)}</time>.
            </span>
            <ActionButton
              action={acceptInviteAction}
              fields={{ invite_id: invite.id }}
              label="Accept"
              pendingLabel="Joining…"
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
