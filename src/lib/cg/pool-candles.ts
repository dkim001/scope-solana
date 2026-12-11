/**
 * Real 24h hourly candles for a Solana pool: the shared contract.
 * Owned by the solana-trending engineer (CoinGecko onchain OHLCV, cached,
 * status instead of throwing). Used by the trending table, the trenches heat
 * map and screening. Names and types are stable; new fields are optional.
 *
 * One call per pool: /networks/solana/pools/{pool}/ohlcv/hour with aggregate=1,
 * limit=25 and include_empty_intervals=true, which always answers 25 hourly
 * slots (24 closed hours plus the live hour). An hour without trades comes back
 * flat with zero volume (drawn as "no trades"). Flat empty slots before the
 * pool's first trade are dropped, so a pool under a day old shows "since
 * launch" and is never padded.
 *
 * Budget (research, Dec 2026): each pool is cached 20 minutes (stale 5, expire
 * 2h), so 50 table pools cost about 150 calls an hour at most. Keyless
 * (public GeckoTerminal, a tight rate limit) getPoolCandlesMany reads one pool
 * at a time, at most 10, and stops at the first 429.
 */
import "server-only";
import { cacheLife } from "next/cache";
import type { ScreenCandle } from "@/lib/analysis/screen";
import { cg, CgError, HAS_KEY } from "./client";

export type PoolCandles = {
  status: "ok" | "unavailable";
  /** Oldest first; `v` is the hour's USD volume (0 = no trades that hour) */
  candles: ScreenCandle[];
  asOf: number;
  /** Why the candles are missing: a rate limit, CoinGecko refusing the pool, or another failure */
  reason?: "rate-limited" | "refused" | "error";
};

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const LIFE = { stale: 300, revalidate: 1200, expire: 7200 } as const;
const SHORT = { stale: 60, revalidate: 120, expire: 600 } as const;

type RawOhlcv = { data?: { attributes?: { ohlcv_list?: number[][] } } };

function toCandles(list: number[][], now: number): ScreenCandle[] {
  const cutoff = now / 1000 - 25 * 3600;
  const rows = list
    .filter((r) => Array.isArray(r) && r.length >= 5 && r[0] >= cutoff)
    .map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v: Number.isFinite(v) ? v : undefined }))
    .filter((k) => [k.o, k.h, k.l, k.c].every((x) => Number.isFinite(x) && x > 0))
    .sort((a, b) => a.t - b.t);
  // Drop the empty slots before the first traded hour (a pool younger than the window).
  const first = rows.findIndex((k) => k.v == null || k.v > 0);
  return first < 0 ? [] : rows.slice(first);
}

async function candlesCached(pool: string, token: string): Promise<PoolCandles> {
  "use cache";
  const now = Date.now();
  let raw: RawOhlcv;
  try {
    raw = await cg.onchain<RawOhlcv>(`/networks/solana/pools/${pool}/ohlcv/hour`, {
      aggregate: 1,
      limit: 25,
      currency: "usd",
      token,
      include_empty_intervals: true,
    });
  } catch (e) {
    const status = e instanceof CgError ? e.status : null;
    if (status != null && [400, 401, 403, 404, 422].includes(status)) {
      cacheLife(SHORT);
      return { status: "unavailable", candles: [], asOf: now, reason: "refused" };
    }
    throw e; // transient (429, 5xx, timeout): never cached
  }
  const candles = toCandles(raw.data?.attributes?.ohlcv_list ?? [], now);
  cacheLife(candles.length ? LIFE : SHORT);
  return candles.length ? { status: "ok", candles, asOf: now } : { status: "unavailable", candles: [], asOf: now, reason: "error" };
}

/** HTTP status of a failure that may have lost its class crossing the cache boundary. */
function failureReason(e: unknown): PoolCandles["reason"] {
  const status = e && typeof e === "object" && "status" in e ? Number((e as { status: unknown }).status) : NaN;
  if (status === 429 || /CoinGecko 429/.test(e instanceof Error ? e.message : String(e))) return "rate-limited";
  return "error";
}

/**
 * The last 24 hours of hourly candles for one pool, plus the live hour.
 * `token` picks whose price the candles show: "base" (default), "quote" or a
 * mint address (pass the token's mint when it may be the quote side). Never throws.
 */
export async function getPoolCandles24h(pool: string, token: string = "base"): Promise<PoolCandles> {
  if (!SOLANA_ADDRESS.test(pool)) return { status: "unavailable", candles: [], asOf: 0, reason: "refused" };
  const side = token === "base" || token === "quote" || SOLANA_ADDRESS.test(token) ? token : "base";
  try {
    return await candlesCached(pool, side);
  } catch (e) {
    return { status: "unavailable", candles: [], asOf: 0, reason: failureReason(e) };
  }
}

/**
 * Candles for several pools, in the order given, with a concurrency limit
 * (6 with a key). Keyless: one at a time, the first `keylessMax` pools only
 * (default 10), stopping at the first rate limit; the rest come back
 * "unavailable" with reason "rate-limited" so screening marks them not checked.
 * Never throws.
 */
export async function getPoolCandlesMany(
  pools: { pool: string; token?: string }[],
  opts: { concurrency?: number; keylessMax?: number } = {},
): Promise<Map<string, PoolCandles>> {
  const out = new Map<string, PoolCandles>();
  const skipped: PoolCandles = { status: "unavailable", candles: [], asOf: 0, reason: "rate-limited" };
  const unique = pools.filter((p, i) => pools.findIndex((q) => q.pool === p.pool) === i);
  if (!HAS_KEY) {
    const max = opts.keylessMax ?? 10;
    let stopped = false;
    for (const [i, p] of unique.entries()) {
      if (stopped || i >= max) {
        out.set(p.pool, skipped);
        continue;
      }
      const r = await getPoolCandles24h(p.pool, p.token);
      out.set(p.pool, r);
      if (r.reason === "rate-limited") stopped = true;
    }
    return out;
  }
  const limit = Math.max(1, Math.min(10, opts.concurrency ?? 6));
  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      const p = unique[next++];
      out.set(p.pool, await getPoolCandles24h(p.pool, p.token));
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, unique.length) }, worker));
  return new Map(unique.map((p) => [p.pool, out.get(p.pool) ?? skipped]));
}
