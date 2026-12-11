import "server-only";
import { cache } from "react";
import { getKolsView, type KolsView } from "@/components/kols/data";
import type { Candle } from "@/components/ui/mini-candles";
import { getTrendingTable } from "@/lib/cg/hub";
import { getOhlcv } from "@/lib/cg/onchain";
import { getSolanaCatalysts, type SolanaCatalysts } from "@/lib/cg/solana-catalysts";
import { getTrenches, type Trenches } from "@/lib/cg/trenches";
import type { TrendingTableData, TrendingTablePool } from "@/lib/hub-types";
import { getHlPerps, type HlPerps } from "@/lib/hyperliquid";
import { getCategoryMoves, getMovers } from "@/lib/cg/movers";
import type { CategoryMove, MoversData } from "@/lib/movers-types";
import { KOL_SOURCE } from "@/lib/kols";

/**
 * /solana loaders (v5). Each wraps a cached CoinGecko loader in React's
 * cache() so the modules that share it make one call per render, and turns
 * anything unexpected into an honest empty value instead of throwing.
 */

/** Deep SOL/USDC pool (Raydium) whose hourly OHLCV draws SOL's real candles. */
export const SOL_USDC_POOL = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2";
export const WSOL = "So11111111111111111111111111111111111111112";

export const loadTrenches = cache(async (): Promise<Trenches> => {
  try {
    return await getTrenches();
  } catch {
    return { status: "unavailable", asOf: 0, tiles: [], scanned: 0, belowBar: 0, excluded: 0, newSource: "none", failures: ["Every trending list"], solPriceUsd: null };
  }
});

export const loadSolCatalysts = cache(async (): Promise<SolanaCatalysts> => {
  try {
    return await getSolanaCatalysts();
  } catch {
    return { status: "unavailable", asOf: 0, items: [], failed: [], now: {}, maxAgeHours: 72 };
  }
});

/**
 * The /kols view, read once: the strip on /solana uses its buying rows and its
 * hide rule (thin liquidity or likely rug signals), so the two pages never
 * promote a token the other hides.
 */
export const loadKolsView = cache(async (): Promise<KolsView | null> => {
  try {
    return await getKolsView();
  } catch {
    return null;
  }
});

/**
 * GeckoTerminal's Solana trending lists exactly as the trending table reads
 * them (same cached calls), for the cards, the sentence and the catalysts, so
 * every count on /solana comes from the table's own snapshot.
 */
export const loadTable = cache(async (): Promise<TrendingTableData> => {
  try {
    return await getTrendingTable();
  } catch {
    return { status: "unavailable", asOf: 0, pools: [], lists: { "24h": "unavailable", "1h": "unavailable" }, volumeBreakdown: "unavailable", solPriceUsd: null, message: null };
  }
});

/** The 24h trending list in its own order (the table's ranks). */
export function trending24h(t: TrendingTableData): TrendingTablePool[] {
  return t.pools.filter((p) => p.rank["24h"] != null).sort((a, b) => (a.rank["24h"] ?? 0) - (b.rank["24h"] ?? 0));
}

export { KOL_SOURCE };

/**
 * The Markets movers (top 250 by market cap, each with a reason built by
 * lib/analysis/movers.ts), read through the same cached calls as /markets, so
 * the Solana coins among them carry the same reason on both pages. Null when
 * the snapshot didn't load.
 */
export const loadMovers = cache(async (): Promise<MoversData | null> => {
  try {
    const m = await getMovers();
    return m.status === "ok" ? m : null;
  } catch {
    return null;
  }
});

/** CoinGecko's category moves, shared with the movers' sector reasons. Null when they didn't load. */
export const loadCategoryMoves = cache(async (): Promise<CategoryMove[] | null> => {
  try {
    return await getCategoryMoves();
  } catch {
    return null;
  }
});

/** Every Hyperliquid perp (funding, open interest), read once per render. Never throws. */
export const loadPerps = cache(async (): Promise<HlPerps> => {
  try {
    return await getHlPerps();
  } catch {
    return { status: "unavailable", asOf: 0, perps: [] };
  }
});

/** SOL's last 24 hourly candles (plus the live hour) from the SOL/USDC pool, oldest first. Empty when they didn't load. */
export const loadSolHourly = cache(async (): Promise<Candle[]> => {
  try {
    const raw = await getOhlcv({ kind: "pool", address: SOL_USDC_POOL, token: WSOL }, { timeframe: "hour", aggregate: 1, limit: 25 });
    return raw.map((c) => ({ t: c.time, o: c.open, h: c.high, l: c.low, c: c.close })).filter((c) => [c.o, c.h, c.l, c.c].every((v) => Number.isFinite(v) && v > 0));
  } catch {
    return [];
  }
});

/** SOL now and over its last 24 hourly candles: price, change from the first open, the candles themselves. */
export function solDay(candles: Candle[]): { price: number; change: number | null; candles: Candle[]; asOf: number } | null {
  const last = candles.at(-1);
  if (!last) return null;
  const day = candles.slice(-24);
  const first = day[0];
  const change = first && first !== last && first.o > 0 ? (last.c / first.o - 1) * 100 : null;
  return { price: last.c, change, candles: day, asOf: last.t * 1000 };
}
