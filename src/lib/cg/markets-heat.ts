/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payloads; each is normalized into a typed object right here */
import "server-only";
import { cacheLife, io } from "next/cache";
import { cg, CgError, HAS_KEY } from "./client";
import { getMarketUniverse, shareInflight } from "./movers";
import { excludeWhy } from "../analysis/movers";
import type { MoverCoin, MoversProblem } from "../movers-types";

/**
 * The Markets heat map's data: CoinGecko's top coins by market cap with their
 * 1h, 24h, 7d, 30d and 1y changes, stablecoins, wrapped, bridged, staked and tokenized
 * assets left out, each placed in one sector from CoinGecko's category lists.
 *
 * Calls (each cached as long as its data allows):
 *   /coins/markets, top 250 by market cap, 1h/24h/7d    shared with the movers band (getMarketUniverse), two minutes
 *   /coins/markets?category=...  x4 exclusion lists     shared with the movers band, six hours each
 *   /coins/markets?category=...  x2 more exclusions     bridged and liquid restaking, six hours each
 *   /coins/markets?category=...  x14 sector lists       six hours each
 *   /coins/{id} for top coins in the Solana ecosystem   one day each
 *
 * With a key the lists load in parallel. Keyless they load one at a time and
 * no new uncached call starts after a rate limit, so a busy minute falls back
 * to name and price filters for the exclusions and to one ungrouped map, and
 * says so. Never throws to the page.
 */

const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);

export const HEAT_COUNT = 100;
/** Phones draw the biggest coins only, flat, so every tile can carry a label. */
export const HEAT_COUNT_PHONE = 30;

/**
 * CoinGecko's lists of things that aren't coins in their own right. The movers'
 * universe already brings stablecoins, wrapped-tokens, liquid-staking-tokens and
 * tokenized-products (one shared cache entry each); the map adds these three
 * (tokenized-stock reaches past the 250 coins tokenized-products returns).
 */
const EXTRA_EXCLUDE = ["bridged-tokens", "liquid-restaking-tokens"] as const;

/** Sector lists, in the order they are tried. "solana-ecosystem" only picks the coins worth a mint lookup. */
const SECTOR_CATEGORIES = [
  "meme-token",
  "centralized-exchange-token-cex",
  "privacy-coins",
  "layer-2",
  "layer-1",
  "smart-contract-platform",
  "artificial-intelligence",
  "decentralized-finance-defi",
  "real-world-assets-rwa",
  "oracle",
  "infrastructure",
  "depin",
  "payment-solutions",
  "solana-ecosystem",
] as const;
type SectorCategory = (typeof SECTOR_CATEGORIES)[number];

/** A sector with fewer coins than this merges into Other (Bitcoin excepted). */
const MIN_SECTOR = 3;

const WSOL = "So11111111111111111111111111111111111111112";
const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const SHORT = { stale: 30, revalidate: 30, expire: 300 } as const;
const LIST_LIFE = { stale: 3600, revalidate: 6 * 3600, expire: 2 * 86400 } as const;
const DETAIL_LIFE = { stale: 3600, revalidate: 24 * 3600, expire: 4 * 86400 } as const;

/** The windows the Markets map colours by (CoinGecko's /coins/markets price_change_percentage). */
export type HeatWindow = "1h" | "24h" | "7d" | "30d" | "1y";
export const HEAT_WINDOWS: HeatWindow[] = ["1h", "24h", "7d", "30d", "1y"];

/** HeatWindow here is a subset of the shared one in lib/treemap.ts, so its values pass straight to ui/heatmap. */
export type HeatCoin = {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  rank: number | null;
  price: number | null;
  marketCap: number;
  volume24h: number | null;
  change: Record<HeatWindow, number | null>;
  sector: string;
  /** Scope's token page for native Solana coins, CoinGecko otherwise */
  href: string;
  external: boolean;
  mint: string | null;
};

export type HeatSector = {
  name: string;
  count: number;
  cap: number;
  /** Market-cap-weighted change of the sector's coins on this map */
  change: Record<HeatWindow, number | null>;
};

export type MarketsHeat =
  | {
      status: "ok";
      asOf: number;
      coins: HeatCoin[];
      grouped: boolean;
      sectors: HeatSector[];
      /** Raw coins read before the cut, and how many of the raw top were left out */
      scanned: number;
      excludedInTop: number;
      excludedSample: string[];
      failures: string[];
      keyed: boolean;
    }
  | { status: "unavailable"; failure: string };

const cgPage = (id: string) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;

/* ---------- Cached calls ---------- */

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

/** A coin's native Solana mint (its asset platform is Solana), "" when it isn't native, null when it didn't load. */
async function nativeMintCached(id: string): Promise<string | null> {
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
  if (raw?.asset_platform_id !== "solana") return "";
  const mint = String(raw?.platforms?.solana ?? raw?.contract_address ?? "").trim();
  return SOLANA_MINT.test(mint) ? mint : "";
}

/* ---------- Pacing (keyless shares a few calls a minute with the whole app) ---------- */

const RETRY_MS = 120_000;
const retryAt = new Map<string, number>();
const okAt = new Map<string, number>();
type Outcome<T> = { value: T | null; kind: "ok" | "miss" | "gated" | "error" };

/** One lookup, paced; concurrent callers of the same key share the call in flight (shareInflight in ./movers). */
async function attempt<T>(key: string, run: () => Promise<T | null>): Promise<Outcome<T>> {
  const now = Date.now();
  if ((retryAt.get(key) ?? 0) > now) return { value: null, kind: "gated" };
  return shareInflight(`heat:attempt:${key}`, async (): Promise<Outcome<T>> => {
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

const isWarm = (key: string, revalidateSec: number) => Date.now() - (okAt.get(key) ?? -Infinity) < revalidateSec * 1000;

/** Keeps order. With a key, `limit` at a time; keyless one at a time, and no uncached call starts after a transient failure. */
async function runAll<T, R>(items: readonly T[], key: (item: T) => string, life: number, fn: (item: T) => Promise<R | null>, limit: number): Promise<(R | null)[]> {
  const out = new Array<R | null>(items.length).fill(null);
  let next = 0;
  let stopped = false;
  const lanes = HAS_KEY ? limit : 1;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      const k = key(items[i]);
      if (stopped && !isWarm(k, life)) continue;
      const o = await attempt(k, () => fn(items[i]));
      out[i] = o.value;
      if (o.kind === "error" && !HAS_KEY) stopped = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(lanes, items.length) }, worker));
  return out;
}

/* ---------- Sectors ---------- */

type Lists = Partial<Record<SectorCategory, ReadonlySet<string>>>;

/** First match wins (calibrated on live data; see the v5 heat map research, part C2). */
function sectorOf(id: string, L: Lists): string {
  const has = (c: SectorCategory) => !!L[c]?.has(id);
  if (id === "bitcoin") return "Bitcoin";
  if (has("meme-token")) return "Memes";
  if (has("centralized-exchange-token-cex")) return "Exchange tokens";
  if (has("privacy-coins")) return "Privacy";
  if (has("layer-2")) return "Layer 2";
  if (has("layer-1") || has("smart-contract-platform")) return has("payment-solutions") && !has("smart-contract-platform") ? "Payments" : "Layer 1";
  if (has("artificial-intelligence")) return "AI";
  if (has("decentralized-finance-defi")) return "DeFi";
  if (has("real-world-assets-rwa")) return "RWA";
  if (has("oracle") || has("infrastructure") || has("depin")) return "Infrastructure";
  if (has("payment-solutions")) return "Payments";
  return "Other";
}

function weighted(coins: HeatCoin[], w: HeatWindow): number | null {
  let cap = 0;
  let sum = 0;
  for (const c of coins) {
    const ch = c.change[w];
    if (ch == null) continue;
    cap += c.marketCap;
    sum += c.marketCap * ch;
  }
  return cap > 0 ? sum / cap : null;
}

/* ---------- The snapshot ---------- */

function problemText(p: MoversProblem): string {
  if (p.kind === "refused") return `CoinGecko refused the market list${p.status ? ` (${p.status})` : ""}`;
  if (p.kind === "empty") return "CoinGecko's market list came back empty";
  return `CoinGecko's market list didn't answer${p.status ? ` (${p.status})` : ""}`;
}

/**
 * Top 100 coins by market cap that are coins in their own right, with
 * sectors and links. Never throws: a failed market list is "unavailable"
 * with what failed, and a failed list or lookup is named in `failures`.
 */
export async function getMarketsHeat(): Promise<MarketsHeat> {
  // getMarketUniverse reads the clock for its pacing; during a prerender this leaves the map to stream.
  await io();
  // The top 250 and four exclusion lists come from the movers' cache entries, so / spends them once.
  const uni = await getMarketUniverse();
  if (uni.status !== "ok") return { status: "unavailable", failure: problemText(uni.problem) };

  const failures: string[] = [];

  // Exclusions first: they decide which coins are on the map at all.
  const extra = await runAll(EXTRA_EXCLUDE, (c) => `heat-list:${c}`, LIST_LIFE.revalidate, categoryIdsCached, 2);
  const extraFailed = EXTRA_EXCLUDE.filter((_, i) => extra[i] == null);
  const anyExtra = extra.some((l) => l != null);
  const listed = uni.listed || anyExtra ? new Set([...(uni.listed ?? []), ...extra.flatMap((l) => l ?? [])]) : null;
  if (!listed) {
    failures.push("CoinGecko's stablecoin, wrapped, bridged and staking lists didn't load; those coins were filtered by name and price instead");
  } else {
    failures.push(...uni.failures);
    if (extraFailed.length) failures.push(`CoinGecko's ${extraFailed.join(", ")} ${extraFailed.length > 1 ? "lists" : "list"} didn't load; those coins were filtered by name and price instead`);
  }

  const kept: MoverCoin[] = [];
  const left: string[] = [];
  let excludedInTop = 0;
  for (const c of uni.coins) {
    if (kept.length >= HEAT_COUNT) break;
    if (c.marketCap == null) continue;
    // The movers' filter, minus its volume floor (a top-100 coin stays on the map however quiet its day).
    const why = excludeWhy({ ...c, volume24h: Number.MAX_SAFE_INTEGER }, listed);
    if (why === "category" || why === "name" || why === "pegged") {
      if (c.rank != null && c.rank <= HEAT_COUNT) {
        excludedInTop++;
        if (left.length < 6) left.push(c.symbol);
      }
      continue;
    }
    kept.push(c);
  }
  if (!kept.length) return { status: "unavailable", failure: "CoinGecko's market list had no coin that passed the filters" };

  // Sectors, then the Solana-ecosystem list that picks which coins get a mint lookup.
  const secLists = await runAll(SECTOR_CATEGORIES, (c) => `heat-list:${c}`, LIST_LIFE.revalidate, categoryIdsCached, 6);
  const L: Lists = {};
  SECTOR_CATEGORIES.forEach((c, i) => {
    const l = secLists[i];
    if (l) L[c] = new Set(l);
  });
  const sectorMissing = SECTOR_CATEGORIES.filter((c, i) => c !== "solana-ecosystem" && secLists[i] == null);
  // Layer 1 and DeFi carry most of the map; without them the groups would mislead, so draw one group instead.
  const grouped = !!L["layer-1"] && !!L["smart-contract-platform"] && !!L["decentralized-finance-defi"] && sectorMissing.length <= 3;
  if (!grouped) failures.push("Sectors didn't load (CoinGecko categories); showing one group");
  else if (sectorMissing.length) failures.push(`CoinGecko's ${sectorMissing.join(", ")} lists didn't load; those coins may sit in a broader sector or Other`);

  const eco = L["solana-ecosystem"];
  const candidates = kept.filter((c) => c.id !== "solana" && eco?.has(c.id)).map((c) => c.id);
  const mints = await runAll(candidates, (id) => `heat-mint:${id}`, DETAIL_LIFE.revalidate, nativeMintCached, 6);
  const mintOf = new Map<string, string>();
  candidates.forEach((id, i) => {
    const m = mints[i];
    if (m) mintOf.set(id, m);
  });
  if (!eco) failures.push("CoinGecko's Solana ecosystem list didn't load; Solana coins link to CoinGecko instead of Scope");
  else {
    const missed = mints.filter((m) => m == null).length;
    if (missed) failures.push(`Solana mints for ${missed} of ${candidates.length} coins didn't load; those link to CoinGecko`);
  }

  let coins: HeatCoin[] = kept.map((c) => {
    const mint = c.id === "solana" ? WSOL : (mintOf.get(c.id) ?? null);
    return {
      id: c.id,
      symbol: c.symbol,
      name: c.name,
      image: c.image,
      rank: c.rank,
      price: c.price,
      marketCap: c.marketCap as number,
      volume24h: c.volume24h,
      change: { "1h": c.change1h, "24h": c.change24h, "7d": c.change7d, "30d": c.change30d ?? null, "1y": c.change1y ?? null },
      sector: grouped ? sectorOf(c.id, L) : "All coins",
      href: mint ? `/t/${mint}` : cgPage(c.id),
      external: !mint,
      mint,
    };
  });

  if (grouped) {
    const count = new Map<string, number>();
    for (const c of coins) count.set(c.sector, (count.get(c.sector) ?? 0) + 1);
    coins = coins.map((c) => (c.sector !== "Bitcoin" && (count.get(c.sector) ?? 0) < MIN_SECTOR ? { ...c, sector: "Other" } : c));
  }

  const bySector = new Map<string, HeatCoin[]>();
  for (const c of coins) bySector.set(c.sector, [...(bySector.get(c.sector) ?? []), c]);
  const sectors: HeatSector[] = [...bySector.entries()]
    .map(([name, cs]) => ({
      name,
      count: cs.length,
      cap: cs.reduce((s, c) => s + c.marketCap, 0),
      change: { "1h": weighted(cs, "1h"), "24h": weighted(cs, "24h"), "7d": weighted(cs, "7d"), "30d": weighted(cs, "30d"), "1y": weighted(cs, "1y") },
    }))
    .sort((a, b) => b.cap - a.cap);

  return {
    status: "ok",
    asOf: uni.asOf,
    coins,
    grouped,
    sectors,
    scanned: uni.coins.length,
    excludedInTop,
    excludedSample: left,
    failures,
    keyed: HAS_KEY,
  };
}
