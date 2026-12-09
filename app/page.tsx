import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HeroVideo } from "@/components/ui/hero-video";
import { PageTransition } from "@/components/ui/page-transition";
import { Wordmark } from "@/components/ui/wordmark";

// Same page width and padding as the signed-in AppShell.
const frame = "mx-auto w-full max-w-280 px-6 lg:px-16";

const STEPS = [
  {
    title: "Import your holdings",
    body: "Upload a CSV with each ticker, how many shares you hold and what you paid. Your positions show up on your dashboard.",
  },
  {
    title: "Get a cited report",
    body: "A report written from SEC filings (10-K, 10-Q, 8-K and Form 4 insider trades). Every claim links to its source, and a devil's-advocate section argues the other side.",
  },
  {
    title: "Share it with your club",
    body: "Create an investment club and invite members, so your group researches together.",
  },
];

// The public landing page. Static, with no session read: signed-in visitors see it too, as before.
// Only the copy and the step cards pop in; the header, the video and the wash never animate.
// No root app/template.tsx: it would also wrap the AppShell layouts and animate their header.
export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col overflow-x-clip">
      <header className="bg-paper md:absolute md:inset-x-0 md:top-0 md:z-20 md:bg-transparent">
        <div className={`${frame} flex items-center justify-between gap-4 py-3`}>
          <Wordmark />
          <nav aria-label="Site" className="flex items-center gap-2 md:gap-6">
            <a
              href="#how-it-works"
              className="hidden min-h-11 items-center text-sm font-medium text-text hover:text-ink-hover md:inline-flex"
            >
              How it works
            </a>
            <Link
              href="/login"
              className="hidden min-h-11 items-center text-sm font-medium text-text hover:text-ink-hover md:inline-flex"
            >
              Log in
            </Link>
            <Link href="/signup" className={buttonClasses({ size: "sm" })}>
              Create an account
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <section aria-labelledby="hero-title" className="relative bg-paper md:flex md:min-h-dvh md:flex-col">
          <div className={`${frame} relative z-10 pt-6 pb-10 md:pt-24 lg:pt-28`}>
            <PageTransition>
              <div className="flex max-w-160 flex-col items-start gap-5">
                <p className="text-sm font-medium tracking-[0.14em] text-muted uppercase">For investment clubs</p>
                <h1 id="hero-title" className="text-[clamp(44px,5vw,68px)] leading-[1.05]">
                  <span className="block text-text">Know why you own it.</span>{" "}
                  <span className="block text-ink">Research, not advice.</span>
                </h1>
                <p className="max-w-140 text-lg text-muted">
                  Record why you own each stock. StockSonar tracks the evidence for and against that reason, with
                  every claim linked to its source.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link href="/signup" className={buttonClasses()}>
                    Create an account
                  </Link>
                  <Link href="/login" className={buttonClasses({ variant: "secondary" })}>
                    Log in
                  </Link>
                </div>
              </div>
            </PageTransition>
          </div>

          {/* Full-bleed behind the hero from md; below md a 16:9 band under the copy. */}
          <HeroVideo
            src="/hero/landing-hero.mp4"
            smallSrc="/hero/landing-hero-sm.mp4"
            poster="/hero/landing-hero-start.jpg"
            still="/hero/landing-hero-still.jpg"
            width={1600}
            height={900}
            objectPosition="50% 50%"
            minWidth={0}
            eager
            className="relative aspect-video w-full md:absolute md:inset-0 md:aspect-auto"
          />
          <div aria-hidden="true" className="hero-wash pointer-events-none absolute inset-0 hidden md:block" />

          <p className={`${frame} py-3 text-xs text-muted md:absolute md:inset-x-0 md:bottom-0 md:z-10 md:py-6`}>
            Video generated with Google Veo
          </p>
        </section>

        <section id="how-it-works" aria-labelledby="how-it-works-title" className="bg-canvas">
          <div className={`${frame} flex flex-col gap-8 py-16 lg:py-24`}>
            <h2 id="how-it-works-title" className="text-3xl">
              How it works
            </h2>
            <PageTransition>
              <ol className="grid gap-6 md:grid-cols-3">
                {STEPS.map((step, i) => (
                  <li key={step.title} className="flex">
                    <Card className="w-full">
                      <p className="text-sm font-medium text-muted">Step {i + 1}</p>
                      <h3 className="text-xl">{step.title}</h3>
                      <p className="text-muted">{step.body}</p>
                    </Card>
                  </li>
                ))}
              </ol>
            </PageTransition>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas">
        <div className={`${frame} flex flex-col gap-1 py-8 text-sm text-muted`}>
          <p>Research, not advice. StockSonar never tells you to buy or sell.</p>
          <p>Reports are written by an AI model from SEC filings and checked for citations.</p>
          <p>Video generated with Google Veo.</p>
        </div>
      </footer>
    </div>
  );
}
