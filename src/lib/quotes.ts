/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payloads, normalized right here */
import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError } from "@/lib/cg/client";
import { getGlobalMarket } from "@/lib/cg/hub";
import { getMarketUniverse } from "@/lib/cg/movers";
import { getTrendingPools } from "@/lib/cg/onchain";
import { getPoolCandles24h } from "@/lib/cg/pool-candles";
import { getHlPerps, perpFor } from "@/lib/hyperliquid";

/**
 * Quotes for the chrome: the top-bar watchlist (/api/quote), the palette's
 * CoinGecko coin search (/api/quote/search) and the status bar (/api/status).
 *
 * Two kinds of entry, keyed as strings so the client can store them:
 *  - "cg:<coingecko id>"  a CoinGecko coin: /coins/markets (price, 24h, cap,
 *    volume, image) and, for the popover chart, /coins/{id}/ohlc?days=1
 *    (30-minute candles), falling back to /coins/{id}/market_chart?days=1.
 *  - "sol:<mint>"         a Solana mint: CoinGecko onchain /tokens/multi with
 *    top pools (price, FDV or market cap, the top pool's 24h change) and, for
 *    the chart, that pool's 24 hourly candles (getPoolCandles24h, shared with
 *    the trending table's cache).
 *
 * Budget: one call per batch of coins and one per batch of mints, cached 45s;
 * charts only load when a popover opens (cached 2-5 minutes). Every loader
 * returns a status instead of throwing.
 */

export const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const COIN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const WSOL = "So11111111111111111111111111111111111111112";

export type QuoteKind = "coin" | "mint";
export type QuoteCandle = { t: number; o: number; h: number; l: number; c: number };

export type Quote = {
  key: string;
  kind: QuoteKind;
  id: string;
  name: string;
  symbol: string;
  image: string | null;
  price: number | null;
  change24h: number | null;
  cap: number | null;
  /** "mc" market cap, "fdv" fully diluted value (onchain tokens without a reported market cap) */
  capKind: "mc" | "fdv" | null;
  volume24h: number | null;
  /** Native Solana mint, when there is one (coins: from CoinGecko's platform list) */
  mint: string | null;
  /** CoinGecko market-cap rank (coins only) */
  rank: number | null;
  source: "CoinGecko" | "CoinGecko onchain";
  asOf: number;
};

export type QuoteChart = {
  status: "ok" | "unavailable";
  candles: QuoteCandle[];
  /** Line points when only a price series loaded (coins, market_chart fallback) */
  line: number[];
  /** "30-minute candles", "hourly candles" or "5-minute prices" */
  grain: string;
  asOf: number;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const isPermanent = (e: unknown) => e instanceof CgError && [400, 401, 403, 404, 422].includes(e.status);
const QUOTE_LIFE = { stale: 30, revalidate: 45, expire: 600 } as const;
const SHORT = { stale: 30, revalidate: 60, expire: 300 } as const;

export function parseKey(key: string): { kind: QuoteKind; id: string } | null {
  const m = /^(cg|sol):(.+)$/.exec(key.trim());
  if (!m) return null;
  if (m[1] === "cg" && COIN_ID.test(m[2])) return { kind: "coin", id: m[2] };
  if (m[1] === "sol" && MINT.test(m[2])) return { kind: "mint", id: m[2] };
  return null;
}

const keyOf = (kind: QuoteKind, id: string) => `${kind === "coin" ? "cg" : "sol"}:${id}`;

/* ---------- CoinGecko id -> native Solana mint ---------- */

/**
 * CoinGecko id -> mint for coins NATIVE to Solana (first platform "solana", or a
 * Pump.fun / LetsBonk mint), from /coins/list?include_platform=true. One ~4 MB
 * call kept for a day. Null when CoinGecko refused it. Throws on transient errors.
 */
async function nativeMintsCached(): Promise<Record<string, string> | null> {
  "use cache";
  try {
    const raw = await cg.core<{ id: string; platforms?: Record<string, string | null> }[]>("/coins/list", { include_platform: true });
    const out: Record<string, string> = { solana: WSOL };
    for (const c of Array.isArray(raw) ? raw : []) {
      const mint = c.platforms?.solana;
      if (!c.id || typeof mint !== "string" || !MINT.test(mint)) continue;
      const first = Object.keys(c.platforms ?? {}).find((k) => k !== "");
      if (first === "solana" || /(pump|bonk)$/.test(mint)) out[c.id] = mint;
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

async function nativeMints(): Promise<Record<string, string>> {
  try {
    return (await nativeMintsCached()) ?? { solana: WSOL };
  } catch {
    return { solana: WSOL };
  }
}

/* ---------- Coins ---------- */

async function coinMarketsCached(ids: string[]): Promise<Quote[]> {
  "use cache";
  const now = Date.now();
  let raw: any[];
  try {
    raw = await cg.core<any[]>("/coins/markets", {
      vs_currency: "usd",
      ids: ids.join(","),
      per_page: 250,
      price_change_percentage: "24h",
      sparkline: false,
    });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return [];
    }
    throw e;
  }
  cacheLife(QUOTE_LIFE);
  return (Array.isArray(raw) ? raw : []).map((c) => ({
    key: keyOf("coin", String(c.id)),
    kind: "coin" as const,
    id: String(c.id),
    name: String(c.name ?? c.id),
    symbol: String(c.symbol ?? "").toUpperCase(),
    image: typeof c.image === "string" && c.image.startsWith("https://") ? c.image.replace("/large/", "/small/") : null,
    price: num(c.current_price),
    change24h: num(c.price_change_percentage_24h_in_currency) ?? num(c.price_change_percentage_24h),
    cap: num(c.market_cap),
    capKind: num(c.market_cap) ? ("mc" as const) : null,
    volume24h: num(c.total_volume),
    mint: null,
    rank: num(c.market_cap_rank),
    source: "CoinGecko" as const,
    asOf: c.last_updated ? Date.parse(c.last_updated) || now : now,
  }));
}

/**
 * Quotes for CoinGecko coins, in the order given. Missing coins are left out. Never throws.
 * Coins in CoinGecko's top 250 are read from the Markets page's own cached list
 * (getMarketUniverse), so the watchlist, the status bar and the Markets heat map
 * and majors always show the same SOL, BTC and ETH figures; only coins outside
 * it cost a /coins/markets call.
 */
export async function getCoinQuotes(ids: string[]): Promise<Quote[]> {
  const clean = [...new Set(ids.filter((id) => COIN_ID.test(id)))].slice(0, 50);
  if (!clean.length) return [];
  const byId = new Map<string, Quote>();
  try {
    const u = await getMarketUniverse();
    if (u.status === "ok") {
      const want = new Set(clean);
      for (const c of u.coins) {
        if (!want.has(c.id)) continue;
        byId.set(c.id, {
          key: keyOf("coin", c.id),
          kind: "coin",
          id: c.id,
          name: c.name,
          symbol: c.symbol.toUpperCase(),
          image: c.image ? c.image.replace("/large/", "/small/") : null,
          price: c.price,
          change24h: c.change24h,
          cap: c.marketCap,
          capKind: c.marketCap != null ? "mc" : null,
          volume24h: c.volume24h,
          mint: c.solanaMint,
          rank: c.rank,
          source: "CoinGecko",
          asOf: u.asOf,
        });
      }
    }
  } catch {
    // fall through: every coin is fetched below
  }
  const rest = clean.filter((id) => !byId.has(id));
  if (rest.length) {
    try {
      const list = await coinMarketsCached([...rest].sort());
      const mints = await nativeMints();
      for (const q of list) byId.set(q.id, { ...q, mint: mints[q.id] ?? null });
    } catch {
      // those coins are left out
    }
  }
  return clean.map((id) => byId.get(id)).filter((q): q is Quote => q != null);
}

/* ---------- Solana mints ---------- */

type MintQuote = Quote & { pool: string | null; poolBase: boolean };

async function mintQuotesCached(mints: string[]): Promise<MintQuote[]> {
  "use cache";
  const now = Date.now();
  let raw: { data?: { attributes?: Record<string, any> }[]; included?: { id: string; attributes?: Record<string, any>; relationships?: Record<string, any> }[] };
  try {
    raw = await cg.onchain(`/networks/solana/tokens/multi/${mints.join(",")}`, { include: "top_pools" });
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return [];
    }
    throw e;
  }
  cacheLife(QUOTE_LIFE);
  const pools = raw.included ?? [];
  const out: MintQuote[] = [];
  for (const d of raw.data ?? []) {
    const a = d.attributes ?? {};
    const address = String(a.address ?? "");
    if (!MINT.test(address)) continue;
    const own = pools
      .filter((p) => p.relationships?.base_token?.data?.id === `solana_${address}`)
      .sort((x, y) => (num(y.attributes?.reserve_in_usd) ?? 0) - (num(x.attributes?.reserve_in_usd) ?? 0));
    const any = pools
      .filter((p) => p.relationships?.quote_token?.data?.id === `solana_${address}`)
      .sort((x, y) => (num(y.attributes?.reserve_in_usd) ?? 0) - (num(x.attributes?.reserve_in_usd) ?? 0));
    const top = own[0] ?? any[0] ?? null;
    const mc = num(a.market_cap_usd);
    const fdv = num(a.fdv_usd);
    out.push({
      key: keyOf("mint", address),
      kind: "mint",
      id: address,
      name: String(a.name ?? ""),
      symbol: String(a.symbol ?? ""),
      image: typeof a.image_url === "string" && a.image_url.startsWith("https://") && a.image_url !== "missing.png" ? a.image_url : null,
      price: num(a.price_usd),
      // A pool's change is its base token's change, so only a pool where this token is the base counts.
      change24h: own[0] ? num(own[0].attributes?.price_change_percentage?.h24) : null,
      cap: mc ?? fdv,
      capKind: mc != null ? "mc" : fdv != null ? "fdv" : null,
      volume24h: num(a.volume_usd?.h24),
      mint: address,
      rank: null,
      source: "CoinGecko onchain",
      asOf: now,
      pool: top ? String(top.attributes?.address ?? top.id.replace(/^solana_/, "")) : null,
      poolBase: !!own[0],
    });
  }
  return out;
}

async function getMintQuotesRaw(mints: string[]): Promise<MintQuote[]> {
  const clean = [...new Set(mints.filter((m) => MINT.test(m)))].slice(0, 30);
  if (!clean.length) return [];
  try {
    const list = await mintQuotesCached([...clean].sort());
    const byId = new Map(list.map((q) => [q.id, q]));
    return clean.map((m) => byId.get(m)).filter((q): q is MintQuote => q != null);
  } catch {
    return [];
  }
}

function stripPool(m: MintQuote): Quote {
  const { pool, poolBase, ...q } = m;
  void pool;
  void poolBase;
  return q;
}

/** Quotes for any mix of keys ("cg:bitcoin", "sol:<mint>"), in the order given. Never throws. */
export async function getQuotes(keys: string[]): Promise<{ quotes: Quote[]; missing: string[] }> {
  const parsed = keys.map(parseKey).filter((k): k is NonNullable<ReturnType<typeof parseKey>> => k != null).slice(0, 24);
  const coins = parsed.filter((k) => k.kind === "coin").map((k) => k.id);
  const mints = parsed.filter((k) => k.kind === "mint").map((k) => k.id);
  const [cq, mq] = await Promise.all([getCoinQuotes(coins), getMintQuotesRaw(mints)]);
  const byKey = new Map<string, Quote>([...cq.map((q) => [q.key, q] as const), ...mq.map((q) => [q.key, stripPool(q)] as const)]);
  const quotes: Quote[] = [];
  const missing: string[] = [];
  for (const k of parsed) {
    const key = keyOf(k.kind, k.id);
    const q = byKey.get(key);
    if (q) quotes.push(q);
    else missing.push(key);
  }
  return { quotes, missing };
}

/* ---------- Charts (popover only) ---------- */

async function coinOhlcCached(id: string): Promise<QuoteChart> {
  "use cache";
  const now = Date.now();
  try {
    const raw = await cg.core<number[][]>(`/coins/${id}/ohlc`, { vs_currency: "usd", days: 1 });
    const candles = (Array.isArray(raw) ? raw : [])
      .filter((r) => Array.isArray(r) && r.length >= 5)
      .map(([t, o, h, l, c]) => ({ t: Math.round(t / 1000), o, h, l, c }))
      .filter((k) => [k.o, k.h, k.l, k.c].every((v) => Number.isFinite(v) && v > 0))
      .sort((a, b) => a.t - b.t)
      .slice(-48);
    if (candles.length >= 3) {
      cacheLife({ stale: 60, revalidate: 300, expire: 1800 });
      return { status: "ok", candles, line: [], grain: "30-minute candles", asOf: now };
    }
  } catch (e) {
    if (!isPermanent(e)) throw e;
  }
  // Fallback: the 5-minute price series as a line.
  try {
    const raw = await cg.core<{ prices?: [number, number][] }>(`/coins/${id}/market_chart`, { vs_currency: "usd", days: 1 });
    const prices = (raw.prices ?? []).map((p) => p[1]).filter((v) => Number.isFinite(v) && v > 0);
    const step = Math.max(1, Math.floor(prices.length / 96));
    const line = prices.filter((_, i) => i % step === 0 || i === prices.length - 1);
    cacheLife({ stale: 60, revalidate: 300, expire: 1800 });
    return line.length >= 3
      ? { status: "ok", candles: [], line, grain: "5-minute prices", asOf: now }
      : { status: "unavailable", candles: [], line: [], grain: "", asOf: now };
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return { status: "unavailable", candles: [], line: [], grain: "", asOf: now };
    }
    throw e;
  }
}

/** One quote with its 24h chart, for the watchlist popover. Never throws. */
export async function getQuoteDetail(key: string): Promise<{ quote: Quote | null; chart: QuoteChart }> {
  const none: QuoteChart = { status: "unavailable", candles: [], line: [], grain: "", asOf: 0 };
  const k = parseKey(key);
  if (!k) return { quote: null, chart: none };
  if (k.kind === "coin") {
    const [quotes, chart] = await Promise.all([
      getCoinQuotes([k.id]),
      coinOhlcCached(k.id).catch(() => none),
    ]);
    return { quote: quotes[0] ?? null, chart };
  }
  const [mq] = await getMintQuotesRaw([k.id]);
  if (!mq) return { quote: null, chart: none };
  let chart = none;
  if (mq.pool) {
    const pc = await getPoolCandles24h(mq.pool, k.id);
    if (pc.status === "ok" && pc.candles.length >= 3) {
      chart = { status: "ok", candles: pc.candles.map(({ t, o, h, l, c }) => ({ t, o, h, l, c })), line: [], grain: "hourly candles", asOf: pc.asOf };
    }
  }
  return { quote: stripPool(mq), chart };
}

/* ---------- Coin search (palette and watchlist) ---------- */

export type CoinHit = {
  id: string;
  name: string;
  symbol: string;
  image: string | null;
  rank: number | null;
  price: number | null;
  change24h: number | null;
  cap: number | null;
  mint: string | null;
};

async function coinSearchCached(q: string): Promise<{ id: string; name: string; symbol: string; image: string | null; rank: number | null }[]> {
  "use cache";
  try {
    const raw = await cg.core<{ coins?: any[] }>("/search", { query: q });
    cacheLife("minutes");
    return (raw.coins ?? []).slice(0, 6).map((c) => ({
      id: String(c.id),
      name: String(c.name ?? c.id),
      symbol: String(c.symbol ?? "").toUpperCase(),
      image: typeof c.large === "string" && c.large.startsWith("https://") ? c.large.replace("/large/", "/small/") : typeof c.thumb === "string" ? c.thumb : null,
      rank: num(c.market_cap_rank),
    }));
  } catch (e) {
    if (isPermanent(e)) {
      cacheLife(SHORT);
      return [];
    }
    throw e;
  }
}

/** CoinGecko coins matching a query (any chain), with price, 24h and market cap. Throws when CoinGecko is unreachable. */
export async function searchCoins(query: string): Promise<CoinHit[]> {
  const q = query.trim().toLowerCase().slice(0, 64);
  if (q.length < 2) return [];
  const found = (await coinSearchCached(q)).filter((c) => COIN_ID.test(c.id));
  if (!found.length) return [];
  const quotes = new Map((await getCoinQuotes(found.map((c) => c.id))).map((x) => [x.id, x]));
  const mints = await nativeMints();
  return found.map((c) => {
    const x = quotes.get(c.id);
    return {
      id: c.id,
      name: c.name,
      symbol: c.symbol,
      image: x?.image ?? c.image,
      rank: c.rank,
      price: x?.price ?? null,
      change24h: x?.change24h ?? null,
      cap: x?.cap ?? null,
      mint: mints[c.id] ?? null,
    };
  });
}

/* ---------- Status bar ---------- */

export type StatusData = {
  asOf: number;
  majors: { id: string; symbol: string; image: string | null; price: number | null; change24h: number | null }[];
  global: {
    totalMarketCapUsd: number | null;
    marketCapChange24h: number | null;
    totalVolumeUsd: number | null;
    btcDominance: number | null;
    fearGreed: { value: number; label: string; key: string } | null;
  } | null;
  perps: { totalOiUsd: number; count: number; solFundingApr: number | null; solOiUsd: number | null; asOf: number } | null;
  trending: { up: number; down: number; total: number } | null;
};

/** Everything the status bar can show, from cached loaders. Never throws; a part that failed is null. */
export async function getStatusData(): Promise<StatusData> {
  const [majors, g, hl, pools] = await Promise.all([
    getCoinQuotes(["solana", "bitcoin", "ethereum"]),
    getGlobalMarket().catch(() => null),
    getHlPerps().catch(() => null),
    getTrendingPools("24h").catch(() => null),
  ]);
  const sol = hl && hl.status === "ok" ? perpFor(hl.perps, "SOL") : null;
  let trending: StatusData["trending"] = null;
  if (pools && pools.length) {
    const seen = new Set<string>();
    let up = 0;
    let down = 0;
    let total = 0;
    for (const p of pools) {
      if (seen.has(p.token.address)) continue;
      seen.add(p.token.address);
      const c = p.baseIsToken ? p.change.h24 : null;
      if (c == null) continue;
      total++;
      if (c >= 0.05) up++;
      else if (c <= -0.05) down++;
    }
    trending = total ? { up, down, total } : null;
  }
  return {
    asOf: Date.now(),
    majors: majors.map((q) => ({ id: q.id, symbol: q.symbol, image: q.image, price: q.price, change24h: q.change24h })),
    global:
      g && g.status === "ok"
        ? {
            totalMarketCapUsd: g.totalMarketCapUsd,
            marketCapChange24h: g.marketCapChange24h,
            totalVolumeUsd: g.totalVolumeUsd,
            btcDominance: g.btcDominance,
            fearGreed: g.fearGreed ? { value: g.fearGreed.value, label: g.fearGreed.label, key: g.fearGreed.key } : null,
          }
        : null,
    perps:
      hl && hl.status === "ok" && hl.perps.length
        ? {
            totalOiUsd: hl.perps.reduce((s, p) => s + p.openInterestUsd, 0),
            count: hl.perps.length,
            solFundingApr: sol ? sol.fundingApr : null,
            solOiUsd: sol ? sol.openInterestUsd : null,
            asOf: hl.asOf,
          }
        : null,
    trending,
  };
}
