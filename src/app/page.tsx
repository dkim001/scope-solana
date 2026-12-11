import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MarkReady, Refresher } from "@/components/site/refresher";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { KolStrip, KolStripSkeleton } from "@/components/home/kol-strip";
import { SearchNotice } from "@/components/home/notice";
import { HighlightCards, HighlightCardsSkeleton } from "@/components/home/solana-cards";
import { SentenceOfDay, SentenceSkeleton, SolanaHead } from "@/components/home/solana-head";
import { FRAME, SECTION } from "@/components/home/solana-parts";
import { TrenchesSection, TrenchesSkeleton } from "@/components/home/trenches";
import { TrendingSection } from "@/components/home/trending-section";
import { WhyMovedSection, WhyMovedSkeleton } from "@/components/home/why-moved";
import { UpcomingCatalysts } from "@/components/markets/upcoming";

/**
 * The Solana page (/, v6). A trader's desk rather than a stacked list:
 *   head        "Solana" and one short line on the left, the sentence of the
 *               day on the right
 *   hero        the trenches heat map beside a rail of three glass cards (SOL,
 *               where trending tokens trade, KOL net flow) from 1280px up;
 *               below that the cards follow the map in a row (a carousel on phones)
 *   trending    the trending table, full width
 *   evidence    "Why they moved" beside a rail of what KOLs are buying and the
 *               upcoming catalysts from 1280px up; stacked below that
 *   scanner     one row pointing to /scanner
 * Every module streams in its own Suspense boundary from cached loaders, says
 * in words when its data didn't load, and names its own source and window;
 * long method notes sit behind each section's "Method" toggle.
 */
export const metadata: Metadata = {
  title: { absolute: "Scope: Solana tokens, what moved them and why" },
  description: "Solana tokens trending on GeckoTerminal, screened for rug signals, with why they moved, upcoming catalysts and KOL flows, from CoinGecko data.",
};

export default function SolanaPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <TopBar active="solana" />
      <main className="pb-8">
        <Suspense fallback={null}>
          <SearchNotice searchParams={searchParams} />
        </Suspense>
        <div className={FRAME}>
          <SolanaHead
            sentence={
              <Suspense fallback={<SentenceSkeleton />}>
                <SentenceOfDay />
              </Suspense>
            }
          />

          <div className="mt-12 grid grid-cols-1 gap-x-8 gap-y-12 max-lg:mt-10 max-sm:mt-8 max-sm:gap-y-10 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
            <section aria-labelledby="trenches" className="min-w-0 scroll-mt-20">
              <Suspense fallback={<TrenchesSkeleton />}>
                <TrenchesSection />
              </Suspense>
            </section>
            <section aria-label="Solana at a glance" className="min-w-0">
              <Suspense fallback={<HighlightCardsSkeleton />}>
                <HighlightCards />
              </Suspense>
            </section>
          </div>

          {/* The trending table owns its section, Suspense boundary and skeleton (solana-trending). */}
          <div className={SECTION}>
            <TrendingSection />
          </div>

          <div className={`${SECTION} grid grid-cols-1 gap-x-14 gap-y-20 max-lg:gap-y-12 max-sm:gap-y-10 xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start`}>
            <section aria-labelledby="why" className="min-w-0 scroll-mt-20">
              <Suspense fallback={<WhyMovedSkeleton />}>
                <WhyMovedSection />
              </Suspense>
            </section>
            <div className="flex min-w-0 flex-col gap-20 max-lg:gap-12 max-sm:gap-10">
              <section aria-labelledby="kols" className="min-w-0 scroll-mt-20">
                <Suspense fallback={<KolStripSkeleton />}>
                  <KolStrip />
                </Suspense>
              </section>
              {/* Markets owns this module, its heading and its empty state; it renders nothing when there is nothing to show. */}
              <Suspense fallback={null}>
                <UpcomingCatalysts />
              </Suspense>
            </div>
          </div>

          <Link
            href="/scanner"
            prefetch={false}
            className={`${SECTION} flex min-h-11 items-center justify-between gap-4 rounded-[14px] bg-pane px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-line)] transition-colors hover:bg-raised active:bg-raised`}
          >
            <span className="min-w-0">
              <span className="block text-body font-semibold text-ink">Scanner</span>
              <span className="mt-1 block text-cell text-pretty text-ink-3">New pools, bonding curves and graduations, live.</span>
            </span>
            <span aria-hidden className="flex-none text-[17px] text-ink-3">
              →
            </span>
          </Link>
        </div>
      </main>
      <AppFooter />
      <Suspense>
        <Refresher />
        <MarkReady />
      </Suspense>
    </>
  );
}
