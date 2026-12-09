import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { listClubInvites } from "@/lib/db/club-invites";
import { requireUser } from "@/lib/db/current-user";
import { getClub, listClubPositions, listMembers } from "@/lib/db/clubs";
import { inviteStatus } from "@/lib/domain/club-invites";
import { canLeaveOrBeRemoved } from "@/lib/domain/clubs";
import { cancelInviteAction, leaveClubAction, removeMemberAction } from "../actions";
import { ActionButton, InviteByEmailForm, InviteLinkForm } from "../club-forms";

export const metadata: Metadata = { title: "Club · StockSonar" };

export default function ClubPage({ params }: PageProps<"/clubs/[id]">) {
  return (
    <main className="flex flex-1 flex-col gap-8 p-8">
      <Link href="/clubs" className="text-sm underline">
        All clubs
      </Link>
      {/* params and the session are request data, so everything streams in behind Suspense. */}
      <Suspense fallback={<p className="text-sm">Loading the club…</p>}>
        <Club params={params} />
      </Suspense>
    </main>
  );
}

async function Club({ params }: { params: PageProps<"/clubs/[id]">["params"] }) {
  // The token-expiry check and the pending-invite filter read the clock: keep them out of the prerendered shell.
  await connection();
  const { id } = await params;
  const [user, club] = await Promise.all([requireUser(), getClub(id)]);
  // A club you aren't in looks exactly like one that doesn't exist.
  if (!club) notFound();

  const [members, positions] = await Promise.all([listMembers(club.id), listClubPositions(club.id)]);
  const me = members.find((member) => member.user_id === user.id);
  const isAdmin = me?.role === "admin";
  const invites = isAdmin ? await listClubInvites(club.id) : [];
  const pending = invites.filter((invite) => inviteStatus(invite, new Date()) === "pending");

  return (
    <>
      <h1 className="text-2xl font-semibold">{club.name}</h1>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Members</h2>
        <ul className="flex flex-col gap-3">
          {members.map((member) => (
            <li key={member.user_id} className="flex flex-wrap items-start gap-3 text-sm">
              <span>
                {member.display_name ?? "Member"} · {member.role}
                {member.user_id === user.id ? " (you)" : ""}
              </span>
              {isAdmin && member.user_id !== user.id && canLeaveOrBeRemoved(members, member.user_id) && (
                <ActionButton
                  action={removeMemberAction}
                  fields={{ club_id: club.id, user_id: member.user_id }}
                  label="Remove"
                  pendingLabel="Removing…"
                />
              )}
            </li>
          ))}
        </ul>
        {me && canLeaveOrBeRemoved(members, user.id) && (
          <ActionButton
            action={leaveClubAction}
            fields={{ club_id: club.id }}
            label="Leave club"
            pendingLabel="Leaving…"
          />
        )}
        {isAdmin && !canLeaveOrBeRemoved(members, user.id) && (
          <p className="text-sm">You are the only admin, so you can&apos;t leave this club.</p>
        )}
      </section>

      {isAdmin && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-medium">Invite people</h2>
          <InviteByEmailForm clubId={club.id} />
          <InviteLinkForm clubId={club.id} />
          {pending.length > 0 && (
            <ul className="flex flex-col gap-3">
              {pending.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-start gap-3 text-sm">
                  <span>
                    {invite.email ?? "Invite link"} · expires{" "}
                    <time dateTime={invite.expires_at}>{invite.expires_at.slice(0, 10)}</time>
                  </span>
                  <ActionButton
                    action={cancelInviteAction}
                    fields={{ club_id: club.id, invite_id: invite.id }}
                    label="Cancel"
                    pendingLabel="Cancelling…"
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Club portfolio</h2>
        {positions.length === 0 ? (
          <p className="text-sm">No positions yet.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {positions.map((position) => (
              <li key={position.id}>
                {position.ticker} · {position.quantity} shares
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
