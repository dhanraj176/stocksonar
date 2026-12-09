"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { linkClasses } from "@/components/ui/link-classes";
import { StatusMessage } from "@/components/ui/status-message";
import { logIn, signUp, type AuthFormState } from "./actions";

type AuthFormProps = { mode: "login" | "signup" };

export function AuthForm({ mode }: AuthFormProps) {
  const isSignUp = mode === "signup";
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(
    isSignUp ? signUp : logIn,
    undefined,
  );
  // Passed through to the action, which only redirects to same-site paths.
  const next = useSearchParams().get("next") ?? "";

  return (
    <form action={formAction} className="flex w-full flex-col gap-4">
      <input type="hidden" name="next" value={next} />

      {isSignUp && (
        <Field label="Display name (optional)" name="display_name" maxLength={50} autoComplete="nickname" />
      )}

      <Field label="Email" name="email" type="email" required autoComplete="email" />

      <Field
        label="Password"
        name="password"
        type="password"
        required
        minLength={isSignUp ? 8 : undefined}
        autoComplete={isSignUp ? "new-password" : "current-password"}
      />

      <StatusMessage tone="error">{state?.error}</StatusMessage>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Please wait…" : isSignUp ? "Create account" : "Log in"}
      </Button>

      <p className="text-sm text-muted">
        {isSignUp ? "Already have an account? " : "New to StockSonar? "}
        <Link href={isSignUp ? "/login" : "/signup"} className={linkClasses}>
          {isSignUp ? "Log in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
