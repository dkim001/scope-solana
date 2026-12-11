import { buildRead } from "../analysis/read";
import { buildRisk } from "../analysis/risk";
import { duration, fmtUsd } from "../format";
import type { TokenReport } from "../report";
import type { Catalyst } from "../types";
import type { TokenView, TwinFacts } from "./twin";

/**
 * The pure half of lib/share/listed: a report re-stated on a listed coin's
 * market cap (wrapped SOL on SOL's). No fetch, so it can be checked offline.
 */

/** The listed coin's CoinGecko figures */
export type CoinFigures = { marketCap: number; price: number };

const UNIT: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 };

/** Rescales "$915M MC" style cap levels written with the old supply basis. */
export function rescaleCaps(text: string, k: number): string {
  return text.replace(/\$(\d+(?:\.\d+)?)([KMB]) (MC|FDV)\b/g, (_, n: string, u: string) => `${fmtUsd(Number(n) * UNIT[u] * k)} MC`);
}

function patchCatalysts(list: Catalyst[], k: number): Catalyst[] {
  if (!Number.isFinite(k) || k <= 0 || Math.abs(k - 1) < 1e-6) return list;
  return list.map((c) => ({ ...c, detail: rescaleCaps(c.detail, k), title: rescaleCaps(c.title, k), ...(c.phrase ? { phrase: rescaleCaps(c.phrase, k) } : {}) }));
}

/** The report with the listed coin's cap figures. Pure, so it is easy to check. */
export function applyTwin(r: TokenReport, coin: CoinFigures, facts: TwinFacts): TokenView {
  const marketCap = coin.marketCap;
  const levelSupply = marketCap / coin.price;
  const k = r.levelSupply && r.levelSupply > 0 ? levelSupply / r.levelSupply : 1;
  const catalysts = patchCatalysts(r.catalysts, k);
  const baseMain = r.mainPool?.baseIsToken ? r.mainPool : null;
  const poolAgeH = r.mainPool?.createdAt ? (r.generatedAt - new Date(r.mainPool.createdAt).getTime() / 1000) / 3600 : null;

  const read = buildRead({
    symbol: facts.name,
    change24h: r.change24h,
    changeWindowHours: r.changeWindowHours,
    marketCap,
    mcIsFdv: false,
    price: r.priceUsd,
    levelSupply,
    levelLabel: "MC",
    supply: r.supply,
    catalysts,
    // The benchmark is the coin itself: no "SOL moved -6% too" sentence.
    sol24h: null,
    buyers24h: baseMain ? baseMain.txns.h24.buyers : null,
    sellers24h: baseMain ? baseMain.txns.h24.sellers : null,
    flowWindowHours: poolAgeH != null && poolAgeH < 24 ? Math.max(0, poolAgeH) : 24,
    risk: r.risk,
    holders: r.holders,
    profile: r.profile,
    candleCount: r.candles.length,
    candlesFailed: r.coverage.degraded.includes("candles"),
    coverage: {
      whaleFrom: r.coverage.whaleFrom,
      whaleTo: r.coverage.whaleTo,
      whaleScope: r.coverage.whaleScope,
      liquidityChecked: r.coverage.liquidityChecked,
    },
    whaleMinUsd: r.whaleMinUsd,
    whaleNetUsd: r.whaleNetUsd,
    whaleNetWallets: new Set(r.whaleTrades.map((t) => t.wallet)).size,
    now: r.generatedAt,
  }).filter((s) => s.kind !== "market");

  // Safety rows that quote the cap (liquidity as a share of it), on the coin's cap.
  const risk = buildRisk({
    info: r.info,
    mint: r.mint,
    holders: r.rpcHolders,
    pools: r.pools,
    supply: r.supply,
    marketCap,
    mcIsFdv: false,
    now: r.generatedAt,
    concentration: r.concentration,
    liquidity: {
      usd: r.liquidityUsd,
      poolCount: r.liquidityPools,
      partial: r.liquidityPools != null && r.poolsTruncated,
      unconfirmed: r.liquidityUnconfirmed,
      volume24h: r.liquidityUnconfirmed ? r.pools.filter((p) => (p.reserveUsd ?? 0) > 0).reduce((s, p) => s + (p.volume.h24 ?? 0), 0) : null,
    },
  });
  // Age: the coin's history, not the oldest wrapped pool's.
  const since = facts.listedSince;
  if (since != null) {
    const ms = r.generatedAt * 1000 - since * 1000;
    const date = new Date(since * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    risk.checks = risk.checks.map((c) =>
      c.id === "age" ? { ...c, level: "ok", verdict: `${facts.name} has traded for ${duration(ms)}: CoinGecko's price history starts ${date}.`, value: duration(ms) } : c,
    );
  }

  return {
    ...r,
    marketCap,
    mcIsFdv: false,
    levelSupply,
    levelLabel: "MC",
    catalysts,
    read,
    risk,
    ageDays: since != null ? (r.generatedAt - since) / 86_400 : r.ageDays,
    twin: facts,
  };
}

