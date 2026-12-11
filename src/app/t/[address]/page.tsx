import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { StatusBar } from "@/components/site/statusbar";
import { MarketStatusItems } from "@/components/site/market-context";
import { LensProvider } from "@/components/site/lens";
import { MarkReady, Refresher } from "@/components/site/refresher";
import { DeskStateProvider } from "@/components/token/desk-state";
import { TokenWorkspace } from "@/components/token/workspace";
import { ACTION_BAR_SPACE } from "@/components/token/tabs-phone";
import { IdentityBlock, IdentityPairs } from "@/components/token/token-header";
import { Rail, RailSkeleton } from "@/components/token/rail-parts";
import { HoldersTable, PoolsTable, hasHolderRows } from "@/components/token/tables";
import { TradingZones } from "@/components/token/trading-zones";
import { AttentionPanel, AttentionSkeleton } from "@/components/token/attention";
import { getCachedTokenLookup } from "@/lib/report";
import { Tile } from "@/components/ui/primitives";
import { getSolCandles } from "@/lib/cg/core";
import { buildTradePlan } from "@/lib/analysis/trade-plan";
import { cgRank } from "@/lib/share/rank";
import { isLargeCap } from "@/lib/share/large-cap";
import { loadTwin, viewOf } from "@/lib/share/listed";

export { generateTokenMetadata as generateMetadata } from "@/lib/share/metadata";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const WINDOWS = ["5m", "1h", "6h", "24h"] as const;

/**
 * The token page (spec 6.3): a locked workspace on the desk, one column on
 * phones (6.4). Data comes from the cached report inside Suspense; the
 * workspace shell, the lens and the desk state are client islands around
 * server-rendered sections.
 */
export default function TokenPage({ params }: PageProps<"/t/[address]">) {
  return (
    <>
      <TopBar />
      <Suspense fallback={<DeskSkeleton />}>
        <TokenView params={params} />
      </Suspense>
      <AppFooter />
      {/* Room for the fixed phone Watch and Share bar; the phone tab bar's room is the body padding. */}
      <div aria-hidden className="lg:hidden" style={{ height: ACTION_BAR_SPACE }} />
      <Suspense fallback={null}>
        <Refresher />
        <MarkReady />
      </Suspense>
    </>
  );
}

/** The latest SOL price for the In SOL line; null when it can't be read. */
async function solPrice(): Promise<number | null> {
  try {
    const last = (await getSolCandles(2)).at(-1);
    return last && Number.isFinite(last.close) && last.close > 0 ? last.close : null;
  } catch {
    return null;
  }
}

async function TokenView({ params }: { params: PageProps<"/t/[address]">["params"] }) {
  const { address } = await params;
  if (!BASE58.test(address)) notFound();
  // The twin read (wrapped SOL's SOL figures) runs beside the report; it is null for every other mint.
  const [lookup, sol, twin] = await Promise.all([getCachedTokenLookup(address), solPrice(), loadTwin(address)]);
  if (lookup.status === "not-found") notFound();
  // Every lookup failed (usually the keyless rate limit): say so, never "not found".
  if (lookup.status === "unavailable") return <TokenUnavailable address={address} />;
  // Wrapped SOL shows SOL's CoinGecko market cap, levels and age, not the wrapped supply's (lib/share/listed).
  const r = viewOf(lookup.report, twin);
  const plan = buildTradePlan(r);
  const holderCount = r.holders?.rows.length ?? r.rpcHolders?.length ?? null;
  // CoinGecko's rank, not awaited here: the rail and the share sheet wait on it inside their own Suspense.
  const rank = cgRank(r.info?.coingeckoId);
  const largeCap = rank.then((n) => isLargeCap(r, n));

  return (
    <>
      <LensProvider windows={WINDOWS} defaultWindow="24h">
        <DeskStateProvider>
          <TokenWorkspace
            r={r}
            plan={plan}
            largeCap={largeCap}
            identity={<IdentityBlock r={r} className="max-lg:col-span-2" />}
            pairs={<IdentityPairs r={r} solPrice={sol} />}
            rail={
              <Suspense fallback={<RailSkeleton />}>
                <Rail r={r} rank={rank} />
              </Suspense>
            }
            holders={hasHolderRows(r) ? <HoldersTable r={r} /> : undefined}
            holderCount={holderCount}
            zones={
              r.profile && r.priceUsd ? (
                <TradingZones bare profile={r.profile} price={r.priceUsd} levelSupply={r.levelSupply} levelLabel={r.levelLabel} />
              ) : undefined
            }
            pools={r.pools.length ? <PoolsTable r={r} /> : undefined}
            attention={
              <Suspense fallback={<AttentionSkeleton />}>
                <AttentionPanel r={r} />
              </Suspense>
            }
          />
        </DeskStateProvider>
      </LensProvider>
      <StatusBar left={<MarketStatusItems />} updatedAt={r.generatedAt * 1000} lensKeys="1–4" />
    </>
  );
}

/** Same frame as the desk, so nothing jumps when the report streams in. */
function DeskSkeleton() {
  return (
    <main className="desk desk-locked token-ws max-lg:flex max-lg:flex-col max-lg:gap-6 max-lg:px-4 max-lg:pt-4" aria-busy="true" aria-label="Loading token">
      <div className="identity tile-hero max-lg:grid-cols-1 max-lg:p-4">
        <div className="flex items-center gap-3">
          <div className="skeleton size-10 shrink-0" style={{ borderRadius: 10 }} />
          <div className="grid flex-1 gap-2">
            <div className="skeleton h-6 w-32" />
            <div className="skeleton h-[18px] w-44" />
          </div>
        </div>
        <div className="grid gap-2 max-lg:mt-4">
          <div className="skeleton h-[18px] w-24" />
          <div className="skeleton h-10 w-44" />
        </div>
        {/* Phones: the window lens and the two-by-two pairs, at their real heights. */}
        <div className="skeleton mt-3 h-11 w-full lg:hidden" style={{ borderRadius: 10 }} />
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-5 py-2.5 lg:hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="grid gap-1.5">
              <div className="skeleton h-[18px] w-16" />
              <div className="skeleton h-6 w-24" />
            </div>
          ))}
        </div>
      </div>
      <div className="feed tile-flush max-[1399px]:hidden">
        <div className="grid gap-3 p-4">
          <div className="skeleton h-5 w-32" />
          <div className="skeleton h-16 w-full" />
          <div className="skeleton h-16 w-full" />
        </div>
      </div>
      <div className="main">
        <div className="tile-frame skeleton min-h-[340px] max-lg:h-[380px]" />
        <div className="tile-frame skeleton max-lg:hidden" />
      </div>
      <div className="rail tile max-lg:hidden">
        {/* Performance: four label-over-figure cells, then Flow's window strip and rows */}
        <div className="grid gap-4 p-4">
          <div className="skeleton h-5 w-28" />
          <div className="grid grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="grid gap-1">
                <div className="skeleton h-[18px] w-8" />
                <div className="skeleton h-6 w-16" />
              </div>
            ))}
          </div>
          <div className="skeleton mt-4 h-5 w-36" />
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-24 w-full" />
        </div>
      </div>
    </main>
  );
}

function TokenUnavailable({ address }: { address: string }) {
  return (
    <div className="desk">
      <Tile variant="hero" className="mx-auto w-full max-w-[640px] p-6">
        <h1 className="text-title font-semibold text-ink">Couldn&apos;t load this token right now</h1>
        <p className="mt-2 text-body text-ink-2">
          CoinGecko&apos;s API didn&apos;t answer for this address, usually because of a short rate limit. It isn&apos;t a sign the token doesn&apos;t
          exist. Try again in a minute.
        </p>
        <p className="mt-1 truncate font-mono text-label text-ink-3">{address}</p>
        <a href={`/t/${address}`} className="btn btn-primary mt-5 inline-flex">
          Try again
        </a>
      </Tile>
    </div>
  );
}
