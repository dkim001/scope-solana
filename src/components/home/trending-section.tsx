import { Suspense } from "react";
import { SCREEN_METHOD } from "@/lib/analysis/screen";
import { getTokenSafetyMany, getTrendingTableFull } from "@/lib/cg/hub";
import { getPoolCandlesMany } from "@/lib/cg/pool-candles";
import type { TrendingTablePool } from "@/lib/hub-types";
import { getKolBuying, KOL_SOURCE } from "@/lib/kols";
import { kolAvatar, kolDisplayName, kolInitials } from "@/lib/kols/list";
import { TREND_BAR, trendDepth, trendRow } from "./trending-rows";
import { TrendingTable, type TrendKols, type TrendMeta, type TrendRow } from "./trending-table";

/**
 * TrendingSection (v5, the Solana page): the rebuilt trending table, no props,
 * its own Suspense boundary and skeleton. Server side it reads GeckoTerminal's
 * trending lists once (getTrendingTableFull: 24h, 1h, and with a key 6h and
 * 5m), then real hourly candles and token info (holders, GT score,
 * authorities, the logo when the list had none; key only) for the rows the
 * default view can show: the 24h list in its order, 20 rows plus room for the
 * ones screening hides. Every other row (the 5m, 1h and 6h lists, Gainers,
 * Most bought) gets its candles from loadTrendDepth, in the background after
 * the first paint or when a tab or window brings it into view, so a cold page
 * spends about 26 + 26 calls here before it renders. Per-pool
 * reads are cached (candles 20 minutes, token info 6 hours). The KOL chips
 * stream in on their own: the table never waits for the wallet sweep. Nothing
 * here throws: each source names its own failure.
 */

/** Rows that get candles and token info on the first render: 20 shown plus room for hidden ones. */
const DEEP_DEFAULT = 26;

/** The default view's order: the 24h trending list; the 1h list only when the 24h one is missing. */
function defaultOrder(pools: TrendingTablePool[]): TrendingTablePool[] {
  const by24 = pools.filter((p) => p.rank["24h"] != null).sort((a, b) => (a.rank["24h"] ?? 0) - (b.rank["24h"] ?? 0));
  if (by24.length) return by24;
  return pools.filter((p) => p.rank["1h"] != null).sort((a, b) => (a.rank["1h"] ?? 0) - (b.rank["1h"] ?? 0));
}

export function TrendingSection() {
  return (
    <section aria-labelledby="trending-title" className="min-w-0">
      <Suspense fallback={<TrendingSkeleton />}>
        <TrendingLoaded />
      </Suspense>
    </section>
  );
}

async function kolsByMint(): Promise<TrendKols> {
  try {
    const r = await getKolBuying(24);
    return {
      status: r.status,
      byMint: Object.fromEntries(
        r.tokens.map((t) => [
          t.mint,
          t.kols.filter(Boolean).map((k) => ({ name: kolDisplayName(k) || k.name, avatar: kolAvatar(k), initials: kolInitials(k) })),
        ]),
      ),
    };
  } catch {
    return { status: "unavailable", byMint: {} };
  }
}

async function TrendingLoaded() {
  // Started now, awaited by the chips on the client: the table renders without it.
  const kols = kolsByMint();
  const data = await getTrendingTableFull();
  const deep = defaultOrder(data.pools).slice(0, DEEP_DEFAULT);
  const [candles, safety] = await Promise.all([getPoolCandlesMany(deep.map((p) => ({ pool: p.pool, token: p.mint }))), getTokenSafetyMany(deep.map((p) => p.mint))]);

  const rows: TrendRow[] = data.pools.map((p) => trendRow(p, trendDepth(p, candles.get(p.pool), safety.get(p.mint), data.solPriceUsd)));

  const meta: TrendMeta = {
    asOf: data.asOf,
    lists: { "24h": data.lists["24h"], "1h": data.lists["1h"], "6h": data.lists["6h"] ?? "not-read", "5m": data.lists["5m"] ?? "not-read" },
    method: SCREEN_METHOD,
    bar: { liquidity: TREND_BAR.liquidity, volume24h: TREND_BAR.volume24h },
    kolSource: KOL_SOURCE.name,
    tokenInfo: safety.size > 0,
    message: data.pools.length ? null : data.message,
  };
  return <TrendingTable rows={rows} meta={meta} kols={kols} />;
}

/* ---------- Skeleton ---------- */

function Bone({ className }: { className: string }) {
  return <span className={`skeleton block rounded-[6px] ${className}`} />;
}

export function TrendingSkeleton() {
  return (
    <div aria-busy="true">
      <div className="section-head">
        <div className="sh-text">
          <h2 id="trending-title">Trending on Solana</h2>
          <p className="desc">GeckoTerminal&apos;s trending list, in its order, screened for rugs.</p>
        </div>
        <div className="tools max-md:w-full">
          <Bone className="h-9 w-[268px] max-md:h-11 max-md:w-full" />
          <Bone className="h-9 w-[184px] max-md:h-11 max-md:w-full" />
          <Bone className="h-9 w-[96px] max-md:h-11 max-md:flex-1" />
          <Bone className="h-9 w-[112px] max-md:h-11 max-md:flex-1" />
        </div>
      </div>
      <div className="h-10 shadow-[inset_0_-1px_0_var(--line-hair)] max-md:h-11" />
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i}>
          <div className="flex h-16 items-center gap-3 px-4 max-md:hidden">
            <Bone className="h-8 w-8 rounded-[8px]" />
            <span className="space-y-1.5">
              <Bone className="h-4 w-28" />
              <Bone className="h-3.5 w-16" />
            </span>
            <Bone className="ml-auto h-4 w-16" />
            <Bone className="h-7 w-32 max-lg:hidden" />
            <Bone className="h-4 w-16" />
            <Bone className="h-4 w-16" />
          </div>
          {/* Phones: the two-line card, 70px as drawn */}
          <div className="flex h-[70px] items-center gap-3 md:hidden">
            <Bone className="h-9 w-9 shrink-0 rounded-[9px]" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="flex items-center gap-3">
                <Bone className="h-4 w-28" />
                <Bone className="ml-auto h-4 w-16" />
                <Bone className="h-4 w-12" />
              </span>
              <span className="flex items-center gap-3">
                <Bone className="h-3.5 w-14" />
                <Bone className="h-3.5 w-16" />
                <Bone className="h-3.5 w-16" />
              </span>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
