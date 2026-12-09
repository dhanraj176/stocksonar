import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageTransition } from "@/components/ui/page-transition";

export default function Home() {
  // No root app/template.tsx: it would also wrap the AppShell layouts and animate their header.
  return (
    <PageTransition>
      <main className="flex flex-1 flex-col items-center justify-center overflow-x-clip px-4 py-10">
        <Card className="w-full max-w-lg items-center text-center">
          <h1 className="text-3xl">StockSonar</h1>
          <p className="text-muted">
            Record why you own each stock. StockSonar tracks the evidence for and against that reason,
            with every claim linked to its source. Research, not advice.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonClasses()}>
              Create an account
            </Link>
            <Link href="/login" className={buttonClasses({ variant: "secondary" })}>
              Log in
            </Link>
          </div>
        </Card>
      </main>
    </PageTransition>
  );
}
