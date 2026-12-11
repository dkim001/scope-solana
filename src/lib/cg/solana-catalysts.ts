/* eslint-disable @typescript-eslint/no-explicit-any -- raw CoinGecko payloads, normalized right here */
import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError, HAS_KEY } from "./client";
import { getMarketUniverse } from "./movers";

/**
 * Solana catalysts (v5.1, /): CoinGecko insights and news for Solana and its
 * biggest ecosystem coins, as one timeline and as the evidence behind the
 * "Why they moved" section. Insights carry no URL, so they link to the coin's
 * Scope page; headlines link out to the publisher. Each item keeps CoinGecko's
 * related_coin_ids so the movers analysis can tie it to a coin.
 *
 * Both endpoints need a CoinGecko key (Analyst), so without one the status is
 * "needs-key" and nothing is invented. Each coin's insight and news feeds are
 * cached on their own for 20 minutes (about 18 calls per refresh). Market
 * figures for the same coins (plus BTC, the market benchmark) come from the
 * Markets page's cached top-250 list where a coin is in it, else one
 * /coins/markets call, so each row shows the move "now, 24h" with the coin's
 * logo, never "since the news", and SOL reads the same as the top bar. Never throws.
 */

export type EcoCoin = { id: string; symbol: string; name: string; mint: string };

/** Solana and the ecosystem coins whose insights are read. Mints checked against GeckoTerminal, Dec 2026. */
export const SOLANA_ECOSYSTEM: EcoCoin[] = [
  { id: "solana", symbol: "SOL", name: "Solana", mint: "So11111111111111111111111111111111111111112" },
  { id: "pump-fun", symbol: "PUMP", name: "Pump.fun", mint: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn" },
  { id: "jupiter-exchange-solana", symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { id: "raydium", symbol: "RAY", name: "Raydium", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" },
  { id: "jito-governance-token", symbol: "JTO", name: "Jito", mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL" },
  { id: "bonk", symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { id: "dogwifcoin", symbol: "WIF", name: "dogwifhat", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { id: "official-trump", symbol: "TRUMP", name: "Official Trump", mint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN" },
  { id: "pudgy-penguins", symbol: "PENGU", name: "Pudgy Penguins", mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv" },
];

const BY_ID = new Map(SOLANA_ECOSYSTEM.map((c) => [c.id, c]));

export type SolCatalyst = {
  key: string;
  kind: "insight" | "headline";
  /** unix seconds */
  time: number;
  coin: EcoCoin;
  title: string;
  /** Insight body, when CoinGecko sends one */
  detail: string | null;
  /** Publisher URL for a headline; insights have none */
  url: string | null;
  /** "CoinGecko insight" or the publisher's name */
  source: string;
  /** CoinGecko's related_coin_ids for the item (empty when it sent none) */
  related: string[];
};

/** One coin's market figures from /coins/markets (every field null when CoinGecko sent none). */
export type CoinNow = {
  usd: number | null;
  change24h: number | null;
  change1h: number | null;
  change7d: number | null;
  image: string | null;
  high24h: number | null;
  low24h: number | null;
  marketCap: number | null;
  marketCapChange24h: number | null;
  volume24h: number | null;
  rank: number | null;
  ath: number | null;
  /** ms */
  athDate: number | null;
  /** ms, CoinGecko's last_updated */
  updated: number | null;
};

/** The market benchmark read alongside the ecosystem coins. */
export const BENCHMARK_ID = "bitcoin";

export type SolanaCatalysts = {
  status: "ok" | "needs-key" | "unavailable";
  asOf: number;
  items: SolCatalyst[];
  /** Feeds that didn't load (coin names) */
  failed: string[];
  /** Market figures by coin id (the ecosystem coins and BTC), from /coins/markets */
  now: Record<string, CoinNow>;
  /** Only items newer than this many hours are kept */
  maxAgeHours: number;
};

const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);
const FEED_LIFE = { stale: 600, revalidate: 1200, expire: 7200 } as const;
const SHORT = { stale: 30, revalidate: 60, expire: 300 } as const;
const MAX_AGE_H = 72;
/**
 * Items per feed: the same page size and parameters as the Markets movers'
 * per-coin reads (lib/cg/movers.ts), so SOL's and JTO's feeds are the same
 * CoinGecko request on both paths. Ten covers 72 hours for every coin read.
 */
const FEED_PER_PAGE = 10;

const related = (x: any): string[] => (Array.isArray(x?.related_coin_ids) ? x.related_coin_ids.map(String) : []);

function unixSeconds(iso: unknown): number {
  if (typeof iso === "number") return iso > 1e12 ? Math.floor(iso / 1000) : iso;
  if (typeof iso !== "string") return 0;
  const t = new Date(iso.replace(/(\.\d{3})\d+/, "$1")).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

type Feed = { status: "ok" | "needs-key"; items: SolCatalyst[] };

async function insightsFor(coinId: string): Promise<Feed> {
  "use cache";
  const coin = BY_ID.get(coinId);
  if (!coin) return { status: "ok", items: [] };
  let raw: any;
  try {
    raw = await cg.core("/insights", { coin_id: coinId, per_page: FEED_PER_PAGE });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: e instanceof CgError && (e.status === 401 || e.status === 403) ? "needs-key" : "ok", items: [] };
    }
    throw e;
  }
  cacheLife(FEED_LIFE);
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  return {
    status: "ok",
    items: list
      .map((x, i): SolCatalyst | null => {
        const title = String(x?.title ?? "").trim();
        const time = unixSeconds(x?.posted_at);
        if (!title || !time) return null;
        return {
          key: `i-${coinId}-${time}-${i}`,
          kind: "insight",
          time,
          coin,
          title,
          detail: x?.description ? String(x.description).trim() : null,
          url: null,
          source: "CoinGecko insight",
          related: related(x),
        };
      })
      .filter((x): x is SolCatalyst => x != null),
  };
}

async function newsFor(coinId: string): Promise<Feed> {
  "use cache";
  const coin = BY_ID.get(coinId);
  if (!coin) return { status: "ok", items: [] };
  let raw: any;
  try {
    raw = await cg.core("/news", { coin_id: coinId, language: "en", type: "news", per_page: FEED_PER_PAGE });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: e instanceof CgError && (e.status === 401 || e.status === 403) ? "needs-key" : "ok", items: [] };
    }
    throw e;
  }
  cacheLife(FEED_LIFE);
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  return {
    status: "ok",
    items: list
      .map((x, i): SolCatalyst | null => {
        const title = String(x?.title ?? "").trim();
        const url = typeof x?.url === "string" && /^https?:\/\//.test(x.url) ? x.url : null;
        const time = unixSeconds(x?.posted_at);
        if (!title || !time || !url) return null;
        return {
          key: `n-${coinId}-${time}-${i}`,
          kind: "headline",
          time,
          coin,
          title,
          detail: null,
          url,
          source: String(x?.source_name ?? x?.author ?? "News").trim() || "News",
          related: related(x),
        };
      })
      .filter((x): x is SolCatalyst => x != null),
  };
}

const fin = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const ms = (v: unknown): number | null => {
  if (typeof v !== "string") return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

async function ecosystemNow(): Promise<Record<string, CoinNow>> {
  "use cache";
  try {
    const raw = await cg.core<any[]>("/coins/markets", {
      vs_currency: "usd",
      ids: [...SOLANA_ECOSYSTEM.map((c) => c.id), BENCHMARK_ID].join(","),
      price_change_percentage: "1h,24h,7d",
      per_page: 20,
    });
    cacheLife({ stale: 60, revalidate: 120, expire: 1800 });
    const out: Record<string, CoinNow> = {};
    for (const r of Array.isArray(raw) ? raw : []) {
      if (!r?.id) continue;
      out[String(r.id)] = {
        usd: fin(r.current_price),
        change24h: fin(r.price_change_percentage_24h_in_currency) ?? fin(r.price_change_percentage_24h),
        change1h: fin(r.price_change_percentage_1h_in_currency),
        change7d: fin(r.price_change_percentage_7d_in_currency),
        image: typeof r.image === "string" && /^https?:\/\//.test(r.image) ? r.image : null,
        high24h: fin(r.high_24h),
        low24h: fin(r.low_24h),
        marketCap: fin(r.market_cap),
        marketCapChange24h: fin(r.market_cap_change_percentage_24h),
        volume24h: fin(r.total_volume),
        rank: fin(r.market_cap_rank),
        ath: fin(r.ath),
        athDate: ms(r.ath_date),
        updated: ms(r.last_updated),
      };
    }
    return out;
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return {};
    }
    throw e;
  }
}

/**
 * The ecosystem figures, with every coin in CoinGecko's top 250 read from the
 * Markets page's own cached list (getMarketUniverse, the same snapshot the
 * top bar, the status bar and Markets show), so SOL never reads two prices on
 * one screen. Coins outside the top 250, and the 24h range (which that list
 * doesn't carry), come from this file's own /coins/markets call. Never throws.
 */
async function ecosystemNowShared(): Promise<Record<string, CoinNow>> {
  const [own, shared] = await Promise.all([settle(ecosystemNow()), settle(getMarketUniverse())]);
  const out: Record<string, CoinNow> = own.ok ? { ...own.v } : {};
  if (!shared.ok || shared.v.status !== "ok") return out;
  const want = new Set([...SOLANA_ECOSYSTEM.map((c) => c.id), BENCHMARK_ID]);
  for (const c of shared.v.coins) {
    if (!want.has(c.id) || c.price == null) continue;
    const base = out[c.id];
    // The range must hold the shared price, so a low or high from the other read never sits on the wrong side of it.
    const low = base?.low24h != null ? Math.min(base.low24h, c.price) : null;
    const high = base?.high24h != null ? Math.max(base.high24h, c.price) : null;
    out[c.id] = {
      usd: c.price,
      change24h: c.change24h,
      change1h: c.change1h,
      change7d: c.change7d,
      image: c.image ?? base?.image ?? null,
      high24h: high,
      low24h: low,
      marketCap: c.marketCap,
      marketCapChange24h: c.marketCapChange24h,
      volume24h: c.volume24h,
      rank: c.rank,
      ath: c.ath,
      athDate: c.athDate,
      updated: shared.v.asOf,
    };
  }
  return out;
}

async function settle<T>(p: Promise<T>): Promise<{ ok: true; v: T } | { ok: false }> {
  try {
    return { ok: true, v: await p };
  } catch {
    return { ok: false };
  }
}

/** Newest first, last 72 hours, one row per title. */
export async function getSolanaCatalysts(): Promise<SolanaCatalysts> {
  const nowP = settle(ecosystemNowShared());
  if (!HAS_KEY) {
    const now = await nowP;
    return { status: "needs-key", asOf: 0, items: [], failed: [], now: now.ok ? now.v : {}, maxAgeHours: MAX_AGE_H };
  }
  const feeds = await Promise.all([...SOLANA_ECOSYSTEM.map((c) => settle(insightsFor(c.id))), ...SOLANA_ECOSYSTEM.map((c) => settle(newsFor(c.id)))]);
  const now = await nowP;
  const failed: string[] = [];
  let needsKey = 0;
  const all: SolCatalyst[] = [];
  feeds.forEach((f, i) => {
    const n = SOLANA_ECOSYSTEM.length;
    const label = i < n ? `${SOLANA_ECOSYSTEM[i].name} insights` : `${SOLANA_ECOSYSTEM[i - n].name} news`;
    if (!f.ok) {
      failed.push(label);
      return;
    }
    if (f.v.status === "needs-key") needsKey++;
    all.push(...f.v.items);
  });
  if (needsKey === feeds.length) return { status: "needs-key", asOf: 0, items: [], failed: [], now: now.ok ? now.v : {}, maxAgeHours: MAX_AGE_H };
  if (failed.length === feeds.length) return { status: "unavailable", asOf: 0, items: [], failed, now: now.ok ? now.v : {}, maxAgeHours: MAX_AGE_H };
  const newest = all.reduce((m, x) => Math.max(m, x.time), 0);
  // The cut is relative to the newest item read, so the page needs no clock of its own.
  const cutoff = newest - MAX_AGE_H * 3600;
  // One row per story: an insight and a headline about the same event (most of their words shared, within 12 hours)
  // keep the insight, which links to the coin.
  const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length >= 4));
  const kept: { x: SolCatalyst; w: Set<string> }[] = [];
  const ordered = all.filter((x) => x.time >= cutoff).sort((a, b) => (a.kind === b.kind ? b.time - a.time : a.kind === "insight" ? -1 : 1));
  for (const x of ordered) {
    const w = words(x.title);
    const dup = kept.some((k) => {
      if (Math.abs(k.x.time - x.time) > 12 * 3600) return false;
      let shared = 0;
      for (const t of w) if (k.w.has(t)) shared++;
      return shared / Math.max(1, Math.min(w.size, k.w.size)) >= 0.6;
    });
    if (!dup) kept.push({ x, w });
  }
  const items = kept.map((k) => k.x).sort((a, b) => b.time - a.time);
  return { status: "ok", asOf: newest * 1000, items, failed, now: now.ok ? now.v : {}, maxAgeHours: MAX_AGE_H };
}
