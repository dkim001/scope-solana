/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payloads; each is normalized into a typed object right here */
import "server-only";
import { cache } from "react";
import { cacheLife, io } from "next/cache";
import { cg, CgError, HAS_KEY, HAS_PRO } from "./client";
import { getGlobalMarket } from "./hub";
import { getCategoryMoves, getMarketUniverse, getMovers } from "./movers";
import { describesMove, excludeWhy } from "../analysis/movers";
import type { GlobalMarket, HubStatus } from "../hub-types";
import type { MoverCoin, MoverRow, MoversData } from "../movers-types";

/**
 * Loaders for the Markets page (all of crypto): market breadth of the top 100,
 * the catalysts timeline (CoinGecko insights and headlines, each linked to
 * its coins), CoinGecko trending searches (coins and categories), sector
 * moves, and the sentence of the day.
 *
 * Calls, on top of what the movers band already spends (its top-250 list,
 * exclusion lists and category moves are shared, so breadth and sector moves
 * cost nothing extra):
 *   /search/trending                         ten minutes (no key needed)
 *   Analyst key only: /insights pages 1-2    twenty minutes each
 *   Analyst key only: /news pages 1-2        twenty minutes each
 *   /coins/markets?ids=... for tagged coins outside the top 250, ten minutes
 *
 * Like the other loaders, a cached inner function returns a status for a
 * permanent failure (400/401/403/404/422) and throws on a transient one (429,
 * 5xx, network) so nothing wrong is cached; every exported loader never
 * throws and records what didn't load.
 */

const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);

const SHORT = { stale: 30, revalidate: 30, expire: 300 } as const;
const TEN_MIN = { stale: 300, revalidate: 600, expire: 3600 } as const;
const NEWS_LIFE = { stale: 600, revalidate: 1200, expire: 3600 } as const;

const WSOL = "So11111111111111111111111111111111111111112";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** ISO time to unix seconds (tolerates microsecond fractions); 0 when unreadable. */
function unixSeconds(iso: unknown): number {
  if (typeof iso !== "string") return 0;
  const t = new Date(iso.replace(/(\.\d{3})\d+/, "$1")).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

const cgCoinPage = (id: string) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
const cgCategoryPage = (slug: string) => `https://www.coingecko.com/en/categories/${encodeURIComponent(slug)}`;
const goodImage = (u: unknown): string | null => (typeof u === "string" && /^https?:\/\//.test(u) && !/missing/.test(u) ? u : null);

/** One movers read per request, shared by every Markets module that needs it. */
export const moversOnce = cache(getMovers);
/** One catalysts read per request (Why it moved and its feed share it). */
export const catalystsOnce = cache((): Promise<Catalysts> => getCatalysts());

/** A title compared across sources (CoinGecko trims some, the movers band collapses spaces). */
export const titleKey = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The insight and headline titles the movers band and the majors cards print, so the sections under them never
 * print one again: each major's reason and its labelled mention, each lane's reasons, and the mention under each
 * lane's #01 (the rows under it print no mention).
 */
export function bandPrinted(m: MoversData): Set<string> {
  const out = new Set<string>();
  if (m.status !== "ok") return out;
  const add = (r: MoverRow, mention: boolean) => {
    if (r.reason.source === "insight" || r.reason.source === "headline") out.add(titleKey(r.reason.text));
    if (mention && r.reason.also) out.add(titleKey(r.reason.also.text));
  };
  for (const r of m.majors) add(r, true);
  m.gainers.forEach((r, i) => add(r, i === 0));
  m.losers.forEach((r, i) => add(r, i === 0));
  return out;
}

/* ======================================================================== Overview */

export type Breadth = {
  /** Coins counted (up to 100), in market-cap order after the exclusions */
  total: number;
  up: number;
  down: number;
  flat: number;
  /** CoinGecko's stablecoin, wrapped, staked and tokenized lists loaded (else the name and price rules stood in) */
  listsLoaded: boolean;
};

export type MarketsOverview = {
  global: GlobalMarket;
  breadth: Breadth | null;
  /** BTC's and ETH's share of the total market cap, percent. BTC is CoinGecko's own figure; ETH is its market cap over the total. */
  btcShare: number | null;
  ethShare: number | null;
  /** CoinGecko's last update of the top-250 list, ms; 0 when it didn't load */
  asOf: number;
  failures: string[];
};

const BREADTH_N = 100;

/** The highlight cards' data. Shares the movers' cache entries plus /global. Never throws. */
export async function getMarketsOverview(): Promise<MarketsOverview> {
  const [global, universe] = await Promise.all([getGlobalMarket(), getMarketUniverse()]);
  const failures: string[] = [];
  if (global.status !== "ok") failures.push("CoinGecko's global market figures didn't load");
  let breadth: Breadth | null = null;
  let ethShare: number | null = null;
  let asOf = 0;
  if (universe.status === "ok") {
    asOf = universe.asOf;
    failures.push(...universe.failures);
    const eligible = universe.coins.filter((c) => excludeWhy(c, universe.listed) == null).slice(0, BREADTH_N);
    if (eligible.length) {
      const up = eligible.filter((c) => (c.change24h as number) > 0).length;
      const down = eligible.filter((c) => (c.change24h as number) < 0).length;
      breadth = { total: eligible.length, up, down, flat: eligible.length - up - down, listsLoaded: universe.listed != null };
    }
    const eth = universe.coins.find((c) => c.id === "ethereum");
    if (eth?.marketCap && global.totalMarketCapUsd) ethShare = (eth.marketCap / global.totalMarketCapUsd) * 100;
  } else {
    failures.push("CoinGecko's top-coins list didn't load, so breadth isn't shown");
  }
  return { global, breadth, btcShare: global.btcDominance, ethShare, asOf, failures };
}

/* ======================================================================== Coins named by catalysts */

export type CatalystCoin = {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  rank: number | null;
  marketCap: number | null;
  /** CoinGecko's 24h price change NOW (not since the item was posted), percent */
  change24h: number | null;
  /** Scope's token page for SOL or a coin whose native Solana mint is known, else CoinGecko */
  href: string;
  external: boolean;
};

function fromMover(c: MoverCoin, mint: string | null): CatalystCoin {
  const m = mint ?? c.solanaMint ?? (c.id === "solana" ? WSOL : null);
  return {
    id: c.id,
    symbol: c.symbol,
    name: c.name,
    image: c.image,
    rank: c.rank,
    marketCap: c.marketCap,
    change24h: c.change24h,
    href: m ? `/t/${m}` : cgCoinPage(c.id),
    external: !m,
  };
}

/** Tagged coins outside the top 250: one /coins/markets call for all of them. Null on a permanent failure. */
async function coinsByIdCached(ids: string): Promise<Record<string, CatalystCoin> | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/coins/markets", { vs_currency: "usd", ids, per_page: 250, page: 1, price_change_percentage: "24h" });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(TEN_MIN);
  const out: Record<string, CatalystCoin> = {};
  for (const c of Array.isArray(raw) ? raw : []) {
    if (typeof (c as any)?.id !== "string") continue;
    const id = (c as any).id as string;
    out[id] = {
      id,
      symbol: String((c as any).symbol ?? "").toUpperCase(),
      name: String((c as any).name ?? "").trim(),
      image: goodImage((c as any).image),
      rank: num((c as any).market_cap_rank),
      marketCap: num((c as any).market_cap),
      change24h: num((c as any).price_change_percentage_24h_in_currency ?? (c as any).price_change_percentage_24h),
      href: id === "solana" ? `/t/${WSOL}` : cgCoinPage(id),
      external: id !== "solana",
    };
  }
  return out;
}

/* ======================================================================== Catalysts */

export type Catalyst = {
  key: string;
  kind: "insight" | "headline";
  title: string;
  /** An insight's own one- or two-sentence description; empty for headlines */
  description: string;
  /** A headline's article link; null for insights (they have none, so the row links to the coin) */
  url: string | null;
  /** "CoinGecko insight" or the outlet's name */
  source: string;
  postedAt: number; // unix seconds
  coins: CatalystCoin[];
};

export type Catalysts = {
  status: HubStatus;
  /** Read time, ms */
  asOf: number;
  items: Catalyst[];
  /** Items left out: no coin tag (headlines often have none), or older than the window */
  dropped: { untagged: number; old: number };
  /** Window kept, hours */
  windowHours: number;
  failures: string[];
};

type RawInsight = { title: string; description: string; postedAt: number; coinIds: string[] };
type RawHeadline = { title: string; url: string; source: string; postedAt: number; coinIds: string[] };

async function insightsPageCached(page: number): Promise<RawInsight[] | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/insights", { per_page: 20, page });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(NEWS_LIFE);
  return (Array.isArray(raw) ? raw : [])
    .filter((n: any) => n && typeof n.title === "string" && n.title.trim())
    .map((n: any) => ({
      title: n.title.trim(),
      description: typeof n.description === "string" ? n.description.trim() : "",
      postedAt: unixSeconds(n.posted_at),
      coinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids.map(String) : [],
    }));
}

async function newsPageCached(page: number): Promise<RawHeadline[] | null> {
  "use cache";
  let raw: unknown;
  try {
    raw = await cg.core("/news", { language: "en", type: "news", per_page: 20, page });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return null;
    }
    throw e;
  }
  cacheLife(NEWS_LIFE);
  return (Array.isArray(raw) ? raw : [])
    .filter((n: any) => n && typeof n.title === "string" && typeof n.url === "string" && /^https?:\/\//.test(n.url))
    .map((n: any) => ({
      title: n.title.trim(),
      url: n.url,
      source: typeof n.source_name === "string" ? n.source_name.trim() : "",
      postedAt: unixSeconds(n.posted_at),
      coinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids.map(String) : [],
    }));
}

async function settle<T>(p: Promise<T | null>): Promise<{ ok: boolean; value: T | null }> {
  try {
    const value = await p;
    return { ok: value != null, value };
  } catch {
    return { ok: false, value: null };
  }
}

const WINDOW_H = 72;
const KEEP_ITEMS = 30;

/**
 * Insights and headlines from the last 72 hours, newest first, each linked to
 * the coins CoinGecko tagged it with, and each coin carrying its 24h change
 * now (never "since the news"). Untagged headlines are dropped (CoinGecko
 * leaves about half untagged, some off-topic). Needs an Analyst key; keyless
 * it is status "needs-key". Never throws.
 */
export async function getCatalysts(): Promise<Catalysts> {
  // Reads the clock (the 72h window); during a prerender this leaves the section to stream.
  await io();
  const empty = (status: HubStatus, failures: string[] = []): Catalysts => ({ status, asOf: Date.now(), items: [], dropped: { untagged: 0, old: 0 }, windowHours: WINDOW_H, failures });
  if (!HAS_PRO) return empty("needs-key");
  const [i1, i2, n1, n2, universe, movers] = await Promise.all([
    settle(insightsPageCached(1)),
    settle(insightsPageCached(2)),
    settle(newsPageCached(1)),
    settle(newsPageCached(2)),
    getMarketUniverse(),
    moversOnce(),
  ]);
  const failures: string[] = [];
  if (!i1.ok && !i2.ok) failures.push("CoinGecko insights didn't load");
  else if (!i1.ok || !i2.ok) failures.push("One page of CoinGecko insights didn't load");
  if (!n1.ok && !n2.ok) failures.push("CoinGecko headlines didn't load");
  else if (!n1.ok || !n2.ok) failures.push("One page of CoinGecko headlines didn't load");
  if (!i1.ok && !i2.ok && !n1.ok && !n2.ok) return empty("unavailable", failures);

  const insights = [...(i1.value ?? []), ...(i2.value ?? [])];
  const headlines = [...(n1.value ?? []), ...(n2.value ?? [])];
  const now = Math.floor(Date.now() / 1000);
  const fresh = (t: number) => t > 0 && now - t <= WINDOW_H * 3600 && t <= now + 300;

  // Coin lookup: the top 250 first (free), movers' resolved Solana mints for links, then one call for the rest.
  const mints = new Map<string, string>();
  for (const r of movers.status === "ok" ? [...movers.majors, ...movers.gainers, ...movers.losers] : []) if (r.solanaMint) mints.set(r.id, r.solanaMint);
  const known = new Map<string, CatalystCoin>();
  if (universe.status === "ok") for (const c of universe.coins) known.set(c.id, fromMover(c, mints.get(c.id) ?? null));
  const wanted = new Set<string>();
  for (const it of [...insights, ...headlines]) if (fresh(it.postedAt)) for (const id of it.coinIds) if (!known.has(id)) wanted.add(id);
  if (wanted.size) {
    const ids = [...wanted].sort().slice(0, 120).join(",");
    const extra = await settle(coinsByIdCached(ids));
    if (extra.value) for (const [id, c] of Object.entries(extra.value)) known.set(id, c);
    else failures.push("Details for coins outside the top 250 didn't load; their items are left out");
  }

  let untagged = 0;
  let old = 0;
  const items: Catalyst[] = [];
  const seen = new Set<string>();
  const add = (kind: Catalyst["kind"], it: { title: string; postedAt: number; coinIds: string[] }, extra: Pick<Catalyst, "description" | "url" | "source">) => {
    if (!fresh(it.postedAt)) {
      old++;
      return;
    }
    const tagged = [...new Set(it.coinIds)].map((id) => known.get(id)).filter((c): c is CatalystCoin => !!c);
    // Tokenized stocks and funds are not shown as a catalyst's coins; an item tagged only with them is left out.
    const coins = tagged;
    if (tagged.length && !coins.length) return;
    if (!coins.length) {
      untagged++;
      return;
    }
    const k = `${kind}:${(extra.url ?? it.title).toLowerCase()}`;
    const t = it.title.toLowerCase();
    if (seen.has(k) || seen.has(`t:${t}`)) return;
    seen.add(k);
    seen.add(`t:${t}`);
    items.push({ key: k, kind, title: it.title, postedAt: it.postedAt, coins, ...extra });
  };
  for (const it of insights) add("insight", it, { description: it.description, url: null, source: "CoinGecko insight" });
  for (const it of headlines) add("headline", it, { description: "", url: it.url, source: it.source || "Headline" });
  items.sort((a, b) => b.postedAt - a.postedAt);
  return { status: "ok", asOf: Date.now(), items: items.slice(0, KEEP_ITEMS), dropped: { untagged, old }, windowHours: WINDOW_H, failures };
}

/* ======================================================================== Trending searches */

export type TrendingSearchCoin = {
  id: string;
  position: number; // 1-based, CoinGecko's order
  name: string;
  symbol: string;
  image: string | null;
  marketCapRank: number | null;
  price: number | null;
  change24h: number | null;
  href: string;
  external: boolean;
};

export type TrendingCategory = {
  slug: string;
  name: string;
  /** Market-cap change, percent, 24h */
  change24h: number | null;
  marketCap: number | null;
  coinsCount: number | null;
  top3: string[];
  href: string;
};

export type TrendingSearches = { status: HubStatus; asOf: number; coins: TrendingSearchCoin[]; categories: TrendingCategory[] };

async function trendingSearchCached(): Promise<TrendingSearches> {
  "use cache";
  let raw: any;
  try {
    raw = await cg.core("/search/trending");
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", asOf: Date.now(), coins: [], categories: [] };
    }
    throw e;
  }
  cacheLife(TEN_MIN);
  const coins: TrendingSearchCoin[] = (Array.isArray(raw?.coins) ? raw.coins : [])
    .map((c: any) => c?.item)
    .filter((it: any) => it && typeof it.id === "string")
    .map((it: any, i: number) => {
      const id = String(it.id);
      return {
        id,
        position: i + 1,
        name: String(it.name ?? "").trim(),
        symbol: String(it.symbol ?? "").toUpperCase(),
        image: goodImage(it.large) ?? goodImage(it.small) ?? goodImage(it.thumb),
        marketCapRank: num(it.market_cap_rank),
        price: num(it.data?.price),
        change24h: num(it.data?.price_change_percentage_24h?.usd),
        href: id === "solana" ? `/t/${WSOL}` : cgCoinPage(id),
        external: id !== "solana",
      };
    })
    // Tokenized stocks and funds are left out after ranking, so each coin kept shows CoinGecko's own position.;
  const categories: TrendingCategory[] = (Array.isArray(raw?.categories) ? raw.categories : [])
    .filter((c: any) => c && typeof c.name === "string" && typeof c.slug === "string")
    .map((c: any) => ({
      slug: c.slug,
      name: c.name.trim(),
      change24h: num(c.data?.market_cap_change_percentage_24h?.usd),
      marketCap: num(c.data?.market_cap),
      coinsCount: num(c.coins_count),
      top3: (Array.isArray(c.top_3_coins_images) ? c.top_3_coins_images : []).map(goodImage).filter((u: string | null): u is string => !!u),
      href: cgCategoryPage(c.slug),
    }));
  return { status: "ok", asOf: Date.now(), coins, categories };
}

/** CoinGecko's trending searches: 15 coins and up to 6 categories (no key needed). Never throws. */
export async function getTrendingSearches(): Promise<TrendingSearches> {
  try {
    return await trendingSearchCached();
  } catch {
    return { status: "unavailable", asOf: 0, coins: [], categories: [] };
  }
}

/* ======================================================================== Sector moves */

export type SectorRow = { id: string; name: string; marketCap: number; volume24h: number | null; change24h: number; top3: string[]; href: string };

export type SectorMoves = {
  status: "ok" | "unavailable";
  strongest: SectorRow[];
  weakest: SectorRow[];
  /** Categories that passed the size filters */
  considered: number;
};

/** Not sectors: portfolios, ecosystems, wrappers and lists. */
const NOT_SECTOR = /ecosystem|portfolio|stablecoin|wrapped|bridged|staking|tokenized|holdings|launchpad|made-in|index|etf|fan-token|alleged|binance-alpha|coinbase-50/i;
export const SECTOR_RULES = { minCapUsd: 1e9, minVolumeUsd: 50e6, shown: 6 } as const;

/**
 * The strongest and weakest CoinGecko categories by 24h market-cap change,
 * among those worth $1B+ with $50M+ of 24h volume (sorting all 783 by change
 * surfaces $7K "categories" up 1,000%). Shares the movers' category call.
 * Never throws.
 */
export async function getSectorMoves(): Promise<SectorMoves> {
  const moves = await getCategoryMoves();
  if (!moves) return { status: "unavailable", strongest: [], weakest: [], considered: 0 };
  const rows: SectorRow[] = moves
    .filter((m) => m.marketCap >= SECTOR_RULES.minCapUsd && (m.volume24h ?? 0) >= SECTOR_RULES.minVolumeUsd && !NOT_SECTOR.test(m.id))
    .map((m) => ({ id: m.id, name: m.name, marketCap: m.marketCap, volume24h: m.volume24h ?? null, change24h: m.change24h, top3: m.top3 ?? [], href: cgCategoryPage(m.id) }));
  const byChange = [...rows].sort((a, b) => b.change24h - a.change24h);
  const n = Math.min(SECTOR_RULES.shown, Math.floor(byChange.length / 2));
  return { status: "ok", strongest: byChange.slice(0, n), weakest: byChange.slice(-n).reverse(), considered: rows.length };
}

/* ======================================================================== Sentence of the day */

export type DaySentence = {
  kind: "insight" | "data";
  text: string;
  /** An insight's description (grey line under it); empty for the data sentence */
  detail: string;
  /** Who said it and when, in words: "CoinGecko insight about Bitcoin" or "Scope, from CoinGecko market data" */
  source: string;
  /** Posting time (insight) or data time (ms) */
  at: number;
  coin: CatalystCoin | null;
};

const pct = (v: number) => `${Math.abs(v).toFixed(1)}%`;
function usdShort(v: number): string {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  return `$${Math.round(v / 1e6)}M`;
}

/** The plain data sentence, from CoinGecko's figures only. Null when too little loaded. */
function dataSentence(o: MarketsOverview, movers: MoversData): string | null {
  const parts: string[] = [];
  const g = o.global;
  if (g.totalMarketCapUsd != null && g.marketCapChange24h != null) {
    const d = g.marketCapChange24h;
    parts.push(
      Math.abs(d) < 0.3
        ? `The crypto market is flat over 24 hours at ${usdShort(g.totalMarketCapUsd)}`
        : `The crypto market is ${d > 0 ? "up" : "down"} ${pct(d)} over 24 hours, at ${usdShort(g.totalMarketCapUsd)}`,
    );
  }
  const btc = movers.status === "ok" ? movers.majors.find((c) => c.id === "bitcoin") : undefined;
  const b = o.breadth;
  const tail: string[] = [];
  if (btc?.change24h != null) tail.push(Math.abs(btc.change24h) < 0.3 ? "Bitcoin is little changed" : `Bitcoin ${btc.change24h > 0 ? "rose" : "fell"} ${pct(btc.change24h)}`);
  if (b) tail.push(`${b.up} of the top ${b.total} coins rose`);
  if (!parts.length && !tail.length) return null;
  if (!parts.length) return `${tail.join(", and ")}.`.replace(/^./, (c) => c.toUpperCase());
  return tail.length ? `${parts[0]}. ${tail.join(", and ")}.` : `${parts[0]}.`;
}

/**
 * One honest sentence for the top of the page. The strongest recent
 * CoinGecko insight wins when its own words describe its coin's move and the
 * coin matters to the whole market (a top-10 coin moving 3%+, or any top-250
 * coin moving 5%+ on a quiet day); otherwise a sentence built from
 * CoinGecko's market figures. Attributed either way. Never throws.
 */
export async function getDaySentence(): Promise<DaySentence | null> {
  await io();
  const [overview, movers, catalysts] = await Promise.all([getMarketsOverview(), moversOnce(), catalystsOnce()]);
  const now = Math.floor(Date.now() / 1000);
  const marketMove = overview.global.marketCapChange24h;
  let best: { c: Catalyst; coin: CatalystCoin; score: number } | null = null;
  for (const c of catalysts.items) {
    if (c.kind !== "insight" || now - c.postedAt > 24 * 3600) continue;
    for (const coin of c.coins) {
      if (coin.change24h == null || coin.rank == null || coin.rank > 250) continue;
      if (!describesMove(c.title, coin.change24h, coin)) continue;
      const weight = coin.rank <= 10 ? 3 : coin.rank <= 50 ? 1.5 : 1;
      const score = Math.abs(coin.change24h) * weight;
      if (!best || score > best.score) best = { c, coin, score };
    }
  }
  const quiet = marketMove == null || Math.abs(marketMove) < 3;
  if (best && best.coin.change24h != null && ((best.coin.rank! <= 10 && Math.abs(best.coin.change24h) >= 3) || (quiet && Math.abs(best.coin.change24h) >= 5))) {
    return {
      kind: "insight",
      text: best.c.title.replace(/\s+/g, " ").trim(),
      detail: best.c.description,
      source: `CoinGecko insight about ${best.coin.name}`,
      at: best.c.postedAt * 1000,
      coin: best.coin,
    };
  }
  const text = dataSentence(overview, movers);
  if (!text) return null;
  return { kind: "data", text, detail: "", source: "Scope, from CoinGecko market data", at: overview.asOf || (movers.status === "ok" ? movers.asOf : Date.now()), coin: null };
}

/** Whether headlines and insights can load at all (an Analyst key is set). */
export const CATALYSTS_KEYED = HAS_PRO;
export const ANY_KEY = HAS_KEY;

/* ======================================================================== Why it moved */

export type WhyMovedRow = {
  coin: CatalystCoin;
  /** Where the coin came from: today's movers lists, the majors, the top 100, or CoinGecko trending searches */
  basis: "gainers" | "losers" | "majors" | "top" | "trending";
  /** Rank in its movers lane, or its trending position */
  basisRank: number | null;
  kind: "insight" | "headline";
  /** The insight's or headline's own words */
  text: string;
  /** An insight's one- or two-sentence description; empty for headlines */
  detail: string;
  /** "CoinGecko insight" or the outlet */
  source: string;
  /** Posting time, unix seconds; null when only the movers' meta line carries it */
  postedAt: number | null;
  /** The movers' own source line ("CoinDesk 14:02 UTC") when the row comes from the movers band */
  meta: string | null;
  /** A headline's article; null for an insight (the row links to the coin instead) */
  url: string | null;
};

export type WhyMoved = {
  status: HubStatus;
  asOf: number;
  rows: WhyMovedRow[];
  /** Coins checked: movers shown plus top-100 and trending coins with a 5%+ move */
  checked: number;
  failures: string[];
};

const WHY_MIN_MOVE = 5;
const WHY_WINDOW_H = 24;
const WHY_SHOWN = 8;

/**
 * The day's notable movers beyond the movers band, with the CoinGecko insight
 * or headline about each: top-100 and trending coins moving 5%+ in 24h with
 * an insight or headline from the last 24 hours whose words describe the move
 * the same way. Coins in the band (majors, gainers, losers) are left out,
 * since the band already prints each one's reason, so an insight is printed
 * once on the page. Sorted by the size of the move. Context posted around the
 * move, never a proven cause; the section says so. Needs an Analyst key.
 * Never throws.
 */
export async function getWhyMoved(): Promise<WhyMoved> {
  await io();
  if (!HAS_PRO) return { status: "needs-key", asOf: Date.now(), rows: [], checked: 0, failures: [] };
  const [movers, cat, trending] = await Promise.all([moversOnce(), catalystsOnce(), getTrendingSearches()]);
  const failures = [...cat.failures];
  if (movers.status !== "ok") failures.push("CoinGecko's movers lists didn't load");
  if (trending.status !== "ok") failures.push("CoinGecko's trending searches didn't load");
  if (cat.status !== "ok" && movers.status !== "ok") return { status: "unavailable", asOf: Date.now(), rows: [], checked: 0, failures };

  const rows: WhyMovedRow[] = [];
  const seen = new Set<string>();
  let checked = 0;

  // 1. The movers band's coins are left out: the band above prints each one's reason (and its insight or headline) already.
  if (movers.status === "ok") for (const r of [...movers.majors, ...movers.gainers, ...movers.losers]) seen.add(r.id);

  // 2. Top-100 and trending coins with a 5%+ move and an item from the last 24h whose words describe it.
  if (cat.status === "ok") {
    const now = Math.floor(Date.now() / 1000);
    const trendPos = new Map(trending.coins.map((c) => [c.id, c.position]));
    const best = new Map<string, { c: Catalyst; coin: CatalystCoin }>();
    for (const c of cat.items) {
      if (now - c.postedAt > WHY_WINDOW_H * 3600) continue;
      for (const coin of c.coins) {
        if (seen.has(coin.id) || coin.change24h == null || Math.abs(coin.change24h) < WHY_MIN_MOVE) continue;
        const inTop = coin.rank != null && coin.rank <= 100;
        if (!inTop && !trendPos.has(coin.id)) continue;
        if (!describesMove(c.title, coin.change24h, coin)) continue;
        const prev = best.get(coin.id);
        // An insight beats a headline; then the newer item.
        if (!prev || (prev.c.kind !== "insight" && c.kind === "insight") || (prev.c.kind === c.kind && c.postedAt > prev.c.postedAt)) best.set(coin.id, { c, coin });
      }
    }
    const candidates = new Set<string>();
    for (const c of cat.items) for (const coin of c.coins) if (coin.change24h != null && Math.abs(coin.change24h) >= WHY_MIN_MOVE) candidates.add(coin.id);
    checked += candidates.size;
    for (const { c, coin } of best.values()) {
      seen.add(coin.id);
      const inTop = coin.rank != null && coin.rank <= 100;
      rows.push({
        coin,
        basis: inTop ? "top" : "trending",
        basisRank: inTop ? coin.rank : (trendPos.get(coin.id) ?? null),
        kind: c.kind,
        text: c.title,
        detail: c.description,
        source: c.source,
        postedAt: c.postedAt,
        meta: null,
        url: c.url,
      });
    }
  }

  rows.sort((a, b) => Math.abs(b.coin.change24h ?? 0) - Math.abs(a.coin.change24h ?? 0));
  return { status: "ok", asOf: Date.now(), rows: rows.slice(0, WHY_SHOWN), checked, failures };
}
