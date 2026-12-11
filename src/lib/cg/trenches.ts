/* eslint-disable @typescript-eslint/no-explicit-any -- raw GeckoTerminal payloads, normalized right here */
import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError, HAS_KEY, HAS_PRO } from "./client";
import { getTrendingTable } from "./hub";
import { getPoolCandlesMany } from "./pool-candles";
import type { TrendingTablePool } from "@/lib/hub-types";
import { screenPool, type ScreenCandle, type ScreenResult } from "@/lib/analysis/screen";
import { isExcludedToken, launchpadOf, valuation, venueName } from "@/lib/market-report";

/**
 * Solana trenches (v5, the /solana heat map): every Solana token that is
 * trending on GeckoTerminal (24h pages 1 and 2, 6h, 1h) plus new pools from
 * the megafilter (Analyst key: under 48 hours old), held to one minimum bar,
 * one tile per mint, screened with screenPool.
 *
 * The 24h and 1h lists are NOT fetched here: they come from getTrendingTable
 * (./hub), the same cached reads and buy/sell split the trending table uses,
 * so a cold /solana makes each of those calls once and a token on both the
 * map and the table shows the same pool and the same figures. Only the 6h
 * list and the megafilter are read here.
 *
 * Honest by construction:
 *  - the bar, the sources and what was left out are returned as figures, so
 *    the page states them;
 *  - a token whose candles didn't load is screened without the chart rules,
 *    and `candles` says so, never "clear" by omission;
 *  - a list that failed is named in `failures` and the rest still renders.
 * Never throws: a transient failure becomes status "unavailable".
 */

const NET = "/networks/solana";
const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);
const WSOL = "So11111111111111111111111111111111111111112";

/** The minimum bar a token must clear to get a tile. */
export const TRENCH_BAR = { minLiquidityUsd: 10_000, minVolume24hUsd: 50_000 } as const;

/** Ids of coins that only mirror an asset from elsewhere: they belong on the Markets map, not in the trenches. */
const MIRROR_ID = /bridged|wrapped|securities|tokenized|xstock|backed|wormhole|allbridge|portal/i;

export type TrenchSource = "trending-24h" | "trending-6h" | "trending-1h" | "new";

export type TrenchTile = {
  mint: string;
  pool: string;
  symbol: string;
  /** Symbol made unique on the map: two different tokens can share a ticker */
  label: string;
  name: string;
  image: string | null;
  dex: string;
  venue: string;
  launchpad: "Pump.fun" | "LetsBonk" | null;
  priceUsd: number | null;
  /** GeckoTerminal's price change over the last 5 minutes, 1h, 6h and 24h (the pool's whole life when younger) */
  change5m: number | null;
  change1h: number | null;
  change6h: number | null;
  change24h: number | null;
  volume24h: number;
  liquidity: number;
  cap: number | null;
  capKind: "MC" | "FDV";
  ageHours: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
  trades24h: number | null;
  reports: number | null;
  coingeckoId: string | null;
  sources: TrenchSource[];
  /** Best GeckoTerminal trending position (24h list first), or null for a new pool that isn't trending */
  trendingRank: number | null;
  candles: ScreenCandle[];
  /** "ok": the chart rules ran on real candles; otherwise they were not checked */
  candlesStatus: "ok" | "unavailable" | "not-requested";
  screen: ScreenResult;
};

export type Trenches = {
  status: "ok" | "unavailable";
  asOf: number;
  tiles: TrenchTile[];
  /** Unique tokens seen across the lists before the bar */
  scanned: number;
  /** Tokens under the minimum bar */
  belowBar: number;
  /** Stablecoins, SOL and mirrored assets left out */
  excluded: number;
  /** Where new pools came from */
  newSource: "megafilter" | "none";
  /** Lists that didn't load, in words */
  failures: string[];
  solPriceUsd: number | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type RawPool = { id: string; attributes?: Record<string, any>; relationships?: Record<string, any> };
type RawList = { data?: RawPool[]; included?: { id: string; type?: string; attributes?: Record<string, any> }[] };

type Row = Omit<TrenchTile, "label" | "candles" | "candlesStatus" | "screen"> & {
  quoteIsSol: boolean;
  quotePrice: number | null;
  /** Unique wallets that traded in 24h (GeckoTerminal unique_traders); null when not sent, never buyers + sellers */
  traders24h: number | null;
  /** 24h buy and sell USD when already read (the trending table's split); undefined when still to read */
  buyVol?: number | null;
  sellVol?: number | null;
  /** The row is the trending table's own pool for this mint */
  fromTable: boolean;
};

function rowsOf(raw: RawList, source: TrenchSource, now: number): Row[] {
  const included = new Map((raw.included ?? []).map((i) => [i.id, i.attributes ?? {}]));
  return (raw.data ?? []).map((p, i) => {
    const a = p.attributes ?? {};
    const baseId: string = p.relationships?.base_token?.data?.id ?? "";
    const quoteId: string = p.relationships?.quote_token?.data?.id ?? "";
    const t = included.get(baseId) ?? {};
    const mint = String(t.address ?? baseId.replace(/^solana_/, ""));
    const dex: string = p.relationships?.dex?.data?.id ?? "unknown";
    const created = a.pool_created_at ? new Date(a.pool_created_at).getTime() : NaN;
    const tx = a.transactions?.h24 ?? {};
    const buys = num(tx.buys);
    const sells = num(tx.sells);
    const { cap, kind } = valuation({ marketCapUsd: num(a.market_cap_usd), fdvUsd: num(a.fdv_usd) });
    const image = t.image_url && t.image_url !== "missing.png" ? String(t.image_url) : null;
    const name: string = a.name ?? "";
    return {
      mint,
      pool: String(a.address ?? p.id.replace(/^solana_/, "")),
      symbol: String(t.symbol ?? name.split(" / ")[0] ?? "").trim(),
      name: String(t.name ?? name.split(" / ")[0] ?? "").trim(),
      image,
      dex,
      venue: venueName(dex),
      launchpad: launchpadOf(mint),
      priceUsd: num(a.base_token_price_usd),
      change5m: num(a.price_change_percentage?.m5),
      change1h: num(a.price_change_percentage?.h1),
      change6h: num(a.price_change_percentage?.h6),
      change24h: num(a.price_change_percentage?.h24),
      volume24h: num(a.volume_usd?.h24) ?? 0,
      liquidity: num(a.reserve_in_usd) ?? 0,
      cap,
      capKind: kind,
      ageHours: Number.isFinite(created) ? Math.max(0, (now - created) / 3_600_000) : null,
      buyers24h: num(tx.buyers),
      sellers24h: num(tx.sellers),
      trades24h: buys != null || sells != null ? (buys ?? 0) + (sells ?? 0) : null,
      traders24h: num(tx.unique_traders),
      reports: num(a.community_sus_report),
      coingeckoId: t.coingecko_coin_id ? String(t.coingecko_coin_id) : null,
      sources: [source],
      trendingRank: source === "new" ? null : i + 1,
      quoteIsSol: quoteId === `solana_${WSOL}`,
      quotePrice: num(a.quote_token_price_usd),
      fromTable: false,
    };
  });
}

/** A trending-table pool as a trenches row: same pool, same read, same figures as the table. */
function rowFromTable(p: TrendingTablePool): Row {
  const d = p.w["24h"];
  const sources: TrenchSource[] = [];
  if (p.rank["24h"] != null) sources.push("trending-24h");
  if (p.rank["1h"] != null) sources.push("trending-1h");
  const trades = d.buys + d.sells;
  return {
    mint: p.mint,
    pool: p.pool,
    symbol: p.symbol,
    name: p.name,
    image: p.image,
    dex: p.dex,
    venue: p.venue,
    launchpad: p.launchpad,
    priceUsd: p.priceUsd,
    // The table reads 1h and 24h only; 5m and 6h come from the pools/multi read below (same pool).
    change5m: null,
    change1h: p.w["1h"].change,
    change6h: null,
    change24h: d.change,
    volume24h: d.volume ?? 0,
    liquidity: p.liquidity ?? 0,
    cap: p.cap,
    capKind: p.capKind,
    ageHours: p.ageHours,
    buyers24h: d.buyers,
    sellers24h: d.sellers,
    trades24h: trades > 0 ? trades : null,
    traders24h: p.traders24h,
    reports: p.suspiciousReports,
    coingeckoId: p.coingeckoId,
    sources,
    trendingRank: p.rank["24h"] ?? p.rank["1h"],
    quoteIsSol: false,
    quotePrice: null,
    buyVol: p.buyVolume24h,
    sellVol: p.sellVolume24h,
    fromTable: true,
  };
}

type ListSpec = { key: string; label: string; source: TrenchSource; path: string; query: Record<string, string | number | boolean> };

function lists(): ListSpec[] {
  const out: ListSpec[] = [];
  // The 24h and 1h lists come from getTrendingTable. Keyless, the public API allows only a few calls a minute, so no 6h list.
  if (HAS_KEY) {
    out.push({
      key: "t6",
      label: "Trending 6h",
      source: "trending-6h",
      path: `${NET}/trending_pools`,
      query: { include: "base_token,quote_token", include_gt_community_data: true, duration: "6h", page: 1 },
    });
  }
  if (HAS_PRO) {
    out.push({
      key: "new",
      label: "New pools",
      source: "new",
      path: `/pools/megafilter`,
      query: {
        networks: "solana",
        pool_created_hour_max: 48,
        reserve_in_usd_min: TRENCH_BAR.minLiquidityUsd,
        volume_24h_min: TRENCH_BAR.minVolume24hUsd,
        sort: "h24_volume_usd_desc",
        include: "base_token,quote_token",
      },
    });
  }
  return out;
}

const SOURCE_ORDER: TrenchSource[] = ["trending-24h", "trending-6h", "trending-1h", "new"];

async function trenchRowsCached(): Promise<{ rows: Row[]; failures: string[]; newSource: Trenches["newSource"]; asOf: number } | null> {
  "use cache";
  const specs = lists();
  const now = Date.now();
  if (!specs.length) {
    cacheLife({ stale: 120, revalidate: 180, expire: 1800 });
    return { rows: [], failures: [], newSource: "none", asOf: now };
  }
  const settled = await Promise.allSettled(specs.map((s) => cg.onchain<RawList>(s.path, s.query)));
  const rows: Row[] = [];
  const failures: string[] = [];
  let transient = false;
  let newSource: Trenches["newSource"] = "none";
  settled.forEach((r, i) => {
    const s = specs[i];
    if (r.status === "fulfilled") {
      rows.push(...rowsOf(r.value, s.source, now));
      if (s.source === "new") newSource = "megafilter";
    } else {
      failures.push(s.label);
      if (!isPermanent(r.reason)) transient = true;
    }
  });
  if (!rows.length && failures.length) {
    // Nothing loaded: a transient failure is thrown so it is never cached.
    if (transient) throw new Error("trenches lists failed");
    cacheLife({ stale: 30, revalidate: 30, expire: 300 });
    return { rows: [], failures, newSource, asOf: now };
  }
  // A partial read retries soon; a full one keeps for a few minutes.
  cacheLife(failures.length ? { stale: 30, revalidate: 30, expire: 300 } : { stale: 120, revalidate: 180, expire: 1800 });
  return { rows, failures, newSource, asOf: now };
}

/** Merge the lists: one row per mint, the deepest pool kept, sources and the best trending rank merged. */
function mergeRows(rows: Row[]): Row[] {
  const byMint = new Map<string, Row>();
  for (const r of rows) {
    if (!r.mint) continue;
    const prev = byMint.get(r.mint);
    if (!prev) {
      byMint.set(r.mint, { ...r, sources: [...r.sources] });
      continue;
    }
    const sources = [...new Set([...prev.sources, ...r.sources])].sort((a, b) => SOURCE_ORDER.indexOf(a) - SOURCE_ORDER.indexOf(b));
    const rank =
      prev.trendingRank != null && prev.sources.includes("trending-24h")
        ? prev.trendingRank
        : r.trendingRank != null && r.sources.includes("trending-24h")
          ? r.trendingRank
          : (prev.trendingRank ?? r.trendingRank);
    // The trending table's pool wins, so the map and the table show one pool per token; otherwise the deepest pool.
    const keep = prev.fromTable ? prev : r.fromTable ? r : r.liquidity > prev.liquidity ? r : prev;
    byMint.set(r.mint, { ...keep, sources, trendingRank: rank });
  }
  return [...byMint.values()];
}

function uniqueLabels<T extends { symbol: string; mint: string }>(tiles: T[]): (T & { label: string })[] {
  const count = new Map<string, number>();
  for (const t of tiles) count.set(t.symbol.toUpperCase(), (count.get(t.symbol.toUpperCase()) ?? 0) + 1);
  return tiles.map((t) => {
    const sym = t.symbol || t.mint.slice(0, 4);
    return { ...t, label: (count.get(t.symbol.toUpperCase()) ?? 0) > 1 ? `${sym} ${t.mint.slice(0, 4)}` : sym };
  });
}

type PoolFacts = { buy: number | null; sell: number | null; m5: number | null; h6: number | null };

/**
 * Buy and sell USD over 24h (for the bot-volume rule) and the 5m and 6h price
 * changes (for the map's window switch) of up to 30 pools in one pools/multi
 * call (keyless too).
 */
async function poolFactsCached(pools: string): Promise<Record<string, PoolFacts>> {
  "use cache";
  try {
    const raw = await cg.onchain<RawList>(`${NET}/pools/multi/${pools}`, { include_volume_breakdown: true });
    cacheLife({ stale: 60, revalidate: 120, expire: 1800 });
    const out: Record<string, PoolFacts> = {};
    for (const p of raw.data ?? []) {
      const a = p.attributes ?? {};
      const addr = String(a.address ?? p.id.replace(/^solana_/, ""));
      out[addr] = {
        buy: num(a.buy_volume_usd?.h24),
        sell: num(a.sell_volume_usd?.h24),
        m5: num(a.price_change_percentage?.m5),
        h6: num(a.price_change_percentage?.h6),
      };
    }
    return out;
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife({ stale: 60, revalidate: 120, expire: 600 });
      return {};
    }
    throw e;
  }
}

async function poolFacts(pools: string[]): Promise<Record<string, PoolFacts>> {
  const chunks: string[][] = [];
  // Sorted so the same set of pools makes the same cache keys whatever the volume order.
  const sorted = [...pools].sort();
  for (let i = 0; i < sorted.length; i += 30) chunks.push(sorted.slice(i, i + 30));
  const parts = await Promise.all(
    chunks.map(async (c) => {
      try {
        return await poolFactsCached(c.join(","));
      } catch {
        return {};
      }
    }),
  );
  return Object.assign({}, ...parts);
}

/** How many tiles get real candles (and so the chart rules): keyless, the public rate limit allows only a few. */
const CANDLE_BUDGET = HAS_KEY ? 40 : 8;

async function ownLists(): Promise<{ rows: Row[]; failures: string[]; newSource: Trenches["newSource"]; asOf: number }> {
  try {
    return (await trenchRowsCached()) ?? { rows: [], failures: lists().map((s) => s.label), newSource: "none", asOf: 0 };
  } catch {
    return { rows: [], failures: lists().map((s) => s.label), newSource: "none", asOf: 0 };
  }
}

async function readTrenches(): Promise<Trenches> {
  const [table, own] = await Promise.all([getTrendingTable(), ownLists()]);
  const failures: string[] = [];
  if (table.lists["24h"] !== "ok") failures.push("Trending 24h");
  if (table.lists["1h"] !== "ok") failures.push("Trending 1h");
  failures.push(...own.failures);
  const tableRows = table.status === "ok" ? table.pools.map(rowFromTable) : [];
  const rowsIn = [...tableRows, ...own.rows];
  if (!rowsIn.length) return { ...EMPTY, status: "unavailable", failures: failures.length ? failures : ["Every trending list"] };
  const merged = mergeRows(rowsIn);
  const solFromQuotes = table.solPriceUsd ?? own.rows.find((r) => r.quoteIsSol && r.quotePrice != null && r.quotePrice > 1)?.quotePrice ?? null;
  let excluded = 0;
  let belowBar = 0;
  const kept: Row[] = [];
  for (const r of merged) {
    if (
      isExcludedToken({ address: r.mint, symbol: r.symbol }, r.priceUsd, r.change24h) ||
      (r.coingeckoId && MIRROR_ID.test(r.coingeckoId)) 
    ) {
      excluded++;
      continue;
    }
    if (r.liquidity < TRENCH_BAR.minLiquidityUsd || r.volume24h < TRENCH_BAR.minVolume24hUsd) {
      belowBar++;
      continue;
    }
    kept.push(r);
  }
  kept.sort((a, b) => b.volume24h - a.volume24h);
  // The table's rows already carry its buy/sell split but not the 5m and 6h changes; rows from the 6h list and the
  // megafilter carry both changes but no split. One pools/multi read per 30 pools fills whichever is missing.
  const flows = await poolFacts(
    kept
      .slice(0, HAS_KEY ? 150 : 30)
      .filter((r) => r.buyVol === undefined || r.change5m == null || r.change6h == null)
      .map((r) => r.pool),
  );
  const wanted = kept.slice(0, CANDLE_BUDGET).map((r) => ({ pool: r.pool, token: r.mint }));
  let got = new Map<string, { status: "ok" | "unavailable"; candles: ScreenCandle[] }>();
  try {
    got = await getPoolCandlesMany(wanted, { concurrency: 8, keylessMax: CANDLE_BUDGET });
  } catch {
    // Screening still runs without the chart rules; each tile says its candles were not checked.
  }
  const withCandles = kept.map((r, i) => {
    if (i >= CANDLE_BUDGET) return { r, c: { status: "not-requested" as const, candles: [] as ScreenCandle[] } };
    const c = got.get(r.pool);
    return { r, c: c && c.status === "ok" && c.candles.length ? { status: "ok" as const, candles: c.candles } : { status: "unavailable" as const, candles: [] as ScreenCandle[] } };
  });
  const tiles = uniqueLabels(
    withCandles.map(({ r, c }) => {
      const { quoteIsSol: _q, quotePrice: _p, traders24h, buyVol, sellVol, fromTable: _f, ...rest } = r;
      void _q;
      void _p;
      void _f;
      const screen = screenPool({
        candles: c.status === "ok" ? c.candles : null,
        change24h: r.change24h,
        volume24hUsd: r.volume24h,
        capUsd: r.cap,
        liquidityUsd: r.liquidity,
        trades24h: r.trades24h,
        traders24h,
        ageHours: r.ageHours,
        feeTierPct: null,
        solPriceUsd: solFromQuotes,
        suspiciousReports: r.reports,
        gtScore: null,
        buyers24h: r.buyers24h,
        sellers24h: r.sellers24h,
        dex: r.dex,
        buyVolume24hUsd: buyVol !== undefined ? buyVol : (flows[r.pool]?.buy ?? null),
        sellVolume24hUsd: sellVol !== undefined ? sellVol : (flows[r.pool]?.sell ?? null),
      });
      const f = flows[r.pool];
      return { ...rest, change5m: r.change5m ?? f?.m5 ?? null, change6h: r.change6h ?? f?.h6 ?? null, candles: c.candles, candlesStatus: c.status, screen };
    }),
  );
  return {
    status: "ok",
    asOf: Math.max(table.asOf, own.asOf),
    tiles,
    scanned: merged.length,
    belowBar,
    excluded,
    newSource: own.newSource,
    failures,
    solPriceUsd: solFromQuotes,
  };
}

const EMPTY: Trenches = { status: "unavailable", asOf: 0, tiles: [], scanned: 0, belowBar: 0, excluded: 0, newSource: "none", failures: [], solPriceUsd: null };

/** The trenches tile set. Never throws. */
export async function getTrenches(): Promise<Trenches> {
  try {
    return await readTrenches();
  } catch {
    return { ...EMPTY, failures: ["Every trending list"] };
  }
}
