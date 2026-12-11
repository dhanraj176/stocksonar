import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSplit } from "@/components/ui/auth-split";
import { Card } from "@/components/ui/card";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Log in · StockSonar" };

export default function LoginPage() {
  return (
    <AuthSplit>
      <Card className="w-full max-w-sm">
        <h1 className="text-2xl">Log in</h1>
        {/* The form reads ?next= with useSearchParams, so it sits behind Suspense. */}
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <AuthForm mode="login" />
        </Suspense>
      </Card>
    </AuthSplit>
  );
}
