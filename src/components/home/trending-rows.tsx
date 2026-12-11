import "server-only";
import { screenPool } from "@/lib/analysis/screen";
import type { PoolCandles } from "@/lib/cg/pool-candles";
import type { TableWindowStats, TokenSafety, TrendingTablePool } from "@/lib/hub-types";
import type { TrendDepth, TrendRow, TrendWin } from "./trending-table";

/**
 * Server-side row building for the trending table, shared by TrendingSection
 * (the first render) and loadTrendDepth (rows fetched when a tab or window
 * brings them into view). `depth` is the part that needs per-pool calls: the
 * hourly candles and the screening that reads them and the token info.
 */

/** The bar for the Gainers and Most bought lists (research: the trenches minimum). */
export const TREND_BAR = { liquidity: 10_000, volume24h: 50_000 } as const;

export const passesBar = (p: TrendingTablePool) => (p.liquidity ?? 0) >= TREND_BAR.liquidity && (p.w["24h"].volume ?? 0) >= TREND_BAR.volume24h;

/** Candles and screening for one pool. `c` undefined means not requested yet ("not-loaded"). */
export function trendDepth(p: TrendingTablePool, c: PoolCandles | undefined, s: TokenSafety | undefined, solPriceUsd: number | null): TrendDepth {
  const known = s?.status === "ok" ? s : null;
  const res = screenPool({
    candles: c?.status === "ok" ? c.candles : null,
    change24h: p.w["24h"].change,
    volume24hUsd: p.w["24h"].volume,
    capUsd: p.cap,
    liquidityUsd: p.liquidity,
    trades24h: p.w["24h"].buys + p.w["24h"].sells,
    traders24h: p.traders24h,
    ageHours: p.ageHours,
    feeTierPct: null,
    solPriceUsd,
    suspiciousReports: p.suspiciousReports,
    gtScore: known?.gtScore ?? null,
    mintAuthority: known?.mintAuthority ?? null,
    freezeAuthority: known?.freezeAuthority ?? null,
    buyers24h: p.w["24h"].buyers,
    sellers24h: p.w["24h"].sellers,
    buyVolume24hUsd: p.buyVolume24h,
    sellVolume24hUsd: p.sellVolume24h,
    holders: known?.holders ?? null,
    dex: p.dex,
  });
  return {
    // Hours without trades are left out of the drawing (a run of flat 1px bodies reads as a dotted line); the title says how many hours traded.
    candles: c?.status === "ok" ? c.candles.filter((k) => k.v == null || k.v > 0).map(({ t, o, h, l, c: close }) => ({ t, o, h, l, c: close })) : [],
    candleStatus: c ? c.status : "not-loaded",
    screen: { level: res.level, signals: res.signals.map(({ label, detail, strength }) => ({ label, detail, strength })), unchecked: res.unchecked ?? [] },
    // The logo from token info, for rows whose trending-list entry had none.
    infoImage: p.image ? null : (known?.image ?? null),
  };
}

const NO_STATS: TableWindowStats = { change: null, volume: null, buys: 0, sells: 0, buyers: null, sellers: null, traders: null };
const WINS: TrendWin[] = ["5m", "1h", "6h", "24h"];

export function trendRow(p: TrendingTablePool, depth: TrendDepth): TrendRow {
  const stats = (w: TrendWin) => {
    // A list read cached before the 5m and 6h figures existed has no entry for them: those cells say "No data".
    const s = p.w[w] ?? NO_STATS;
    return { change: s.change, volume: s.volume, buyers: s.buyers, buys: s.buys, traders: s.traders ?? null };
  };
  // Names and logos exactly as deployed (the user's call); figures are the pool's own.
  return {
    pool: p.pool,
    mint: p.mint,
    name: p.name,
    symbol: p.symbol,
    image: p.image,
    venue: p.venue,
    launchpad: p.launchpad,
    priceUsd: p.priceUsd,
    cap: p.cap,
    capKind: p.capKind,
    liquidity: p.liquidity,
    ageHours: p.ageHours,
    w: Object.fromEntries(WINS.map((w) => [w, stats(w)])) as TrendRow["w"],
    rank: { "5m": p.rank["5m"] ?? null, "1h": p.rank["1h"], "6h": p.rank["6h"] ?? null, "24h": p.rank["24h"] },
    bar: passesBar(p),
    ...depth,
  };
}
