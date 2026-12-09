import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listMyPendingInvites } from "@/lib/db/club-invites";
import { listMyClubs } from "@/lib/db/clubs";
import { acceptInviteAction } from "./actions";
import { ActionButton, CreateClubForm } from "./club-forms";

export const metadata: Metadata = { title: "Clubs · StockSonar" };

export default function ClubsPage() {
  return (
    <main className="flex flex-1 flex-col gap-8 p-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">Clubs</h1>
        <Link href="/dashboard" className="text-sm underline">
          Dashboard
        </Link>
      </div>
      {/* Both lists read the session cookie, so they stream in behind Suspense. */}
      <Suspense fallback={<p className="text-sm">Loading your clubs…</p>}>
        <Invitations />
        <MyClubs />
      </Suspense>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Start a club</h2>
        <CreateClubForm />
      </section>
    </main>
  );
}

async function MyClubs() {
  // The token-expiry check reads the clock: keep it out of the prerendered shell.
  await connection();
  const clubs = await listMyClubs();

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Your clubs</h2>
      {clubs.length === 0 ? (
        <p className="text-sm">You are not in a club yet. Start one below, or accept an invite.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {clubs.map((club) => (
            <li key={club.id}>
              <Link href={`/clubs/${club.id}`} className="underline">
                {club.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Invitations() {
  // The pending filter and the token-expiry check read the clock: keep them out of the prerendered shell.
  await connection();
  const invites = await listMyPendingInvites();
  if (invites.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Your invitations</h2>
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
    </section>
  );
}
