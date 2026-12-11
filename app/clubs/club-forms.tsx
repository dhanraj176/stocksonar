"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import {
  createClubAction,
  createInviteLinkAction,
  inviteByEmailAction,
  type ClubFormState,
} from "./actions";

function FormMessage({ state }: { state: ClubFormState }) {
  if (state && "error" in state) return <StatusMessage tone="error">{state.error}</StatusMessage>;
  return <StatusMessage tone={state ? "success" : "neutral"}>{state ? state.message : null}</StatusMessage>;
}

export function CreateClubForm() {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(createClubAction, undefined);

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-3">
      <Field label="Club name" name="name" required maxLength={60} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create club"}
      </Button>
    </form>
  );
}

export function InviteByEmailForm({ clubId }: { clubId: string }) {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(inviteByEmailAction, undefined);

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-3">
      <input type="hidden" name="club_id" value={clubId} />
      <Field label="Invite by email" name="email" type="email" required autoComplete="off" />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Inviting…" : "Create invite"}
      </Button>
    </form>
  );
}

export function InviteLinkForm({ clubId }: { clubId: string }) {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(createInviteLinkAction, undefined);
  // The link only exists after the action ran in the browser, so reading the
  // origin here can't differ between server and client rendering.
  const link = state && "path" in state && state.path ? `${window.location.origin}${state.path}` : null;

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col items-start gap-3">
      <input type="hidden" name="club_id" value={clubId} />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {pending ? "Creating…" : "Create invite link"}
      </Button>
      {link && (
        <div className="w-full">
          {/* Visible label "Invite link", the same accessible name as the old aria-label. */}
          <Field label="Invite link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
        </div>
      )}
      <FormMessage state={state} />
    </form>
  );
}

type ActionButtonProps = {
  action: (state: ClubFormState, formData: FormData) => Promise<ClubFormState>;
  fields: Record<string, string>;
  label: string;
  pendingLabel: string;
};

// A one-button form for actions such as cancel, remove, leave and accept.
export function ActionButton({ action, fields, label, pendingLabel }: ActionButtonProps) {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(action, undefined);

  return (
    <form action={formAction} className="flex flex-col items-start gap-1">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
      <FormMessage state={state} />
    </form>
  );
}

export function JoinButton({
  action,
  token,
}: {
  action: (state: ClubFormState, formData: FormData) => Promise<ClubFormState>;
  token: string;
}) {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(action, undefined);

  return (
    <form action={formAction} className="flex flex-col items-start gap-3">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Joining…" : "Join this club"}
      </Button>
    </form>
  );
}
