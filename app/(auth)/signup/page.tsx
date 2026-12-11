import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSplit } from "@/components/ui/auth-split";
import { Card } from "@/components/ui/card";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign up · StockSonar" };

export default function SignUpPage() {
  return (
    <AuthSplit>
      <Card className="w-full max-w-sm">
        <h1 className="text-2xl">Create your account</h1>
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <AuthForm mode="signup" />
        </Suspense>
      </Card>
    </AuthSplit>
  );
}
