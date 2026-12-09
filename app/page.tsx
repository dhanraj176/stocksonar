import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <Card className="w-full max-w-lg items-center text-center">
        <h1 className="text-3xl font-semibold">StockSonar</h1>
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
  );
}
