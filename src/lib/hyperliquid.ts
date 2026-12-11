import "server-only";
import { cacheLife } from "next/cache";

/**
 * Perpetual futures data from Hyperliquid's public info API (no key, one POST
 * for every listed perp). Used for perps context next to CoinGecko's spot
 * data: funding, open interest and 24h volume. Shown as "Perps data from
 * Hyperliquid"; never mixed into CoinGecko figures.
 *
 * Funding on Hyperliquid is paid every hour; `fundingApr` annualises the
 * current hourly rate (x 24 x 365) and is a snapshot, not a forecast. Open
 * interest comes in contracts and is converted to USD at the mark price.
 * Coins quoted per 1,000 units carry a "k" prefix (kBONK, kPEPE); `perUnit`
 * says how many tokens one contract price covers.
 */

export type HlPerp = {
  coin: string;
  /** Underlying token symbol, without the k prefix */
  symbol: string;
  /** Tokens per quoted price: 1000 for kBONK, else 1 */
  perUnit: number;
  markPx: number;
  /** % change of the mark against the price 24h ago */
  change24h: number | null;
  fundingHourly: number;
  fundingApr: number;
  openInterestUsd: number;
  volume24hUsd: number;
  maxLeverage: number;
};

export type HlPerps = { status: "ok" | "unavailable"; asOf: number; perps: HlPerp[] };

const URL = "https://api.hyperliquid.xyz/info";

type Meta = { universe: { name: string; maxLeverage?: number; isDelisted?: boolean }[] };
type Ctx = { funding?: string; openInterest?: string; prevDayPx?: string; dayNtlVlm?: string; markPx?: string };

const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

async function fetchPerps(): Promise<HlPerps> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const res = await fetch(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`Hyperliquid ${res.status}`);
  const [meta, ctxs] = (await res.json()) as [Meta, Ctx[]];
  const perps: HlPerp[] = [];
  meta.universe.forEach((a, i) => {
    const c = ctxs[i];
    if (!c || a.isDelisted) return;
    const mark = num(c.markPx);
    const funding = num(c.funding);
    const oi = num(c.openInterest);
    if (mark == null || mark <= 0 || funding == null || oi == null) return;
    const prev = num(c.prevDayPx);
    const k = /^k[A-Z0-9]/.test(a.name);
    perps.push({
      coin: a.name,
      symbol: k ? a.name.slice(1) : a.name,
      perUnit: k ? 1000 : 1,
      markPx: mark,
      change24h: prev && prev > 0 ? (mark / prev - 1) * 100 : null,
      fundingHourly: funding,
      fundingApr: funding * 24 * 365 * 100,
      openInterestUsd: oi * mark,
      volume24hUsd: num(c.dayNtlVlm) ?? 0,
      maxLeverage: a.maxLeverage ?? 0,
    });
  });
  perps.sort((x, y) => y.openInterestUsd - x.openInterestUsd);
  return { status: "ok", asOf: Date.now(), perps };
}

/** Every listed Hyperliquid perp, largest open interest first. Never throws. */
export async function getHlPerps(): Promise<HlPerps> {
  try {
    return await fetchPerps();
  } catch {
    return { status: "unavailable", asOf: 0, perps: [] };
  }
}

/** The perp for a token symbol (exact, or its k-prefixed 1,000-unit contract). */
export function perpFor(perps: HlPerp[], symbol: string | null | undefined): HlPerp | null {
  if (!symbol) return null;
  const s = symbol.trim().toUpperCase();
  if (!s) return null;
  return perps.find((p) => p.symbol.toUpperCase() === s) ?? null;
}

/** Funding wording that says who pays, so the number needs no jargon. */
export function fundingWords(apr: number): string {
  if (Math.abs(apr) < 0.5) return "Funding flat";
  return apr > 0 ? "Longs pay shorts" : "Shorts pay longs";
}

export const HL_SOURCE = { name: "Hyperliquid", url: "https://app.hyperliquid.xyz/trade" };
