import { Suspense, type ReactNode } from "react";
import { launchpadOf } from "@/lib/market-report";
import { loadTrending, type JoinedRow } from "./data";
import { MarketsPane, type MarketRow, type WinStats } from "./markets-pane";
import { Bone, TokenBone } from "./parts";

/**
 * Markets pane, server side: the 24h trending bundle (up to 20 rows) turned
 * into plain rows for the client island. The bundle's extras carry both 1h
 * and 24h change, trades, buyers and volume, so the lens re-scopes these same
 * rows without going back to the server. The Searched tab arrives as a
 * server-rendered node (the attention board) and streams on its own.
 */

function stats(r: JoinedRow, w: "1h" | "24h"): WinStats {
  const ex = r.extras;
  if (w === "24h") {
    return {
      change: r.row.change24h,
      volume: r.row.volume24h,
      buys: ex ? ex.buys24h : null,
      sells: ex ? ex.sells24h : null,
      buyers: ex?.buyers24h ?? null,
      sellers: ex?.sellers24h ?? null,
    };
  }
  return {
    change: ex?.change.h1 ?? null,
    volume: ex?.volume1h ?? null,
    buys: ex ? ex.buys1h : null,
    sells: ex ? ex.sells1h : null,
    buyers: ex?.buyers1h ?? null,
    sellers: ex?.sellers1h ?? null,
  };
}

export function toMarketRow(r: JoinedRow): MarketRow {
  return {
    mint: r.row.mint,
    name: r.row.name,
    symbol: r.row.symbol,
    image: r.row.image,
    venue: r.row.venue,
    ageHours: r.row.ageHours,
    gtRank: r.row.gtRank,
    launchpad: launchpadOf(r.row.mint),
    cap: r.row.cap,
    capKind: r.row.capKind,
    liquidity: r.row.liquidity,
    path: r.path,
    w: { "1h": stats(r, "1h"), "24h": stats(r, "24h") },
  };
}

export async function Markets({ searched }: { searched: ReactNode }) {
  const day = await loadTrending("24h");
  const rows = day.all.map(toMarketRow);
  return (
    <MarketsPane
      rows={rows}
      message={rows.length ? null : day.message}
      searched={<Suspense fallback={<SearchedBone />}>{searched}</Suspense>}
    />
  );
}

function SearchedBone() {
  return (
    <div className="space-y-px" aria-busy="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex h-[var(--row-h)] items-center gap-4 px-4">
          <Bone className="h-3.5 w-7" />
          <TokenBone />
        </div>
      ))}
    </div>
  );
}

export function MarketsSkeleton() {
  return (
    <section className="markets tile-frame max-lg:order-1" aria-busy="true">
      <div className="pane-head gap-5">
        {["w-20", "w-[72px]", "w-28", "w-24"].map((w) => (
          <Bone key={w} className={`h-5 ${w}`} />
        ))}
        <Bone className="ml-auto h-9 w-[104px] max-lg:hidden" />
      </div>
      <div className="h-9 shadow-[inset_0_-1px_0_var(--color-line)] max-lg:hidden" />
      <div className="min-h-0 flex-1 overflow-hidden">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="flex h-[var(--row-h)] items-center gap-4 px-4 max-lg:h-[72px]">
            <Bone className="h-3.5 w-5 max-lg:hidden" />
            <TokenBone />
            <Bone className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </section>
  );
}
