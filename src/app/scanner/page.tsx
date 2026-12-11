import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Method as MethodToggle } from "@/components/home/method";
import { ScannerBoard } from "@/components/scanner/board";
import { ScannerSkeleton } from "@/components/scanner/skeleton";
import { STRETCH_MIN } from "@/components/scanner/types";
import { MarkReady } from "@/components/site/refresher";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { SCREEN_METHOD } from "@/lib/analysis/screen";
import { getScanner } from "@/lib/cg/scanner";

/**
 * Scanner: a live Solana pool scanner in three columns (new pools, almost
 * graduated, graduated). The first snapshot streams from the cached loaders in
 * src/lib/cg/scanner.ts; the board island then polls /api/scanner about every
 * 15 seconds while the tab is visible. Nothing throws to the page: a column
 * that failed says so in words.
 */
export const metadata: Metadata = {
  title: { absolute: "Scanner | Scope" },
  description:
    "A live Solana pool scanner: the newest pools on every DEX and launchpad, bonding curves close to graduating, and tokens that just graduated, screened for likely-rug signals. Figures from CoinGecko onchain.",
};

export default function ScannerPage() {
  return (
    <>
      <TopBar active="scanner" />
      <main className="mx-auto w-full max-w-[1440px] px-10 pt-12 pb-20 max-lg:px-6 max-lg:pt-10 max-sm:px-4 max-sm:pt-8 max-sm:pb-14">
        <div className="flex flex-col gap-8 max-sm:gap-6">
          <header className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1">
            <h1 className="text-[40px] leading-[44px] font-semibold tracking-[-0.025em] text-ink-hi max-sm:text-[34px] max-sm:leading-[40px]">Scanner</h1>
            <p className="text-[15px] leading-[22px] text-ink-3">Live Solana launches, screened for rugs. CoinGecko onchain, every 15s.</p>
          </header>
          <Suspense fallback={<ScannerSkeleton />}>
            <Loaded />
          </Suspense>
          <Method />
        </div>
      </main>
      <AppFooter />
      <Suspense>
        <MarkReady />
      </Suspense>
    </>
  );
}

async function Loaded() {
  await connection();
  const data = await getScanner({ kolWaitMs: 1500 });
  return <ScannerBoard initial={data} />;
}

function Method() {
  return (
    <section aria-label="How the scanner is built" className="max-w-[1040px]">
      <MethodToggle>
      <p>
        <span className="text-ink-2">Sources.</span> New pools are CoinGecko&rsquo;s 40 newest Solana pools, one card per token; CoinGecko lists a pool a minute or a few after it opens, so ages start there. Almost graduated reads the busiest launchpad curves of the last 24 hours (Pump.fun,
        Meteora DBC, Raydium LaunchLab, LetsBonk, Bags) and keeps those {STRETCH_MIN}% or more of the way to graduating. Graduated reads the newest PumpSwap, Meteora DAMM v2 and Raydium pools
        with at least $1K of liquidity and keeps tokens whose curve completed. Bonding progress and graduation times are CoinGecko&rsquo;s launchpad details; liquidity on a curve is what the
        curve holds. For a Pump.fun token CoinGecko hasn&rsquo;t sized yet, FDV is its price times Pump.fun&rsquo;s fixed supply of one billion.
      </p>
      <p>
        <span className="text-ink-2">Screening.</span> {SCREEN_METHOD} On the scanner the two chart checks (a one-way chart, a drop of 80% from the high) don&rsquo;t run, because they need
        hourly candles, so a card without a signal has not been checked for those.
      </p>
      <p>
        <span className="text-ink-2">Curves and first hours.</span> A token still on its bonding curve skips the checks that weigh fees, liquidity or size against its cap: the curve sets
        the price and cap mechanically, holds the tokens it hasn&rsquo;t sold and charges its own fee, so those ratios mean nothing there. Any pool under an hour old (a new curve, a fresh
        migration, a new AMM pool) also skips the estimated-fee check and the buying-against-selling wallet check: minutes of volume say nothing about a cap yet, and buyers far
        outnumbering sellers is how every launch and migration starts. Those checks begin once the pool is an hour old. A
        curve card reads &ldquo;On curve&rdquo; where CoinGecko reports no reserve for it yet; a figure CoinGecko doesn&rsquo;t report is left off the card rather than guessed.
      </p>
      </MethodToggle>
    </section>
  );
}
