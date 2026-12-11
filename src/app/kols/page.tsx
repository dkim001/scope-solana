import type { Metadata } from "next";
import { Suspense } from "react";
import { MarketStatusItems } from "@/components/site/market-context";
import { MarkReady } from "@/components/site/refresher";
import { StatusBar } from "@/components/site/statusbar";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { KolsBody } from "@/components/kols/kols-body";
import { KolsSkeleton } from "@/components/kols/skeleton";
import { getKolSweep } from "@/lib/cg/kols";
import { KOL_SOURCE, KOLS, kolSnapshotLabel } from "@/lib/kols/list";

export const metadata: Metadata = {
  title: "KOLs",
  description:
    "What Solana wallets attributed to key opinion leaders by kolscan.io bought and sold in the last 24 hours, from CoinGecko onchain trades.",
};

/**
 * /kols (v6): the head, sentence and four key figures beside a compact
 * leaderboard, then "What KOLs are buying", every tracked KOL and the recent
 * trades. Everything but the head streams from one cached 24h sweep
 * (src/lib/cg/kols.ts).
 */
export default function KolsPage() {
  return (
    <>
      <TopBar active="kols" />
      <main className="mx-auto w-full max-w-[1360px] px-10 pt-14 pb-28 max-lg:px-6 max-lg:pt-10 max-sm:px-4 max-sm:pt-8 max-sm:pb-20">
        <Suspense fallback={<KolsSkeleton head={<Head />} />}>
          <KolsBody head={<Head />} />
        </Suspense>
      </main>
      <AppFooter />
      <Suspense fallback={<StatusBar left={<MarketStatusItems />} lensKeys={null} />}>
        <KolsStatusBar />
      </Suspense>
      <Suspense>
        <MarkReady />
      </Suspense>
    </>
  );
}

function Head() {
  return (
    <header>
      <h1 className="text-display font-semibold text-ink-hi max-md:text-heading">KOLs</h1>
      <p className="mt-3 max-w-[64ch] text-lead text-ink-3">
        {KOLS.length} Solana wallets from{" "}
        <a href={KOL_SOURCE.url} target="_blank" rel="noreferrer noopener" className="lnk" title={`List snapshot: ${kolSnapshotLabel()}`}>
          kolscan.io<span className="go" aria-hidden="true">↗</span>
        </a>
        , last 24h. CoinGecko onchain.
      </p>
    </header>
  );
}

async function KolsStatusBar() {
  const s = await getKolSweep().catch(() => null);
  return <StatusBar left={<MarketStatusItems />} updatedAt={s && s.asOf ? s.asOf * 1000 : null} lensKeys={null} />;
}
