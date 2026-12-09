import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Log in · StockSonar" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 overflow-x-clip px-4 py-10">
      <p className="text-lg font-semibold">StockSonar</p>
      <Card className="w-full max-w-sm">
        <h1 className="text-2xl">Log in</h1>
        {/* The form reads ?next= with useSearchParams, so it sits behind Suspense. */}
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <AuthForm mode="login" />
        </Suspense>
      </Card>
    </main>
  );
}
