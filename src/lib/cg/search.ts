/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payload, normalized below */
import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError } from "./client";
import { isMaskedName, safeLabel } from "@/lib/display-name";

export type SearchHit = {
  address: string;
  name: string;
  symbol: string;
  image: string | null;
  priceUsd: number | null;
  marketCap: number | null;
  change24h: number | null;
  liquidityUsd: number;
  volume24h: number;
};

const num = (v: unknown) => {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? null : n;
};

/**
 * Token search for the command bar. GeckoTerminal searches pools, so we fold
 * pools into one row per base token and rank by liquidity, which keeps
 * copycat tokens with no real market below the real one.
 */
export async function searchTokens(query: string): Promise<SearchHit[]> {
  "use cache";
  cacheLife("minutes");
  const q = query.trim().slice(0, 64);
  if (q.length < 2) return [];
  let raw: { data: any[]; included?: any[] };
  try {
    raw = await cg.onchain(`/search/pools`, { query: q, network: "solana", include: "base_token" });
  } catch (e) {
    if (e instanceof CgError && e.status < 500 && e.status !== 429) return [];
    throw e;
  }
  const tokens = new Map((raw.included ?? []).filter((i) => i.type === "token").map((i) => [i.id, i.attributes]));
  const byToken = new Map<string, SearchHit>();
  for (const p of raw.data ?? []) {
    const a = p.attributes ?? {};
    const baseId: string = p.relationships?.base_token?.data?.id ?? "";
    const t = tokens.get(baseId);
    const address = baseId.replace(/^solana_/, "");
    if (!address) continue;
    const liq = num(a.reserve_in_usd) ?? 0;
    const vol = num(a.volume_usd?.h24) ?? 0;
    const prev = byToken.get(address);
    if (prev) {
      prev.liquidityUsd += liq;
      prev.volume24h += vol;
      continue;
    }
    byToken.set(address, {
      address,
      name: safeLabel(t?.name ?? String(a.name ?? "").split(" / ")[0], address, t?.symbol),
      symbol: isMaskedName(t?.name, t?.symbol) ? "" : t?.symbol ?? "",
      image: isMaskedName(t?.name, t?.symbol) ? null : t?.image_url && t.image_url !== "missing.png" ? t.image_url : null,
      priceUsd: num(a.base_token_price_usd),
      marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      change24h: num(a.price_change_percentage?.h24),
      liquidityUsd: liq,
      volume24h: vol,
    });
  }
  return [...byToken.values()].sort((x, y) => y.liquidityUsd - x.liquidityUsd).slice(0, 8);
}
