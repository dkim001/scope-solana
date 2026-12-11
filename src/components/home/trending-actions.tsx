"use server";

import { getTokenSafetyMany, getTrendingTableFull } from "@/lib/cg/hub";
import { getPoolCandlesMany } from "@/lib/cg/pool-candles";
import type { TrendingTablePool } from "@/lib/hub-types";
import { trendDepth } from "./trending-rows";
import type { TrendDepth } from "./trending-table";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** At most one table page of rows per call. */
const MAX = 24;

/**
 * Candles and screening for trending rows that the first render left out (the
 * 5m, 1h and 6h lists, Gainers, Most bought, or rows past the hidden ones), read
 * when a tab or window brings them into view, or in the background after the
 * first render for the other windows' first rows. Only mints on the current trending lists
 * are read, so the call can't be pointed at arbitrary pools; per-pool reads are
 * cached exactly as on the page (candles 20 minutes, token info 6 hours).
 * Never throws: a mint it couldn't read is simply missing from the answer.
 */
export async function loadTrendDepth(mints: unknown): Promise<Record<string, TrendDepth>> {
  if (!Array.isArray(mints)) return {};
  const want = [...new Set(mints.filter((m): m is string => typeof m === "string" && MINT.test(m)))].slice(0, MAX);
  if (!want.length) return {};
  try {
    const data = await getTrendingTableFull();
    const byMint = new Map(data.pools.map((p) => [p.mint, p]));
    const pools = want.map((m) => byMint.get(m)).filter((p): p is TrendingTablePool => p != null);
    if (!pools.length) return {};
    const [candles, safety] = await Promise.all([
      getPoolCandlesMany(
        pools.map((p) => ({ pool: p.pool, token: p.mint })),
        { keylessMax: 5 },
      ),
      getTokenSafetyMany(pools.map((p) => p.mint)),
    ]);
    return Object.fromEntries(pools.map((p) => [p.mint, trendDepth(p, candles.get(p.pool), safety.get(p.mint), data.solPriceUsd)]));
  } catch {
    return {};
  }
}
