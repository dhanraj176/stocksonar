import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign up · StockSonar" };

export default function SignUpPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 overflow-x-clip px-4 py-10">
      <p className="text-lg font-semibold">StockSonar</p>
      <Card className="w-full max-w-sm">
        <h1 className="text-2xl">Create your account</h1>
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <AuthForm mode="signup" />
        </Suspense>
      </Card>
    </main>
  );
}
