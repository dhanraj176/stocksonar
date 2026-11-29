"use client";

import { useActionState } from "react";
import {
  createClubAction,
  createInviteLinkAction,
  inviteByEmailAction,
  type ClubFormState,
} from "./actions";

const inputClass =
  "w-full rounded-md border border-black/15 bg-transparent px-3 py-2 dark:border-white/20";
const primaryButton =
  "rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60";
const secondaryButton =
  "rounded-md border border-black/15 px-3 py-1.5 text-sm disabled:opacity-60 dark:border-white/20";

function FormMessage({ state }: { state: ClubFormState }) {
  return (
    <p aria-live="polite" className="min-h-5 text-sm">
      {state && "error" in state ? (
        <span className="text-red-600 dark:text-red-400">{state.error}</span>
      ) : state ? (
        <span>{state.message}</span>
      ) : null}
    </p>
  );
}

export function CreateClubForm() {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(createClubAction, undefined);

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Club name
        <input name="name" required maxLength={60} className={inputClass} />
      </label>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Creating…" : "Create club"}
      </button>
    </form>
  );
}

export function InviteByEmailForm({ clubId }: { clubId: string }) {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(inviteByEmailAction, undefined);

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-3">
      <input type="hidden" name="club_id" value={clubId} />
      <label className="flex flex-col gap-1 text-sm">
        Invite by email
        <input name="email" type="email" required autoComplete="off" className={inputClass} />
      </label>
      <FormMessage state={state} />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Inviting…" : "Create invite"}
      </button>
    </form>
  );
}

export function InviteLinkForm({ clubId }: { clubId: string }) {
  const [state, formAction, pending] = useActionState<ClubFormState, FormData>(createInviteLinkAction, undefined);
  // The link only exists after the action ran in the browser, so reading the
  // origin here can't differ between server and client rendering.
  const link = state && "path" in state && state.path ? `${window.location.origin}${state.path}` : null;

  return (
    <form action={formAction} className="flex w-full max-w-sm flex-col gap-3">
      <input type="hidden" name="club_id" value={clubId} />
      <button type="submit" disabled={pending} className={secondaryButton}>
        {pending ? "Creating…" : "Create invite link"}
      </button>
      {link && (
        <input
          readOnly
          value={link}
          aria-label="Invite link"
          onFocus={(event) => event.currentTarget.select()}
          className={inputClass}
        />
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
      <button type="submit" disabled={pending} className={secondaryButton}>
        {pending ? pendingLabel : label}
      </button>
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
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Joining…" : "Join this club"}
      </button>
    </form>
  );
}
