import type { Metadata } from "next";
import { Suspense } from "react";
import { MarkReady, Refresher } from "@/components/site/refresher";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { SearchNotice } from "@/components/home/notice";
import { MajorsSection, MarketMoversBand } from "@/components/home/movers";
import { MarketsHeatmapSection } from "@/components/markets/heatmap-section";
import { Highlights } from "@/components/markets/highlights";
import { MarketsHead } from "@/components/markets/page-head";
import { PerpsSection } from "@/components/markets/perps";
import { SectorMovesSection } from "@/components/markets/sectors";
import { SolanaBand } from "@/components/markets/solana-band";
import { TrendingSearchesSection } from "@/components/markets/trending";
import { UpcomingCatalysts } from "@/components/markets/upcoming";
import { WhyMovedSection } from "@/components/markets/why-moved";

/**
 * Markets (v6): all of crypto, Bitcoin and the alts. Laid out unlike the
 * Solana page: the heat map leads at full width, then the market figures and
 * the majors, then a two-column grid from 1280px up (movers, gainers over
 * losers, beside the upcoming catalysts), then the news beside CoinGecko's
 * trending searches, then perps, sectors and the Solana link.
 *
 * Every module streams inside its own Suspense boundary from cached loaders
 * and records its failures in words; nothing throws to the page. Method notes
 * sit behind each section's "Method" tip.
 */
export const metadata: Metadata = {
  // The layout's "%s | Scope" template skips a page in its own segment, so the full title is given here.
  title: { absolute: "Markets | Scope" },
  description: "All of crypto, Bitcoin and the alts: a heat map of the top 100 coins, the majors, the biggest movers and why they moved, upcoming macro catalysts, and the news around them. Figures from CoinGecko.",
};

export default function MarketsPage({ searchParams }: PageProps<"/markets">) {
  return (
    <>
      <TopBar active="markets" />
      <Suspense fallback={null}>
        <SearchNotice searchParams={searchParams} />
      </Suspense>
      <main className="mx-auto w-full max-w-[1360px] px-10 pt-12 pb-28 max-lg:px-6 max-lg:pt-10 max-sm:px-4 max-sm:pt-8 max-sm:pb-20">
        <div className="flex flex-col gap-16 max-sm:gap-10 lg:gap-24">
          <div className="flex flex-col gap-12 max-sm:gap-10">
            <MarketsHead />
            <MarketsHeatmapSection />
          </div>
          <div className="flex flex-col gap-16 max-sm:gap-10">
            <Highlights />
            <MajorsSection />
          </div>
          <div className="grid grid-cols-1 gap-x-16 gap-y-16 max-sm:gap-y-10 xl:grid-cols-12">
            <MarketMoversBand className="xl:col-span-7" />
            <UpcomingCatalysts className="min-w-0 xl:col-span-5" />
          </div>
          <div className="grid grid-cols-1 gap-x-16 gap-y-16 max-sm:gap-y-10 lg:grid-cols-12">
            <WhyMovedSection className="lg:col-span-8" />
            <TrendingSearchesSection className="min-w-0 lg:col-span-4" />
          </div>
          <PerpsSection />
          <SectorMovesSection />
          <SolanaBand />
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
