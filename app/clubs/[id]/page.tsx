import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { linkClasses } from "@/components/ui/link-classes";
import { listClubInvites } from "@/lib/db/club-invites";
import { requireUser } from "@/lib/db/current-user";
import { getClub, listClubPositions, listMembers } from "@/lib/db/clubs";
import { inviteStatus } from "@/lib/domain/club-invites";
import { canLeaveOrBeRemoved } from "@/lib/domain/clubs";
import { cancelInviteAction, leaveClubAction, removeMemberAction } from "../actions";
import { ActionButton, InviteByEmailForm, InviteLinkForm } from "../club-forms";
import { LoadingCard } from "@/components/ui/loading-card";

export const metadata: Metadata = { title: "Club · StockSonar" };

export default function ClubPage({ params }: PageProps<"/clubs/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/clubs" className={`self-start text-sm ${linkClasses}`}>
        All clubs
      </Link>
      {/* params and the session are request data, so everything streams in behind Suspense. */}
      <Suspense fallback={<LoadingCard>Loading the club…</LoadingCard>}>
        <Club params={params} />
      </Suspense>
    </div>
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
      {/* On a card: a long name (up to 60 characters) wraps below the veil's light top band on a
          phone (app/globals.css), and text never sits bare on the background there. */}
      <Card>
        <h1 className="text-2xl break-words">{club.name}</h1>
      </Card>

      <Card title="Members">
        <ul className="flex flex-col divide-y divide-line">
          {members.map((member) => (
            <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 break-words">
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
          <p className="text-sm text-muted">You are the only admin, so you can&apos;t leave this club.</p>
        )}
      </Card>

      {isAdmin && (
        <Card title="Invite people">
          <InviteByEmailForm clubId={club.id} />
          <InviteLinkForm clubId={club.id} />
          {pending.length > 0 && (
            <ul className="flex flex-col divide-y divide-line border-t border-line">
              {pending.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 break-all">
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
        </Card>
      )}

      <Card title="Club portfolio">
        {positions.length === 0 ? (
          <p className="text-sm text-muted">No positions yet.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {positions.map((position) => (
              <li key={position.id} className="tabular-nums">
                {position.ticker} · {position.quantity} shares
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
