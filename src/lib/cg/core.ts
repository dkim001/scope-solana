import "server-only";
import { cacheLife } from "next/cache";
import { cg, HAS_KEY } from "./client";
import { getOhlcv } from "./onchain";
import type { Candle } from "../types";

// Deep, stable SOL/USDC pool used for SOL context when no key is configured.
const SOL_USDC_POOL = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2";
const WSOL = "So11111111111111111111111111111111111111112";

/** Hourly SOL candles for the past `days` days, for market context. */
export async function getSolCandles(days = 7): Promise<Candle[]> {
  "use cache";
  cacheLife("minutes");
  if (HAS_KEY) {
    try {
      const raw = await cg.core<{ prices: [number, number][]; total_volumes: [number, number][] }>(
        "/coins/solana/market_chart",
        { vs_currency: "usd", days },
      );
      const out: Candle[] = [];
      for (let k = 0; k < raw.prices.length; k++) {
        const [ms, p] = raw.prices[k];
        const prev = k > 0 ? raw.prices[k - 1][1] : p;
        out.push({
          time: Math.floor(ms / 1000 / 3600) * 3600,
          open: prev,
          high: Math.max(prev, p),
          low: Math.min(prev, p),
          close: p,
          volume: raw.total_volumes[k]?.[1] ?? 0,
        });
      }
      // Dedupe by hour, keeping the last sample.
      const byHour = new Map(out.map((c) => [c.time, c]));
      return [...byHour.values()].sort((a, b) => a.time - b.time);
    } catch {
      // fall through to the pool
    }
  }
  // Ask for SOL's side explicitly so the series is SOL's USD price whichever side the pool lists it on.
  return getOhlcv({ kind: "pool", address: SOL_USDC_POOL, token: WSOL }, { timeframe: "hour", aggregate: 1, limit: days * 24 });
}

export type NewsItem = { title: string; url: string; source: string; postedAt: number; type: string };

export async function getCoinNews(coinId: string): Promise<NewsItem[]> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_KEY) return [];
  try {
    const raw = await cg.core<{ title: string; url: string; source_name: string; posted_at: string; type: string }[]>("/news", {
      coin_id: coinId,
      language: "en",
    });
    return (Array.isArray(raw) ? raw : []).slice(0, 10).map((n) => ({
      title: n.title,
      url: n.url,
      source: n.source_name,
      postedAt: Math.floor(new Date(n.posted_at).getTime() / 1000),
      type: n.type,
    }));
  } catch {
    return [];
  }
}
