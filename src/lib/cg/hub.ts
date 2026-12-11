/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payloads; each is normalized into a typed object right here */
import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError, HAS_KEY, HAS_PRO } from "./client";
import { getTrendingResult, getTrendingSnapshot, getTrendingWithExtras } from "./market";
import { getOhlcv } from "./onchain";
import type {
  AttentionSignals,
  GlobalMarket,
  Insight,
  Insights,
  LaunchpadScoreboard,
  NewLaunches,
  News,
  NewsItem,
  PathPoint,
  SearchTrend,
  SearchTrends,
  TableListState,
  TableWindow,
  TokenAttention,
  TokenSafety,
  TrendingBundle,
  TrendingExtras,
  TrendingTableData,
  TrendingTablePool,
} from "../hub-types";
import {
  buildAttentionSignals,
  buildLaunchpadScoreboard,
  buildNewLaunches,
  fearGreedLabel,
  NEW_LAUNCH_RULES,
  parseUsd,
  sentimentFrom,
  withSentiment,
  withTrendingFigures,
  type HubPool,
  type Sentiment,
} from "../hub-report";
import { isExcludedToken, launchpadOf, valuation, venueName, type TrendWindow } from "../market-report";

/**
 * Information-hub fetchers (home page and the token page's attention panel).
 *
 * Each source has a cached inner function and an exported wrapper:
 *  - the inner function ("use cache") returns a status for expected failures
 *    (400/401/403/404/422: a key or plan problem) and throws on transient ones
 *    (429, 5xx, network) so nothing wrong is cached;
 *  - the exported wrapper never throws: a transient failure becomes
 *    status "unavailable" (asOf 0) and the next render tries again.
 *
 * Errors lose their class when they leave a cached function, so the wrappers
 * catch everything instead of checking `instanceof CgError`.
 */

const NET = "/networks/solana";
const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);

/** Retry soon after a partial result, like getMultiTokens does. */
const SHORT = { stale: 30, revalidate: 30, expire: 300 } as const;
/** Search trends move slowly: CoinGecko recomputes them over 24 hours. */
const SEARCH_LIFE = { stale: 300, revalidate: 600, expire: 3600 } as const;
/** Global market cap and new launches don't need minute-level freshness. */
const FIVE_MIN = { stale: 300, revalidate: 300, expire: 3600 } as const;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** ISO time to unix seconds. Tolerates the microsecond fractions /insights returns. */
function unixSeconds(iso: unknown): number {
  if (typeof iso !== "string") return 0;
  const t = new Date(iso.replace(/(\.\d{3})\d+/, "$1")).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

/* ---------- GeckoTerminal pool listings ---------- */

const WINDOWS = ["m5", "m15", "m30", "h1", "h6", "h24"] as const;

type RawPool = { id: string; attributes?: Record<string, any>; relationships?: Record<string, any> };
type RawList = { data?: RawPool[]; included?: { id: string; type?: string; attributes?: Record<string, any> }[] };

/** Pools with their base token. */
function toHubPools(raw: RawList): HubPool[] {
  const included = new Map((raw.included ?? []).map((i) => [i.id, i.attributes ?? {}]));
  return (raw.data ?? []).map((p) => {
    const a = p.attributes ?? {};
    const baseId: string = p.relationships?.base_token?.data?.id ?? "";
    const t = included.get(baseId);
    const image = t?.image_url && t.image_url !== "missing.png" ? String(t.image_url) : null;
    const name: string = a.name ?? "";
    return {
      address: a.address ?? p.id.replace(/^solana_/, ""),
      name,
      dex: p.relationships?.dex?.data?.id ?? "unknown",
      createdAt: a.pool_created_at ?? null,
      priceUsd: num(a.base_token_price_usd),
      fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      reserveUsd: num(a.reserve_in_usd),
      change: Object.fromEntries(WINDOWS.map((w) => [w, num(a.price_change_percentage?.[w])])) as HubPool["change"],
      volume: Object.fromEntries(WINDOWS.map((w) => [w, num(a.volume_usd?.[w])])) as HubPool["volume"],
      txns: Object.fromEntries(
        WINDOWS.map((w) => {
          const x = a.transactions?.[w] ?? {};
          return [w, { buys: num(x.buys) ?? 0, sells: num(x.sells) ?? 0, buyers: num(x.buyers), sellers: num(x.sellers) }];
        }),
      ) as HubPool["txns"],
      token: {
        address: t?.address ?? baseId.replace(/^solana_/, ""),
        name: t?.name ?? name.split(" / ")[0] ?? "",
        symbol: t?.symbol ?? "",
        image,
        coingeckoId: t?.coingecko_coin_id ?? null,
      },
      sentiment: communitySentiment(a),
    };
  });
}

function communitySentiment(a: Record<string, any>): Sentiment | null {
  return sentimentFrom(num(a.sentiment_vote_positive_percentage), num(a.sentiment_vote_negative_percentage), num(a.community_sus_report));
}

/* ---------- Search trends ---------- */

type SolanaMints = {
  /** id -> mint for coins NATIVE to Solana */
  native: Record<string, string>;
  /** id -> Solana address for coins native to another chain (bridged copies) */
  bridged: Record<string, string>;
};

/**
 * CoinGecko id -> Solana mint for every coin with a Solana platform, from
 * /coins/list?include_platform=true (one ~4 MB call, kept for a day; ~7K
 * entries), split by where the coin is native. CoinGecko lists a coin's home
 * chain first among its platforms (checked live, Dec 2026: BONK, WIF, JUP,
 * TRUMP, PENGU list "solana" first; ApeCoin lists BSC, WLFI and LINK list
 * Ethereum). So a coin is native to Solana when "solana" is its first platform,
 * or when its mint is a Pump.fun or LetsBonk mint. Every other Solana address is
 * a bridged copy. Null when CoinGecko refuses the call.
 */
async function getSolanaMints(): Promise<SolanaMints | null> {
  "use cache";
  try {
    const raw = await cg.core<{ id: string; platforms?: Record<string, string | null> }[]>("/coins/list", { include_platform: true });
    const out: SolanaMints = { native: {}, bridged: {} };
    for (const c of Array.isArray(raw) ? raw : []) {
      const mint = c.platforms?.solana;
      if (!c.id || typeof mint !== "string" || !SOLANA_MINT.test(mint)) continue;
      const first = Object.keys(c.platforms ?? {}).find((k) => k !== "");
      const native = first === "solana" || /(pump|bonk)$/.test(mint);
      (native ? out.native : out.bridged)[c.id] = mint;
    }
    cacheLife("days");
    return out;
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
}

function toSearchTrend(item: Record<string, any>, i: number, mints: SolanaMints | null): SearchTrend {
  const d = item.data ?? {};
  const spark = Array.isArray(d.sparkline) ? d.sparkline.map(num).filter((v: number | null): v is number => v != null) : [];
  return {
    rank: i + 1,
    coingeckoId: String(item.id ?? ""),
    name: item.name ?? "",
    symbol: String(item.symbol ?? "").toUpperCase(),
    image: item.large || item.small || item.thumb || null,
    marketCapRank: num(item.market_cap_rank),
    priceUsd: num(d.price),
    change24h: num(d.price_change_percentage_24h?.usd),
    marketCap: parseUsd(d.market_cap),
    volume24h: parseUsd(d.total_volume),
    // CoinGecko sends the sparkline as an SVG URL; only a numeric series is used.
    sparkline: spark,
    solanaMint: mints?.native[item.id] ?? null,
    bridgedSolanaMint: mints?.bridged[item.id] ?? null,
  };
}

async function searchTrendsCached(): Promise<SearchTrends> {
  "use cache";
  let raw: { coins?: { item?: Record<string, any> }[] };
  try {
    raw = await cg.core("/search/trending");
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", asOf: Date.now(), coins: [] };
    }
    throw e;
  }
  // The mint map is optional: without it the list still renders, linking to CoinGecko instead of
  // /t/{mint}, and mintsKnown tells the UI not to claim that no Solana token made the list.
  let mints: SolanaMints | null = null;
  try {
    mints = await getSolanaMints();
  } catch {
    mints = null;
  }
  cacheLife(mints ? SEARCH_LIFE : SHORT);
  const items = (raw.coins ?? []).map((c) => c.item).filter((it): it is Record<string, any> => !!it?.id);
  // Tokenized stocks and funds are dropped after ranking, so each coin kept shows CoinGecko's own position.
  const coins = items.map((it, i) => toSearchTrend(it, i, mints));
  return { status: "ok", asOf: Date.now(), coins, mintsKnown: mints != null };
}

export async function getSearchTrends(): Promise<SearchTrends> {
  try {
    return await searchTrendsCached();
  } catch {
    return { status: "unavailable", asOf: 0, coins: [], mintsKnown: false };
  }
}

/** Mints CoinGecko lists as native Solana coins; null when its coin list didn't load. Never throws. */
async function getNativeMints(): Promise<Set<string> | null> {
  try {
    const m = await getSolanaMints();
    return m ? new Set(Object.values(m.native)) : null;
  } catch {
    return null;
  }
}

/* ---------- Global market ---------- */

const NO_GLOBAL: Omit<GlobalMarket, "status"> = {
  totalMarketCapUsd: null,
  marketCapChange24h: null,
  totalVolumeUsd: null,
  btcDominance: null,
  solDominance: null,
  fearGreed: null,
};

async function globalCached(): Promise<GlobalMarket> {
  "use cache";
  let raw: { data?: Record<string, any> };
  try {
    raw = await cg.core("/global");
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", ...NO_GLOBAL };
    }
    throw e;
  }
  cacheLife(FIVE_MIN);
  const d = raw.data ?? {};
  const fg = d.fear_and_greed_index;
  const fgValue = num(fg?.value);
  const fgLabel = fearGreedLabel(fg?.sentiment);
  return {
    status: "ok",
    totalMarketCapUsd: num(d.total_market_cap?.usd),
    marketCapChange24h: num(d.market_cap_change_percentage_24h_usd),
    totalVolumeUsd: num(d.total_volume?.usd),
    btcDominance: num(d.market_cap_percentage?.btc),
    // CoinGecko lists only the top ~10 coins here; SOL drops out if it leaves that list.
    solDominance: num(d.market_cap_percentage?.sol),
    // Only CoinGecko's own index and its own label key, never a value or band we compute.
    fearGreed: fgValue != null && fgLabel ? { value: fgValue, label: fgLabel.label, key: fgLabel.key } : null,
  };
}

export async function getGlobalMarket(): Promise<GlobalMarket> {
  try {
    return await globalCached();
  } catch {
    return { status: "unavailable", ...NO_GLOBAL };
  }
}

/* ---------- Trending: one snapshot ---------- */

/**
 * Votes move slowly, but the list they're read from turns over: kept two
 * minutes (the list itself, one), so few pools are missing from the votes. Read
 * for the 24h list only, so this costs about the same as the old five-minute
 * 24h + 1h pair.
 */
const VOTES_LIFE = { stale: 300, revalidate: 120, expire: 3600 } as const;

/**
 * GeckoTerminal community votes for the trending pools, keyed by pool address.
 * The trending list itself (src/lib/cg/onchain.ts) doesn't ask for community
 * data, so this is a separate call. Only the sentiment fields are taken from
 * it, never prices or counts, so it can't contradict the rows. Cached longer
 * than the list, so a pool that just joined the list can be absent: that pool
 * gets votesStatus "missing" (see withSentiment), never "no votes". Null when
 * GeckoTerminal refused the call.
 */
async function trendingVotesCached(window: TrendWindow): Promise<Record<string, Sentiment | null> | null> {
  "use cache";
  let raw: RawList;
  try {
    raw = await cg.onchain<RawList>(`${NET}/trending_pools`, { duration: window, include_gt_community_data: true });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(VOTES_LIFE);
  const out: Record<string, Sentiment | null> = {};
  for (const p of raw.data ?? []) {
    const a = p.attributes ?? {};
    const address: string = a.address ?? p.id.replace(/^solana_/, "");
    if (address && !(address in out)) out[address] = communitySentiment(a);
  }
  return out;
}

async function trendingVotes(window: TrendWindow): Promise<Record<string, Sentiment | null> | null> {
  try {
    return await trendingVotesCached(window);
  } catch {
    return null;
  }
}

/** Votes are read for the 24h list only: nothing shows 1h votes, so the 1h bundle spends no call on them. */
const VOTES_WINDOWS: ReadonlySet<TrendWindow> = new Set(["24h"]);

/**
 * The trending list and its per-pool extras from ONE snapshot (see
 * getTrendingWithExtras in ./market), plus community votes merged by pool
 * (24h list only). Each extras entry carries votesStatus, so a pool missing
 * from the slower votes snapshot is never shown as "no votes". Use this
 * instead of getTrendingResult + getTrendingExtras. Never throws.
 */
export async function getTrendingBundle(window: TrendWindow): Promise<TrendingBundle> {
  const requested = VOTES_WINDOWS.has(window);
  const [{ result, extras }, votes] = await Promise.all([getTrendingWithExtras(window), requested ? trendingVotes(window) : Promise.resolve(undefined)]);
  const loaded = result.report != null && result.report.rows.length > 0;
  return {
    result,
    extras: withSentiment(extras, votes),
    extrasStatus: loaded ? "ok" : "unavailable",
    walletCountsKnown: [...extras.values()].some((e) => e.buyers1h != null && e.sellers1h != null),
    sentimentStatus: votes ? "ok" : "unavailable",
    sentimentRequested: requested,
  };
}

/**
 * Keyed by pool address; the same snapshot as getTrendingResult(window). Empty
 * when the list could not be read. Kept for compatibility: getTrendingBundle
 * returns both in one call, with statuses.
 */
export async function getTrendingExtras(window: TrendWindow): Promise<Map<string, TrendingExtras>> {
  return (await getTrendingBundle(window)).extras;
}

/**
 * Real hourly closes for a pool over the last 24 hours (GeckoTerminal OHLCV,
 * base token in USD), as true-time points: the first candle's open, then each
 * candle's close at the end of its hour (the current, partial hour's close is
 * the latest price, at hoursAgo 0). Hours without trades have no candle, so
 * points can be sparse; place them by hoursAgo. One call per pool, cached for
 * minutes, so meant for a few highlight cards, not every table row.
 */
async function poolPricePathCached(pool: string): Promise<{ status: "ok" | "unavailable"; path: PathPoint[]; asOf: number }> {
  "use cache";
  cacheLife("minutes");
  const candles = await getOhlcv({ kind: "pool", address: pool, token: "base" }, { timeframe: "hour", aggregate: 1, limit: 25 });
  const now = Date.now();
  const hoursAgo = (t: number) => Math.max(0, Math.round(((now / 1000 - t) / 3600) * 1000) / 1000);
  const recent = candles.filter((c) => c.time + 3600 >= now / 1000 - 24 * 3600 && c.close > 0);
  if (!recent.length) return { status: "unavailable", path: [], asOf: now };
  const path: PathPoint[] = [{ hoursAgo: hoursAgo(recent[0].time), price: recent[0].open > 0 ? recent[0].open : recent[0].close }];
  for (const c of recent) path.push({ hoursAgo: hoursAgo(c.time + 3600), price: c.close });
  return { status: "ok", path, asOf: now };
}

export async function getPoolPricePath(pool: string): Promise<{ status: "ok" | "unavailable"; path: PathPoint[]; asOf: number }> {
  if (!SOLANA_MINT.test(pool)) return { status: "unavailable", path: [], asOf: 0 };
  try {
    return await poolPricePathCached(pool);
  } catch {
    return { status: "unavailable", path: [], asOf: 0 };
  }
}

/* ---------- New launches ---------- */

/**
 * GeckoTerminal's /new_pools pages hold only the last minute or so of Solana
 * pools (thousands of launches an hour), so they almost never contain a pool
 * that has cleared $25K of liquidity and 100 buyers. Instead:
 *  - Analyst key: the megafilter, asked directly for Solana pools under 48h old
 *    with $25K+ liquidity and 100+ buys, by 24h transactions;
 *  - otherwise: Solana's most-traded pools by 24h transactions (1 page keyless,
 *    2 with a demo key), keeping those under 48 hours old.
 * Both are then held to NEW_LAUNCH_RULES.
 */
type LaunchRead = { pools: HubPool[]; basis: string; sample: "most-traded" | "megafilter"; sampleLabel: string };

async function readLaunchPools(): Promise<LaunchRead | null> {
  const R = NEW_LAUNCH_RULES;
  if (HAS_PRO) {
    try {
      const raw = await cg.onchain<RawList>(`/pools/megafilter`, {
        networks: "solana",
        pool_created_hour_max: R.maxAgeHours,
        reserve_in_usd_min: R.minLiquidityUsd,
        buys_min: R.minBuyers24h,
        buys_duration: "24h",
        sort: "h24_tx_count_desc",
        include: "base_token",
      });
      return {
        pools: toHubPools(raw),
        basis: "Solana pools under 48 hours old with $25K+ liquidity, by 24h transactions",
        sample: "megafilter",
        sampleLabel: "Solana pools under 48 hours old",
      };
    } catch (e) {
      if (!isPermanent(e)) throw e;
      // A plan without the megafilter falls through to the top-pools list.
    }
  }
  const pages = HAS_KEY ? 2 : 1;
  const pools: HubPool[] = [];
  for (let page = 1; page <= pages; page++) {
    try {
      const raw = await cg.onchain<RawList>(`${NET}/pools`, { sort: "h24_tx_count_desc", include: "base_token", page });
      pools.push(...toHubPools(raw));
    } catch (e) {
      if (page === 1) {
        if (isPermanent(e)) return null;
        throw e;
      }
      break; // a later page failing keeps what loaded
    }
  }
  return {
    pools,
    basis: `Pools under 48 hours old among Solana's ${pools.length} most-traded pools by 24h transactions`,
    sample: "most-traded",
    sampleLabel: `Solana's ${pools.length} most-traded pools`,
  };
}

async function newLaunchesCached(): Promise<NewLaunches> {
  "use cache";
  const read = await readLaunchPools();
  const now = Date.now();
  if (!read) {
    cacheLife(SHORT);
    return { status: "unavailable", asOf: now, launches: [], scanned: 0, qualified: 0, newest: null };
  }
  cacheLife(FIVE_MIN);
  const built = buildNewLaunches(read.pools, now);
  return {
    status: "ok",
    asOf: now,
    launches: built.launches,
    scanned: read.pools.length,
    basis: read.basis,
    sample: read.sample,
    sampleLabel: read.sampleLabel,
    qualified: built.qualified,
    newest: built.newest,
  };
}

/**
 * New launches, with the figures of any pool that is also on the 24h trending
 * list replaced by that row's (same snapshot as the trending table and the
 * top gainer card), so one pool never shows two "since pool opened" numbers.
 * Reuses the cached trending snapshot: no extra call.
 */
export async function getNewLaunches(): Promise<NewLaunches> {
  let data: NewLaunches;
  try {
    data = await newLaunchesCached();
  } catch {
    return { status: "unavailable", asOf: 0, launches: [], scanned: 0, qualified: 0, newest: null };
  }
  if (data.status !== "ok" || !data.launches.length) return data;
  const snap = await getTrendingSnapshot("24h");
  if (!snap) return data;
  const byPool = new Map(snap.report.rows.map((r) => [r.pool, r]));
  const merge = (l: (typeof data.launches)[number]) => withTrendingFigures(l, byPool.get(l.pool), snap.extras[l.pool], snap.report.asOf);
  return { ...data, launches: data.launches.map(merge), newest: data.newest ? merge(data.newest) : data.newest };
}

/* ---------- Launchpad scoreboard ---------- */

/**
 * Pump.fun, LetsBonk and other mints on the 24h trending table and among new
 * launches (see buildLaunchpadScoreboard). Reuses the cached trending snapshot
 * and the launch scan: no extra calls. Never throws.
 */
export async function getLaunchpadScoreboard(): Promise<LaunchpadScoreboard> {
  const [trending, launches] = await Promise.all([getTrendingResult("24h"), getNewLaunches()]);
  const report = trending.report;
  return buildLaunchpadScoreboard({
    rows: report && report.rows.length ? report.rows : null,
    asOf: report?.asOf ?? 0,
    launches: launches.status === "ok" ? launches.launches : null,
  });
}

/* ---------- News and insights (Analyst plan) ---------- */

const KEEP = 8;

async function newsCached(coinId: string | null): Promise<News> {
  "use cache";
  cacheLife("minutes");
  let raw: unknown;
  try {
    raw = await cg.core("/news", { language: "en", per_page: 20, coin_id: coinId });
  } catch (e) {
    if (isPermanent(e)) return { status: "unavailable", items: [] };
    throw e;
  }
  const items: NewsItem[] = (Array.isArray(raw) ? raw : [])
    .filter((n: any) => n && typeof n.title === "string" && typeof n.url === "string")
    .map((n: any) => ({
      title: n.title.trim(),
      url: n.url,
      source: n.source_name ?? "",
      postedAt: unixSeconds(n.posted_at),
      relatedCoinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids.map(String) : [],
      type: n.type ?? "news",
    }));
  const seen = new Set<string>();
  const unique = items.filter((n) => (seen.has(n.url) ? false : (seen.add(n.url), true)));
  return { status: "ok", items: unique.sort((a, b) => b.postedAt - a.postedAt).slice(0, KEEP) };
}

async function insightsCached(coinId: string | null): Promise<Insights> {
  "use cache";
  cacheLife("minutes");
  let raw: unknown;
  try {
    raw = await cg.core("/insights", { per_page: 20, coin_id: coinId });
  } catch (e) {
    if (isPermanent(e)) return { status: "unavailable", items: [] };
    throw e;
  }
  const items: Insight[] = (Array.isArray(raw) ? raw : [])
    .filter((n: any) => n && typeof n.title === "string")
    .map((n: any) => ({
      title: n.title.trim(),
      description: typeof n.description === "string" ? n.description.trim() : "",
      postedAt: unixSeconds(n.posted_at),
      relatedCoinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids.map(String) : [],
    }));
  return { status: "ok", items: items.sort((a, b) => b.postedAt - a.postedAt).slice(0, KEEP) };
}

async function readNews(coinId: string | null): Promise<News> {
  if (!HAS_PRO) return { status: "needs-key", items: [] };
  try {
    return await newsCached(coinId);
  } catch {
    return { status: "unavailable", items: [] };
  }
}

async function readInsights(coinId: string | null): Promise<Insights> {
  if (!HAS_PRO) return { status: "needs-key", items: [] };
  try {
    return await insightsCached(coinId);
  } catch {
    return { status: "unavailable", items: [] };
  }
}

/** Latest CoinGecko news and guides, newest first. Needs an Analyst key. */
export async function getMarketNews(): Promise<News> {
  return readNews(null);
}

/** Latest CoinGecko coin insights, newest first. Needs an Analyst key. */
export async function getMarketInsights(): Promise<Insights> {
  return readInsights(null);
}

/* ---------- Attention vs price ---------- */

/**
 * Search trends against the cached 24h trending snapshot and CoinGecko's
 * native Solana mints (all cached; no extra calls). See buildAttentionSignals
 * for the rules and AttentionSignals for what each flag means.
 */
export async function getAttentionSignals(): Promise<AttentionSignals> {
  const [search, trending, native] = await Promise.all([getSearchTrends(), getTrendingResult("24h"), getNativeMints()]);
  const rows = trending.report && trending.report.rows.length ? trending.report.rows : null;
  return buildAttentionSignals(search, rows, native);
}

/* ---------- Token attention panel ---------- */

/**
 * GeckoTerminal community votes for the token's main pool. GET /pools/{pool}
 * ignores include_gt_community_data (checked live), so this reads the token's
 * pool list, which does carry it, and picks `pool` (or the first listed).
 */
type SentimentRead = { status: "ok" | "unavailable"; sentiment: Sentiment | null };

async function tokenSentimentCached(address: string, pool: string | null): Promise<SentimentRead> {
  "use cache";
  let raw: RawList;
  try {
    raw = await cg.onchain<RawList>(`${NET}/tokens/${address}/pools`, { include_gt_community_data: true });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", sentiment: null };
    }
    throw e;
  }
  cacheLife("minutes");
  const list = raw.data ?? [];
  const main = (pool && list.find((p) => (p.attributes?.address ?? "") === pool)) || list[0];
  return { status: "ok", sentiment: main?.attributes ? communitySentiment(main.attributes) : null };
}

async function tokenSentiment(address: string, pool: string | null): Promise<SentimentRead> {
  if (!SOLANA_MINT.test(address)) return { status: "unavailable", sentiment: null };
  try {
    return await tokenSentimentCached(address, pool && SOLANA_MINT.test(pool) ? pool : null);
  } catch {
    return { status: "unavailable", sentiment: null };
  }
}

export async function getTokenAttention(args: {
  address: string;
  coingeckoId: string | null;
  pools: string[];
  twitter: string | null;
  telegram: string | null;
  website: string | null;
  trendingRank: number | null;
}): Promise<TokenAttention> {
  const id = args.coingeckoId?.trim() || null;
  const unlisted = { status: "unavailable" as const, items: [] };
  const [search, votes, news, insights] = await Promise.all([
    getSearchTrends(),
    tokenSentiment(args.address, args.pools[0] ?? null),
    id ? readNews(id) : Promise.resolve<News>(unlisted),
    id ? readInsights(id) : Promise.resolve<Insights>(unlisted),
  ]);
  // A search rank belongs to this token only when this address is the coin's NATIVE Solana mint.
  // A bridged copy (a Solana ApeCoin) gets the original's rank as searchRankNonNative instead.
  // Without the mint map, CoinGecko's own id for the token is the only link left.
  const native = search.coins.find((c) => c.solanaMint === args.address);
  const bridged = native ? undefined : search.coins.find((c) => c.bridgedSolanaMint === args.address || (id != null && c.coingeckoId === id && c.solanaMint == null && search.mintsKnown));
  const byId = native || bridged || search.mintsKnown ? undefined : search.coins.find((c) => id != null && c.coingeckoId === id);
  return {
    searchRank: (native ?? byId)?.rank ?? null,
    trendingRank: args.trendingRank,
    sentiment: votes.sentiment,
    twitter: args.twitter,
    telegram: args.telegram,
    website: args.website,
    news,
    insights,
    searchStatus: search.status,
    sentimentStatus: votes.status,
    searchRankNonNative: bridged?.rank ?? null,
  };
}

/* ---------- Trending table (v5, the Solana page) ---------- */

/**
 * The rebuilt trending table reads GeckoTerminal's Solana trending lists
 * itself: pages 1 and 2 of the 24h, 1h, 6h and 5m lists (keyless: 24h and 1h
 * page 1 only), each ONE call that also carries the community
 * report counts and every window's figures (m5, h1, h6, h24). Lists are kept
 * two minutes. The buy/sell dollar split comes from pools/multi (30 pools a call,
 * kept five minutes). Token info (holders, GT score, authorities) is kept six
 * hours and read only with a key. Candles live in ./pool-candles.
 */
const TABLE_LIST_LIFE = { stale: 60, revalidate: 120, expire: 900 } as const;
const SAFETY_LIFE = { stale: 3600, revalidate: 21_600, expire: 86_400 } as const;
const SOL_TOKEN_ID = "solana_So11111111111111111111111111111111111111112";
/** Tokenized stocks, bridged and wrapped coins (by CoinGecko id): trending pools, but not Solana tokens in the sense the table means. */
const NOT_NATIVE = /bridged|wrapped|securities|tokenized|xstock|backed|-wormhole\b|allbridge/i;

type ListedPool = Omit<TrendingTablePool, "rank" | "buyVolume24h" | "sellVolume24h">;
type TableList = { status: "ok" | "unavailable"; pools: ListedPool[]; solPrices: number[]; asOf: number };

function tableStats(a: Record<string, any>, w: "m5" | "h1" | "h6" | "h24") {
  const t = a.transactions?.[w] ?? {};
  return {
    change: num(a.price_change_percentage?.[w]),
    volume: num(a.volume_usd?.[w]),
    buys: num(t.buys) ?? 0,
    sells: num(t.sells) ?? 0,
    buyers: num(t.buyers),
    sellers: num(t.sellers),
    traders: num(t.unique_traders),
  };
}

function toListedPools(raw: RawList, now: number): { pools: ListedPool[]; solPrices: number[] } {
  const included = new Map((raw.included ?? []).map((i) => [i.id, i.attributes ?? {}]));
  const pools: ListedPool[] = [];
  const solPrices: number[] = [];
  for (const p of raw.data ?? []) {
    const a = p.attributes ?? {};
    const baseId: string = p.relationships?.base_token?.data?.id ?? "";
    const quoteId: string = p.relationships?.quote_token?.data?.id ?? "";
    if (quoteId === SOL_TOKEN_ID) {
      const sol = num(a.quote_token_price_usd);
      if (sol != null && sol > 0) solPrices.push(sol);
    }
    const t = included.get(baseId) ?? {};
    const mint = String(t.address ?? baseId.replace(/^solana_/, ""));
    const symbol = String(t.symbol ?? "");
    const name = String(t.name ?? String(a.name ?? "").split(" / ")[0] ?? "");
    const priceUsd = num(a.base_token_price_usd);
    const change24h = num(a.price_change_percentage?.h24);
    if (!mint || isExcludedToken({ address: mint, symbol, name }, priceUsd, change24h)) continue;
    const cgId = typeof t.coingecko_coin_id === "string" ? t.coingecko_coin_id : null;
    if (NOT_NATIVE.test(cgId ?? "")) continue;
    const created = a.pool_created_at ? new Date(a.pool_created_at).getTime() : NaN;
    const dex: string = p.relationships?.dex?.data?.id ?? "unknown";
    const { cap, kind } = valuation({ marketCapUsd: num(a.market_cap_usd), fdvUsd: num(a.fdv_usd) });
    pools.push({
      pool: String(a.address ?? p.id.replace(/^solana_/, "")),
      mint,
      name: name || symbol || "Unknown token",
      symbol,
      image: t.image_url && t.image_url !== "missing.png" ? String(t.image_url) : null,
      coingeckoId: cgId,
      dex,
      venue: venueName(dex),
      launchpad: launchpadOf(mint),
      priceUsd: priceUsd != null && priceUsd > 0 ? priceUsd : null,
      cap,
      capKind: kind,
      liquidity: num(a.reserve_in_usd),
      ageHours: Number.isFinite(created) ? Math.max(0, (now - created) / 3_600_000) : null,
      w: { "5m": tableStats(a, "m5"), "1h": tableStats(a, "h1"), "6h": tableStats(a, "h6"), "24h": tableStats(a, "h24") },
      traders24h: num(a.transactions?.h24?.unique_traders),
      suspiciousReports: num(a.community_sus_report),
    });
  }
  return { pools, solPrices };
}

async function tableListCached(window: TableWindow, page: number): Promise<TableList> {
  "use cache";
  const now = Date.now();
  let raw: RawList;
  try {
    raw = await cg.onchain<RawList>(`${NET}/trending_pools`, { duration: window, page, include: "base_token,quote_token,dex", include_gt_community_data: true });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", pools: [], solPrices: [], asOf: now };
    }
    throw e;
  }
  cacheLife(TABLE_LIST_LIFE);
  return { status: "ok", ...toListedPools(raw, now), asOf: now };
}

async function tableList(window: TableWindow, page: number): Promise<TableList> {
  try {
    return await tableListCached(window, page);
  } catch {
    return { status: "unavailable", pools: [], solPrices: [], asOf: 0 };
  }
}

/** Buy and sell USD over 24h per pool, for up to 30 pools (one call). Null when the call failed. */
async function volumeSplitCached(addresses: string): Promise<Record<string, { buy: number | null; sell: number | null }> | null> {
  "use cache";
  let raw: RawList;
  try {
    raw = await cg.onchain<RawList>(`${NET}/pools/multi/${addresses}`, { include_volume_breakdown: true });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(FIVE_MIN);
  const out: Record<string, { buy: number | null; sell: number | null }> = {};
  for (const p of raw.data ?? []) {
    const a = p.attributes ?? {};
    const address = String(a.address ?? p.id.replace(/^solana_/, ""));
    out[address] = { buy: num(a.buy_volume_usd?.h24), sell: num(a.sell_volume_usd?.h24) };
  }
  return out;
}

async function volumeSplit(pools: string[]): Promise<{ map: Map<string, { buy: number | null; sell: number | null }>; status: TrendingTableData["volumeBreakdown"] }> {
  const chunks: string[][] = [];
  const sorted = [...new Set(pools)].sort();
  for (let i = 0; i < sorted.length; i += 30) chunks.push(sorted.slice(i, i + 30));
  // Keyless: one chunk only (the public API allows a handful of calls a minute).
  const use = HAS_KEY ? chunks : chunks.slice(0, 1);
  const reads = await Promise.all(
    use.map(async (c) => {
      try {
        return await volumeSplitCached(c.join(","));
      } catch {
        return null;
      }
    }),
  );
  const map = new Map<string, { buy: number | null; sell: number | null }>();
  for (const r of reads) for (const [k, v] of Object.entries(r ?? {})) map.set(k, v);
  const ok = reads.filter(Boolean).length;
  const status = ok === 0 ? "unavailable" : ok === chunks.length ? "ok" : "partial";
  return { map, status };
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/**
 * Every pool the trending table can show, ranked per window (24h, 1h, and with
 * a key 6h and 5m), with the 24h buy/sell dollar split merged in. One row per
 * mint: the first listing wins, in the order 24h, 1h, 6h, 5m, then the 1h,
 * 6h and 5m second pages, so a token on the 24h list or the first 1h page
 * carries exactly the figures it had before the extra windows. Two pages per
 * window (key only past 24h and the first 1h page) so every window can fill
 * the table's 20 rows after SOL, stablecoins and screened tokens are taken out.
 * Never throws: a failed list is named in `lists` ("not-read" when keyless
 * skipped it; a failed second page keeps the first), and `status` is
 * "unavailable" only when no list loaded.
 */
export async function getTrendingTableFull(): Promise<TrendingTableData> {
  return (await tableFull()).data;
}

/** getTrendingTableFull plus how many 1h ranks came from the 1h list's first page (getTrendingTable keeps only those). */
async function tableFull(): Promise<{ data: TrendingTableData; firstPage1h: number }> {
  const skip = Promise.resolve<TableList | null>(null);
  const [d1, d2, h1, h6, m5, h1b, h6b, m5b] = await Promise.all([
    tableList("24h", 1),
    HAS_KEY ? tableList("24h", 2) : skip,
    tableList("1h", 1),
    HAS_KEY ? tableList("6h", 1) : skip,
    HAS_KEY ? tableList("5m", 1) : skip,
    HAS_KEY ? tableList("1h", 2) : skip,
    HAS_KEY ? tableList("6h", 2) : skip,
    HAS_KEY ? tableList("5m", 2) : skip,
  ]);
  const byMint = new Map<string, TrendingTablePool>();
  const rank: Record<TableWindow, number> = { "24h": 0, "1h": 0, "6h": 0, "5m": 0 };
  const take = (list: TableList | null, w: TableWindow) => {
    for (const p of list?.pools ?? []) {
      const have = byMint.get(p.mint);
      if (have) {
        if (have.rank[w] == null) have.rank[w] = ++rank[w];
        continue;
      }
      const r: TrendingTablePool["rank"] = { "24h": null, "1h": null, "6h": null, "5m": null };
      r[w] = ++rank[w];
      byMint.set(p.mint, { ...p, buyVolume24h: null, sellVolume24h: null, rank: r });
    }
  };
  take(d1, "24h");
  take(d2, "24h");
  take(h1, "1h");
  const firstPage1h = rank["1h"];
  take(h6, "6h");
  take(m5, "5m");
  // A second page counts only after its first page loaded, so ranks never skip.
  if (h1.status === "ok") take(h1b, "1h");
  if (h6?.status === "ok") take(h6b, "6h");
  if (m5?.status === "ok") take(m5b, "5m");
  const pools = [...byMint.values()];
  const state = (l: TableList | null): TableListState => (l == null ? "not-read" : l.status === "ok" ? "ok" : "unavailable");
  const lists = {
    "24h": d1.status === "ok" ? ("ok" as const) : ("unavailable" as const),
    "1h": h1.status === "ok" ? ("ok" as const) : ("unavailable" as const),
    "6h": state(h6),
    "5m": state(m5),
  };
  const loaded = Object.values(lists).includes("ok");
  const asOf = Math.max(d1.asOf, d2?.asOf ?? 0, h1.asOf, h6?.asOf ?? 0, m5?.asOf ?? 0);
  if (!pools.length) {
    const data: TrendingTableData = {
      status: loaded ? "ok" : "unavailable",
      asOf,
      pools: [],
      lists,
      volumeBreakdown: "unavailable",
      solPriceUsd: null,
      message: loaded ? "GeckoTerminal's trending lists loaded, but every pool on them was SOL, a stablecoin, a wrapped major or a tokenized asset." : "The trending lists didn't load from CoinGecko. The next refresh tries again.",
    };
    return { data, firstPage1h };
  }
  const split = await volumeSplit(pools.map((p) => p.pool));
  for (const p of pools) {
    const v = split.map.get(p.pool);
    if (v) {
      p.buyVolume24h = v.buy;
      p.sellVolume24h = v.sell;
    }
  }
  const data: TrendingTableData = {
    status: "ok",
    asOf,
    pools,
    lists,
    volumeBreakdown: split.status,
    solPriceUsd: median([d1, d2, h1, h6, m5].flatMap((l) => l?.solPrices ?? [])),
    message: null,
  };
  return { data, firstPage1h };
}

/**
 * The 24h and 1h view of the table (trenches, the Solana page loaders): the
 * same read as getTrendingTableFull, keeping only tokens on the 24h or 1h list
 * and only those two ranks, so callers see exactly what they did before the 6h
 * and 5m lists were added. Never throws.
 */
export async function getTrendingTable(): Promise<TrendingTableData> {
  const { data: full, firstPage1h } = await tableFull();
  // The 1h list's second page (read for the table's 1h window) stays out: callers keep the first page only.
  const h1 = (p: TrendingTablePool) => (p.rank["1h"] != null && p.rank["1h"] <= firstPage1h ? p.rank["1h"] : null);
  const pools = full.pools
    .filter((p) => p.rank["24h"] != null || h1(p) != null)
    .map((p) => ({ ...p, rank: { "24h": p.rank["24h"], "1h": h1(p) } }));
  return {
    ...full,
    pools,
    lists: { "24h": full.lists["24h"], "1h": full.lists["1h"] },
    message: pools.length || full.message ? full.message : "GeckoTerminal's 24h and 1h trending lists had no Solana token to show.",
  };
}

async function tokenSafetyCached(mint: string): Promise<TokenSafety> {
  "use cache";
  let raw: { data?: { attributes?: Record<string, any> } };
  try {
    raw = await cg.onchain(`${NET}/tokens/${mint}/info`);
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", holders: null, gtScore: null, mintAuthority: null, freezeAuthority: null };
    }
    throw e;
  }
  cacheLife(SAFETY_LIFE);
  const a = raw.data?.attributes ?? {};
  const yn = (v: unknown) => (v === "yes" ? true : v === "no" ? false : null);
  const img = typeof a.image_url === "string" && a.image_url && !a.image_url.includes("missing.png") ? a.image_url : typeof a.image?.small === "string" && !a.image.small.includes("missing") ? a.image.small : null;
  return { status: "ok", holders: num(a.holders?.count), gtScore: num(a.gt_score), mintAuthority: yn(a.mint_authority), freezeAuthority: yn(a.freeze_authority), image: img };
}

const NO_SAFETY: TokenSafety = { status: "unavailable", holders: null, gtScore: null, mintAuthority: null, freezeAuthority: null };

/**
 * Holders, GT score and authorities for several tokens (GeckoTerminal token
 * info, kept six hours, 5 at a time). Keyless it reads nothing: the public
 * rate limit is spent on the lists and candles, and screening marks these
 * checks as not checked. Never throws.
 */
export async function getTokenSafetyMany(mints: string[]): Promise<Map<string, TokenSafety>> {
  const unique = [...new Set(mints)].filter((m) => SOLANA_MINT.test(m));
  const out = new Map<string, TokenSafety>();
  if (!HAS_KEY) return out;
  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      const m = unique[next++];
      try {
        out.set(m, await tokenSafetyCached(m));
      } catch {
        out.set(m, NO_SAFETY);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, unique.length) }, worker));
  return out;
}
