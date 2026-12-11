/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payloads; each is normalized into a typed object right here */
import "server-only";
import { cacheLife, io } from "next/cache";
import { cg, CgError, HAS_KEY, HAS_PRO } from "./client";
import { getGlobalMarket } from "./hub";
import { buildReason, moverTheme, pickMovers, type Peer } from "../analysis/movers";
import type { CategoryMove, MoverCoin, MoverHeadline, MoverInsight, MoverRow, MoversData, MoversProblem } from "../movers-types";

/**
 * Market movers across all of crypto, from CoinGecko's core API.
 *
 * Calls (keyless they share the public API's few calls a minute with the
 * whole app, so each is cached as long as its data allows):
 *   /coins/markets, top 250 by market cap               one call, two minutes
 *   /coins/markets?category=...  x4 exclusion lists     six hours each
 *   /coins/markets?ids=...&sparkline=true                one call, two minutes
 *   /coins/categories                                    ten minutes
 *   /coins/{id} per mover (categories, Solana mint)      twelve hours each
 *   /global (shared with the hub deck)                   five minutes
 *   Analyst key only: /insights and /news per mover      twenty minutes each
 *
 * Keyless, the band spends its calls one at a time: the exclusion lists in
 * turn, then the category moves, then the coin details, and it stops starting
 * new calls at the first rate-limit or network error (a coin already cached
 * is still read, since that costs nothing). With a key they run in parallel.
 *
 * Like the hub fetchers, each cached inner function returns a status for
 * expected failures (400/401/403/404/422) and throws on transient ones (429,
 * 5xx, network) so nothing wrong is cached; getMovers never throws, records
 * what failed, and the reasons say what they could not check.
 */

const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);

const MAJORS = ["bitcoin", "ethereum", "solana"] as const;
const SHOWN = 6;
const SCAN = 250;
/** CoinGecko's lists of things that aren't alts in their own right */
const EXCLUDE_CATEGORIES = ["stablecoins", "wrapped-tokens", "liquid-staking-tokens"] as const;

const WSOL = "So11111111111111111111111111111111111111112";
const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const PRICE_LIFE = { stale: 60, revalidate: 120, expire: 900 } as const;
const SHORT = { stale: 30, revalidate: 30, expire: 300 } as const;
const LIST_LIFE = { stale: 3600, revalidate: 6 * 3600, expire: 2 * 86400 } as const;
const DETAIL_LIFE = { stale: 3600, revalidate: 12 * 3600, expire: 3 * 86400 } as const;
const TEN_MIN = { stale: 300, revalidate: 600, expire: 3600 } as const;
/** Per-coin insights and headlines: 30 calls per refill, so twenty minutes keeps the band near 2K Analyst calls a day while viewed. */
const NEWS_LIFE = { stale: 600, revalidate: 1200, expire: 3600 } as const;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** ISO time to ms (tolerates the microsecond fractions some endpoints send); null when unreadable. */
function isoMs(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const t = new Date(iso.replace(/(\.\d{3})\d+/, "$1")).getTime();
  return Number.isFinite(t) ? t : null;
}

const cgPage = (id: string) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;

function toCoin(c: any): MoverCoin {
  const id = String(c.id);
  const image = typeof c.image === "string" && /^https?:\/\//.test(c.image) && !/missing/.test(c.image) ? c.image : null;
  const cap = num(c.market_cap);
  const mint = id === "solana" ? WSOL : null;
  return {
    id,
    symbol: String(c.symbol ?? "").toUpperCase(),
    name: String(c.name ?? "").trim(),
    image,
    rank: num(c.market_cap_rank),
    price: num(c.current_price),
    change1h: num(c.price_change_percentage_1h_in_currency),
    change24h: num(c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h),
    change7d: num(c.price_change_percentage_7d_in_currency),
    change30d: num(c.price_change_percentage_30d_in_currency),
    change1y: num(c.price_change_percentage_1y_in_currency),
    marketCap: cap && cap > 0 ? cap : null,
    marketCapChange24h: num(c.market_cap_change_percentage_24h),
    volume24h: num(c.total_volume),
    ath: num(c.ath),
    athDate: isoMs(c.ath_date),
    spark7d: [],
    href: mint ? `/t/${mint}` : cgPage(id),
    external: !mint,
    solanaMint: mint,
  };
}

/* ---------- Concurrent cold fills share one request ---------- */

/**
 * "use cache" holds a filled entry, but callers that miss at the same moment (the movers band, the heat map, the
 * quotes and status routes on one cold load) would each start the same CoinGecko call. Each shared loader goes
 * through here: while a call for a key is in flight, every other caller awaits that same promise. The entry is
 * dropped when it settles, so the next read goes to "use cache" as usual and a failure is never held.
 */
const inflight = new Map<string, { p: Promise<unknown>; at: number }>();
/** A call older than this is never shared (the client's own timeout is shorter), so one that hangs can't hold its key. */
const INFLIGHT_MAX_MS = 30_000;
export function shareInflight<T>(key: string, run: () => Promise<T>): Promise<T> {
  // A timing read, not the clock: callers such as getCategoryMoves can run during a prerender, where Date.now() is refused.
  const now = performance.now();
  const live = inflight.get(key);
  if (live && now - live.at < INFLIGHT_MAX_MS) return live.p as Promise<T>;
  const p = run().finally(() => {
    if (inflight.get(key)?.p === p) inflight.delete(key);
  });
  inflight.set(key, { p, at: now });
  return p;
}

/* ---------- Exclusion lists (hours) ---------- */

async function categoryIdsCached(category: string): Promise<string[] | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/coins/markets", { vs_currency: "usd", category, order: "market_cap_desc", per_page: 250, page: 1 });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(LIST_LIFE);
  return (Array.isArray(raw) ? raw : []).map((c: any) => String(c?.id ?? "")).filter(Boolean);
}

/**
 * Union of the exclusion lists that loaded; `failed` names the ones that
 * didn't. With a key the four load in parallel; keyless one after another,
 * and none starts after a rate-limit or network error unless it loaded
 * recently (so it is cached and free). Never throws.
 */
async function excludedIds(): Promise<{ ids: string[] | null; failed: string[] }> {
  const run = (c: string) => attempt(`list:${c}`, () => categoryIdsCached(c));
  const lists = HAS_KEY
    ? (await Promise.all(EXCLUDE_CATEGORIES.map(run))).map((o) => o.value)
    : await mapLimit([...EXCLUDE_CATEGORIES], 1, run, { stopOnError: true, warm: (c) => isWarm(`list:${c}`, LIST_LIFE.revalidate) });
  const failed = EXCLUDE_CATEGORIES.filter((_, i) => lists[i] == null);
  const loaded = lists.filter((l): l is string[] => l != null);
  return { ids: loaded.length ? [...new Set(loaded.flat())] : null, failed: [...failed] };
}

/* ---------- 7-day lines (minutes) ---------- */

async function sparklinesCached(ids: string): Promise<Record<string, number[]>> {
  "use cache";
  cacheLife(PRICE_LIFE);
  const raw = await cg.core<unknown>("/coins/markets", { vs_currency: "usd", ids, sparkline: true, per_page: 250, page: 1 });
  const out: Record<string, number[]> = {};
  for (const c of Array.isArray(raw) ? raw : []) {
    const p = (c as any)?.sparkline_in_7d?.price;
    if (!Array.isArray(p)) continue;
    out[String((c as any).id)] = p.map(num).filter((v: number | null): v is number => v != null && v > 0);
  }
  return out;
}

/* ---------- The snapshot: universe, picks, lines ---------- */

type Base = {
  asOf: number;
  majors: MoverCoin[];
  gainers: MoverCoin[];
  losers: MoverCoin[];
  ranked: number;
  scanned: number;
  failures: string[];
};

/**
 * The snapshot's time: the newest last_updated CoinGecko sent, so a refill
 * from a cache never re-stamps old prices as new. Falls back to the read time
 * when no stamp is readable, and never runs ahead of the clock.
 */
function snapshotTime(list: any[], readAt: number): number {
  let newest = 0;
  for (const c of list) {
    const t = isoMs(c?.last_updated);
    if (t != null && t > newest) newest = t;
  }
  return newest > 0 ? Math.min(newest, readAt) : readAt;
}

/**
 * CoinGecko's top 250 by market cap with 1h, 24h, 7d, 30d and 1y changes, normalized.
 * One cache entry shared by the movers band, the Markets page's breadth and
 * anything else that reads the same list, so they never disagree and the call
 * is spent once per two minutes.
 */
async function topListCached(): Promise<{ asOf: number; coins: MoverCoin[] } | { refused: number }> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/coins/markets", {
      vs_currency: "usd",
      order: "market_cap_desc",
      per_page: SCAN,
      page: 1,
      price_change_percentage: "1h,24h,7d,30d,1y",
    });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { refused: (e as CgError).status };
    }
    throw e;
  }
  cacheLife(PRICE_LIFE);
  const list = (Array.isArray(raw) ? raw : []).filter((c: any) => c && typeof c.id === "string");
  return { asOf: snapshotTime(list, Date.now()), coins: list.map(toCoin) };
}

const topList = () => shareInflight("movers:top", topListCached);


async function moversBaseCached(): Promise<Base | { refused: number }> {
  "use cache";
  const top = await topList();
  if ("refused" in top) {
    cacheLife(SHORT);
    return top;
  }
  const { asOf, coins } = top;
  const failures: string[] = [];
  const excluded = await excludedIds();
  if (excluded.failed.length) {
    failures.push(
      excluded.ids
        ? `CoinGecko's ${excluded.failed.join(", ")} lists didn't load; those coins were filtered by name and price instead`
        : "CoinGecko's stablecoin, wrapped, staking and tokenized-asset lists didn't load; those coins were filtered by name and price instead",
    );
  }
  const picks = pickMovers(coins, { listed: excluded.ids ? new Set(excluded.ids) : null, majors: MAJORS, count: SHOWN });
  const shown = [...picks.majors, ...picks.gainers, ...picks.losers];
  let lines: Record<string, number[]> = {};
  if (shown.length) {
    try {
      lines = await sparklinesCached(
        shown
          .map((c) => c.id)
          .sort()
          .join(","),
      );
    } catch {
      failures.push("The 7-day lines didn't load");
    }
  }
  // End each line at the snapshot's price, so the line and the figure beside it agree.
  const withLine = (c: MoverCoin): MoverCoin => {
    const p = lines[c.id] ?? [];
    return { ...c, spark7d: p.length >= 2 && c.price != null && c.price > 0 ? [...p, c.price] : p };
  };
  // Kept the full two minutes even when a list or the lines failed: retrying sooner only spends
  // more of the keyless rate limit, and the failures ride along in `failures`.
  cacheLife(PRICE_LIFE);
  return {
    asOf,
    majors: picks.majors.map(withLine),
    gainers: picks.gainers.map(withLine),
    losers: picks.losers.map(withLine),
    ranked: picks.ranked,
    scanned: coins.length,
    failures,
  };
}

/* ---------- Category moves (ten minutes) ---------- */

async function categoryMovesCached(): Promise<CategoryMove[] | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/coins/categories", { order: "market_cap_desc" });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(TEN_MIN);
  const out: CategoryMove[] = [];
  for (const c of Array.isArray(raw) ? raw : []) {
    const marketCap = num((c as any)?.market_cap);
    // A percent, despite the name (checked live: Layer 1 -7.4 on a day BTC fell 8.8%).
    const change24h = num((c as any)?.market_cap_change_24h);
    if (typeof (c as any)?.id !== "string" || typeof (c as any)?.name !== "string" || marketCap == null || marketCap <= 0 || change24h == null) continue;
    const top3 = Array.isArray((c as any).top_3_coins) ? (c as any).top_3_coins.filter((u: unknown): u is string => typeof u === "string" && /^https?:\/\//.test(u) && !/missing/.test(u)) : [];
    out.push({ id: (c as any).id, name: (c as any).name, marketCap, change24h, volume24h: num((c as any).volume_24h), top3 });
  }
  return out;
}

/* ---------- Per-coin details (twelve hours) ---------- */

type Detail = { categories: string[]; solanaMint: string | null };

async function coinDetailCached(id: string): Promise<Detail | null> {
  "use cache";
  let raw: any;
  try {
    raw = await cg.core(`/coins/${encodeURIComponent(id)}`, {
      localization: false,
      tickers: false,
      market_data: false,
      community_data: false,
      developer_data: false,
      sparkline: false,
    });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(DETAIL_LIFE);
  const categories = Array.isArray(raw?.categories) ? raw.categories.filter((c: unknown): c is string => typeof c === "string" && c.trim() !== "") : [];
  // Native to Solana: CoinGecko names Solana as the coin's own platform (a bridged copy names its home chain).
  const mint = raw?.asset_platform_id === "solana" ? raw?.platforms?.solana : null;
  return { categories, solanaMint: typeof mint === "string" && SOLANA_MINT.test(mint) ? mint : null };
}

/* ---------- Per-coin insights and headlines (Analyst key, ten minutes) ---------- */

async function coinInsightsCached(id: string): Promise<MoverInsight[] | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/insights", { coin_id: id, per_page: 10 });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(NEWS_LIFE);
  return (Array.isArray(raw) ? raw : [])
    .filter((n: any) => n && typeof n.title === "string")
    .map((n: any) => ({
      title: n.title.trim(),
      postedAt: Math.floor((isoMs(n.posted_at) ?? 0) / 1000),
      relatedCoinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids.map(String) : [],
    }));
}

async function coinHeadlinesCached(id: string): Promise<MoverHeadline[] | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/news", { coin_id: id, language: "en", type: "news", per_page: 10 });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(NEWS_LIFE);
  return (Array.isArray(raw) ? raw : [])
    .filter((n: any) => n && typeof n.title === "string" && typeof n.url === "string")
    .map((n: any) => ({
      title: n.title.trim(),
      url: n.url,
      source: typeof n.source_name === "string" ? n.source_name : "",
      postedAt: Math.floor((isoMs(n.posted_at) ?? 0) / 1000),
      relatedCoinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids.map(String) : [],
      type: typeof n.type === "string" ? n.type : "news",
    }));
}

/* ---------- Assembly ---------- */

/**
 * Keyless, a lookup that just failed (usually a 429) waits this long before
 * it is tried again, so a rate-limited minute isn't spent retrying the same
 * coins on every refresh. Successes are held by "use cache" instead.
 */
const RETRY_MS = 120_000;
const retryAt = new Map<string, number>();
/** When each lookup last succeeded, so a stopped run still reads what is cached (and free). */
const okAt = new Map<string, number>();

/** ok: a value. miss: a permanent failure (cached briefly). gated: skipped, still waiting out a retry. error: a transient failure (429, 5xx, network). */
type Outcome<T> = { value: T | null; kind: "ok" | "miss" | "gated" | "error" };

/** One lookup, paced; concurrent callers of the same key share the call in flight (shareInflight). */
async function attempt<T>(key: string, run: () => Promise<T | null>): Promise<Outcome<T>> {
  const now = Date.now();
  if ((retryAt.get(key) ?? 0) > now) return { value: null, kind: "gated" };
  return shareInflight(`movers:attempt:${key}`, async (): Promise<Outcome<T>> => {
    try {
      const v = await run();
      if (v == null) {
        retryAt.set(key, now + RETRY_MS);
        return { value: null, kind: "miss" };
      }
      retryAt.delete(key);
      okAt.set(key, now);
      return { value: v, kind: "ok" };
    } catch {
      retryAt.set(key, now + RETRY_MS);
      return { value: null, kind: "error" };
    }
  });
}

/** The lookup succeeded within its cache's revalidate window (seconds), so calling it again reads the cache. */
const isWarm = (key: string, revalidateSec: number) => Date.now() - (okAt.get(key) ?? -Infinity) < revalidateSec * 1000;

/**
 * Runs `fn` over `items`, at most `limit` at a time, keeping order. With
 * `stopOnError`, once a call fails transiently (keyless, almost always a 429)
 * no new uncached item starts, but items `warm` says are cached still run,
 * since they cost nothing. A permanent miss (a coin whose id 404s) or a
 * gated skip never stops the run. `stopped` starts it already stopped.
 */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<Outcome<R>>,
  opts: { stopOnError?: boolean; warm?: (item: T) => boolean; stopped?: boolean } = {},
): Promise<(R | null)[]> {
  const out = new Array<R | null>(items.length).fill(null);
  let next = 0;
  let stopped = !!opts.stopped;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      if (stopped && !opts.warm?.(items[i])) continue;
      const o = await fn(items[i]);
      out[i] = o.value;
      if (o.kind === "error" && opts.stopOnError) stopped = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const unavailable = (problem: MoversProblem, failure: string): MoversData => ({
  status: "unavailable",
  problem,
  asOf: 0,
  majors: [],
  gainers: [],
  losers: [],
  ranked: 0,
  scanned: 0,
  keyed: HAS_PRO,
  failures: [failure],
  themes: { gainers: null, losers: null },
  market: { btc24h: null, total24h: null },
});

/**
 * The movers band's data: BTC, ETH and SOL, then the six biggest 24h gainers
 * and losers among CoinGecko's top 250 by market cap (stablecoins, wrapped,
 * staked, tokenized and thinly traded coins left out), each with a reason
 * from src/lib/analysis/movers.ts. Never throws: a failed snapshot is status
 * "unavailable" with the kind of failure, and every other failure is recorded
 * in `failures` and left out of the reasons it would have fed.
 */
export async function getMovers(): Promise<MoversData> {
  // Per-request work follows (the retry clock); during a prerender this leaves the band to stream.
  await io();
  let base: Base | { refused: number };
  try {
    base = await shareInflight("movers:base", moversBaseCached);
  } catch (e) {
    const status = e instanceof CgError ? e.status : null;
    return unavailable({ kind: "busy", status }, "CoinGecko's market list didn't answer");
  }
  if ("refused" in base) return unavailable({ kind: "refused", status: base.refused }, `CoinGecko refused the market list (${base.refused})`);
  if (!base.majors.length && !base.gainers.length && !base.losers.length) {
    return unavailable({ kind: "empty", status: null }, "CoinGecko's market list had no coin that passed the filters");
  }

  // Most interesting first, so a rate-limited minute spends its calls on the biggest moves.
  const byMove = [...base.gainers, ...base.losers].sort((a, b) => Math.abs(b.change24h ?? 0) - Math.abs(a.change24h ?? 0));
  const ordered = [...byMove, ...base.majors];
  const ids = ordered.map((c) => c.id);
  const failures = [...base.failures];

  const detail = (id: string) => attempt(`detail:${id}`, () => coinDetailCached(id));
  const detailWarm = (id: string) => isWarm(`detail:${id}`, DETAIL_LIFE.revalidate);
  const globalP = getGlobalMarket();
  let moves: CategoryMove[] | null;
  let details: (Awaited<ReturnType<typeof coinDetailCached>> | null)[];
  let news: ({ insights: MoverInsight[] | null; headlines: MoverHeadline[] | null } | null)[] | null = null;
  if (HAS_PRO) {
    const [m, d, n] = await Promise.all([
      attempt("categories", () => shareInflight("movers:categories", categoryMovesCached)),
      mapLimit(ids, 6, detail),
      mapLimit(ids, 6, async (id) => {
        const [insights, headlines] = await Promise.all([attempt(`insights:${id}`, () => coinInsightsCached(id)), attempt(`news:${id}`, () => coinHeadlinesCached(id))]);
        return { value: { insights: insights.value, headlines: headlines.value }, kind: "ok" as const };
      }),
    ]);
    moves = m.value;
    details = d;
    news = n;
  } else {
    // Keyless: one call at a time, after the snapshot. A rate limit on the category moves leaves
    // the details to what is cached; the rest fill on later refreshes.
    const m = await attempt("categories", () => shareInflight("movers:categories", categoryMovesCached));
    moves = m.value;
    details = await mapLimit(ids, 1, detail, { stopOnError: true, warm: detailWarm, stopped: m.kind === "error" });
  }
  const global = await globalP;

  const detailOf = new Map(ids.map((id, i) => [id, details[i]]));
  const newsOf = new Map(ids.map((id, i) => [id, news?.[i] ?? null]));
  if (!moves) failures.push("CoinGecko's category moves didn't load");
  const missingDetails = details.filter((d) => d == null).length;
  if (missingDetails) failures.push(`Categories for ${missingDetails} of ${ids.length} coins didn't load`);
  if (news) {
    const missingNews = news.filter((n) => n == null || n.insights == null || n.headlines == null).length;
    if (missingNews) failures.push(`Headlines or insights for ${missingNews} of ${ids.length} coins didn't load`);
  }
  if (global.status !== "ok") failures.push("The total crypto market cap didn't load");

  const btc = base.majors.find((c) => c.id === "bitcoin");
  const market = { btc24h: btc?.change24h ?? null, total24h: global.status === "ok" ? global.marketCapChange24h : null };
  // Every shown coin with its categories, so a sector reason can name a shown coin that leads it.
  const peers: Peer[] = ordered.map((c) => ({ id: c.id, symbol: c.symbol, marketCap: c.marketCap, categories: detailOf.get(c.id)?.categories ?? null }));

  const toRow = (c: MoverCoin): MoverRow => {
    const d = detailOf.get(c.id) ?? null;
    const mint = c.solanaMint ?? d?.solanaMint ?? null;
    const coin: MoverCoin = { ...c, solanaMint: mint, href: mint ? `/t/${mint}` : c.href, external: !mint };
    const n = newsOf.get(c.id) ?? null;
    const reason = buildReason({
      coin,
      now: base.asOf,
      keyed: HAS_PRO,
      insights: n?.insights ?? null,
      headlines: n?.headlines ?? null,
      categories: d ? d.categories : null,
      categoryMoves: moves,
      market,
      peers,
    });
    return { ...coin, reason, categories: d ? d.categories : null };
  };

  const gainers = base.gainers.map(toRow);
  const losers = base.losers.map(toRow);
  return {
    status: "ok",
    problem: null,
    asOf: base.asOf,
    majors: base.majors.map(toRow),
    gainers,
    losers,
    ranked: base.ranked,
    scanned: base.scanned,
    keyed: HAS_PRO,
    failures,
    themes: {
      gainers: moverTheme(gainers, "gainers", { dir: 1, moves, btc24h: market.btc24h }),
      losers: moverTheme(losers, "losers", { dir: -1, moves, btc24h: market.btc24h }),
    },
    market,
  };
}

/* ---------- Shared reads for the Markets page ---------- */

/**
 * The movers' universe for other modules (the Markets page breadth): the
 * top 250 in market-cap order, and CoinGecko's exclusion lists when they
 * loaded (null otherwise, so callers fall back to the name and price rules in
 * excludeWhy). Shares the movers' cache entries, so it costs no extra call.
 * Never throws.
 */
export async function getMarketUniverse(): Promise<
  | { status: "ok"; asOf: number; coins: MoverCoin[]; listed: ReadonlySet<string> | null; failures: string[] }
  | { status: "unavailable"; problem: MoversProblem }
> {
  // The exclusion lists' retry clock reads the time; during a prerender this leaves the caller to stream.
  await io();
  let top: Awaited<ReturnType<typeof topListCached>>;
  try {
    top = await topList();
  } catch (e) {
    return { status: "unavailable", problem: { kind: "busy", status: e instanceof CgError ? e.status : null } };
  }
  if ("refused" in top) return { status: "unavailable", problem: { kind: "refused", status: top.refused } };
  if (!top.coins.length) return { status: "unavailable", problem: { kind: "empty", status: null } };
  const excluded = await excludedIds();
  const failures = excluded.failed.length ? [`CoinGecko's ${excluded.failed.join(", ")} lists didn't load; those coins were filtered by name and price instead`] : [];
  return { status: "ok", asOf: top.asOf, coins: top.coins, listed: excluded.ids ? new Set(excluded.ids) : null, failures };
}

/** CoinGecko's category moves (24h market-cap change, percent), shared with the movers' sector reasons. Null when they didn't load. Never throws. */
export async function getCategoryMoves(): Promise<CategoryMove[] | null> {
  try {
    // Not shared: this one can run during a prerender (no io() first), and a prerender's call shouldn't be handed to a request.
    return await categoryMovesCached();
  } catch {
    return null;
  }
}
