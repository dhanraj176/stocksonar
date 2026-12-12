import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/db/current-user";
import { getMyProfile } from "@/lib/db/profiles";
import { Portfolio } from "./portfolio";
import { LoadingCard } from "@/components/ui/loading-card";
import { ReportForm } from "./report-form";
import { ThesisAlerts } from "./thesis-alerts";

export const metadata: Metadata = { title: "Dashboard · StockSonar" };

// The nav and Log out live in AppShell (app/dashboard/layout.tsx).
export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl">Dashboard</h1>
      {/* Weakened theses from stored checks only (no model call); nothing while it loads. */}
      <Suspense fallback={null}>
        <ThesisAlerts />
      </Suspense>
      {/* Reads the session cookie, so it streams in behind Suspense. */}
      <Suspense fallback={<LoadingCard>Loading your account…</LoadingCard>}>
        <Account />
      </Suspense>
      <ReportForm />
      {/* Per-user data plus live quotes: request-time only, so no "use cache", and its own Suspense. */}
      <Suspense fallback={<LoadingCard>Loading your portfolio…</LoadingCard>}>
        <Portfolio />
      </Suspense>
    </div>
  );
}

async function Account() {
  // Both are private-cached Supabase reads; see lib/db/current-user.ts.
  const [user, profile] = await Promise.all([requireUser(), getMyProfile()]);
  const name = profile?.displayName ?? user.email ?? "there";

  return (
    <Card className="sm:flex-row sm:items-center sm:justify-between">
      <p className="min-w-0 break-words">Signed in as {name}.</p>
      <Link href="/import" className={buttonClasses({ variant: "secondary" })}>
        Import holdings from a CSV
      </Link>
    </Card>
  );
}
