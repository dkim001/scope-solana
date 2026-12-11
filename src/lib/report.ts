import { isMaskedName, safeLabel } from "@/lib/display-name";
import "server-only";
import { cacheLife, io } from "next/cache";
import {
  capabilities,
  getHoldersChart,
  getLiquidityEvents,
  getOhlcv,
  getTokenInfo,
  getTokenMarket,
  getTokenPools,
  getTopHolders,
  getTrendingPools,
  getWhaleTradeWindow,
  LIQUIDITY_PAGE,
  type LiquidityEvent,
  type OhlcvSpec,
  type Pool,
  type TokenInfo,
  type TokenMarket,
  type TopHolder,
  type Trade,
} from "./cg/onchain";
import { getSolCandles } from "./cg/core";
import { classifyOwners, getLargestHolders, getMintFacts, HAS_RPC, type Holder, type MintFacts, type OwnerClass } from "./solana/rpc";
import { detectCatalysts } from "./analysis/catalysts";
import { buildRisk, isPlausiblePool, pickConcentration, type Concentration, type RiskSnapshot } from "./analysis/risk";
import { analyzeHolders, exitDrop, type HolderAnalysis } from "./analysis/holders";
import { volumeProfile, type VolumeProfile } from "./analysis/volume-profile";
import { buildRead, type ReadSentence } from "./analysis/read";
import type { Candle, Catalyst } from "./types";
import { isOffCurveAddress, address as toAddress } from "@solana/kit";

export type ReportCoverage = {
  /** Hourly candles loaded for the 7-day chart */
  candleCount: number;
  /** unix seconds: the span the large-trade data fully covers; null when not fetched or failed */
  whaleFrom: number | null;
  whaleTo: number | null;
  /** "all" when large trades come from every pool, "main" when only the main pool was read */
  whaleScope: "all" | "main" | null;
  /** True when liquidity adds and removals were read for the pools holding the liquidity, over the chart window */
  liquidityChecked: boolean;
  /**
   * Fetches that failed (rate limits, timeouts, 5xx): "info", "market", "pools",
   * "mint", "rpcHolders", "holderKinds", "holders", "holdersChart", "trending",
   * "sol", "candles", "whales", "liquidity", "zones". Empty when everything loaded.
   */
  degraded: string[];
};

export type TokenReport = {
  address: string;
  generatedAt: number;
  info: TokenInfo | null;
  market: TokenMarket | null;
  name: string;
  symbol: string;
  image: string | null;
  priceUsd: number | null;
  marketCap: number | null;
  /** True when marketCap is an FDV: CoinGecko has no verified circulating supply, or only an FDV loaded */
  mcIsFdv: boolean;
  /** Total supply. Only for "% of supply" math. */
  supply: number | null;
  /** Multiply a USD price by this for every cap level ("MC" or "FDV"): circulating supply when CoinGecko verifies a market cap, else total supply */
  levelSupply: number | null;
  /** Label for cap levels and the chart's cap axis */
  levelLabel: "MC" | "FDV";
  change24h: number | null;
  /** Hours change24h really covers: 24, or less when the main pool is younger than a day and no older history exists */
  changeWindowHours: number;
  volume24h: number | null;
  /** One liquidity figure for the header, the risk sheet and the Exit check */
  liquidityUsd: number;
  /** Pools summed into liquidityUsd; null when it is CoinGecko's all-pool total */
  liquidityPools: number | null;
  /**
   * True when every pool summed into liquidityUsd failed the plausibility check
   * (a reserve of $1M or more that barely trades), so liquidityUsd is only what
   * the pools report. No impact or Exit figure is computed from it.
   */
  liquidityUnconfirmed: boolean;
  /** True when the pools list was cut off at its page size, so more pools likely exist */
  poolsTruncated: boolean;
  pools: Pool[];
  mainPool: Pool | null;
  candles: Candle[];
  interval: number;
  catalysts: Catalyst[];
  read: ReadSentence[];
  risk: RiskSnapshot;
  holders: HolderAnalysis | null;
  topHolders: TopHolder[] | null;
  rpcHolders: Holder[] | null;
  mint: MintFacts | null;
  profile: VolumeProfile | null;
  /** The largest-wallets figure behind the risk row and the Exit check (risk.concentration too) */
  concentration: Concentration | null;
  /** Exit check: the concentration's wallets (count of them, top10Pct of supply) selling into liquidityUsd at once */
  exit: { top10Drop: number | null; top10Pct: number | null; count: number | null };
  sol24h: number | null;
  trendingRank: number | null;
  ageDays: number | null;
  /** Trades over whaleMinUsd between coverage.whaleFrom and coverage.whaleTo, newest first */
  whaleTrades: Trade[];
  whaleMinUsd: number;
  /** Net USD (buys minus sells) of whaleTrades: the whole span coverage.whaleFrom..whaleTo, up to 7 days on the Analyst plan */
  whaleNetUsd: number | null;
  coverage: ReportCoverage;
  caps: { pro: boolean; key: boolean; rpc: boolean };
};

const LIQ_EVENT_DEXES = new Set(["pumpswap", "meteora-damm-v2"]);
/** Page size of /tokens/{address}/pools */
const POOL_PAGE = 20;
const HOURLY: OhlcvSpec = { timeframe: "hour", aggregate: 1, limit: 168 };
const FOUR_HOURLY: OhlcvSpec = { timeframe: "hour", aggregate: 4, limit: 180 };

/** Pool names read "BONK / SOL 0.25%"; return one side without the fee tier. */
function poolSide(p: Pool | null): string | null {
  if (!p) return null;
  const side = p.name.split(" / ")[p.baseIsToken ? 0 : 1];
  const clean = side?.replace(/\s+\d+(\.\d+)?%$/, "").trim();
  return clean || null;
}

/** A program-derived (off-curve) address: a pool, a program's vault, a multisig or a treasury, never a plain key. */
function isPda(a: string): boolean {
  try {
    return isOffCurveAddress(toAddress(a));
  } catch {
    return false;
  }
}

/** The token's own most-traded pool. Pools that only quote it, or that can't be real, come last. */
function pickMainPool(pools: Pool[]): Pool | null {
  const rank = (list: Pool[]) =>
    [...list].sort((a, b) => (b.volume.h24 ?? 0) - (a.volume.h24 ?? 0) || (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0] ?? null;
  const own = pools.filter((p) => p.baseIsToken);
  return rank(own.filter(isPlausiblePool)) ?? rank(own) ?? rank(pools.filter(isPlausiblePool)) ?? rank(pools);
}

/** Change over the last 24 hours from candles, when they reach that far back. */
function changeFromCandles(candles: Candle[], interval: number, now: number): number | null {
  const last = candles.at(-1);
  if (!last || !(last.close > 0)) return null;
  const t0 = now - 24 * 3600;
  const ref = [...candles].reverse().find((c) => c.time <= t0);
  if (!ref || ref.time < t0 - 2 * interval || !(ref.close > 0)) return null;
  return (last.close / ref.close - 1) * 100;
}

/**
 * null means CoinGecko has no market data for the address. "unavailable" means
 * every lookup that could have found it failed (rate limit, 5xx, timeout), so
 * the page must not claim the token doesn't exist.
 */
export async function getTokenReport(address: string): Promise<TokenReport | "unavailable" | null> {
  await io(); // the report is request-time data; keep it out of the static shell
  const now = Math.floor(Date.now() / 1000);
  const degraded: string[] = [];

  // A fetch that throws is a transient failure (rate limit, 5xx, timeout). Record
  // it so the page can say so and the cache retries soon, instead of passing the
  // fallback off as real emptiness.
  async function attempt<T>(name: string, p: Promise<T>, fallback: T): Promise<T> {
    try {
      return await p;
    } catch (e) {
      console.warn("[report]", name, (e as Error).message);
      if (!degraded.includes(name)) degraded.push(name);
      return fallback;
    }
  }

  const [info, market, pools, mint, rpcHolders, topHolders, holdersChart, trending, solCandles] = await Promise.all([
    attempt("info", getTokenInfo(address), null),
    attempt("market", getTokenMarket(address), null),
    attempt("pools", getTokenPools(address), [] as Pool[]),
    attempt("mint", getMintFacts(address), null),
    attempt("rpcHolders", getLargestHolders(address), null),
    attempt("holders", getTopHolders(address), null),
    attempt("holdersChart", getHoldersChart(address, "7"), null),
    attempt("trending", getTrendingPools("24h"), []),
    attempt("sol", getSolCandles(7), [] as Candle[]),
  ]);

  if (!info && !market && pools.length === 0) {
    return ["info", "market", "pools"].every((n) => degraded.includes(n)) ? "unavailable" : null;
  }

  const mainPool = pickMainPool(pools);
  const ownPools = pools.filter((p) => p.baseIsToken);
  // let: replaced by the main pool's price below when CoinGecko's token-level
  // series has stopped updating (seen on wrapped SOL), so the header isn't stale.
  let priceUsd = market?.priceUsd ?? mainPool?.priceUsd ?? null;
  const supply = market?.supply ?? (mint ? mint.supply : null);

  // Market cap. A pool's fdv/market cap fields describe its base token, so they
  // are only used when this token is the base.
  const baseMain = mainPool?.baseIsToken ? mainPool : null;
  const mcReal = market ? market.marketCapUsd : (baseMain?.marketCapUsd ?? null);
  const mcPrice = market ? market.priceUsd : (baseMain?.priceUsd ?? null);
  const fdv = market?.fdvUsd ?? baseMain?.fdvUsd ?? (priceUsd && supply ? priceUsd * supply : null);
  const marketCap = mcReal ?? fdv;
  const mcIsFdv = mcReal == null && marketCap != null;
  // Cap levels use the same supply basis as the header's market cap.
  const circulating = mcReal != null && mcPrice != null && mcPrice > 0 ? mcReal / mcPrice : null;
  const levelSupply = circulating ?? supply;
  const levelLabel: "MC" | "FDV" = circulating != null ? "MC" : "FDV";

  // Liquidity: the token's own pools that pass a sanity check. A token that is
  // only ever the quote side (USDC-like) counts the pools that quote it. When
  // every pool fails the check (a big reserve that barely trades), the pools'
  // own figure is kept but marked unconfirmed rather than reported as zero:
  // a quiet pool can be real, and a spoofed one can't be told apart from it.
  const candidatePools = ownPools.length ? ownPools : pools;
  const plausiblePools = candidatePools.filter(isPlausiblePool);
  const liquidityUnconfirmed = plausiblePools.length === 0 && candidatePools.some((p) => (p.reserveUsd ?? 0) > 0);
  const counted = liquidityUnconfirmed ? candidatePools.filter((p) => (p.reserveUsd ?? 0) > 0) : plausiblePools;
  const pooledUsd = counted.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
  const poolsTruncated = pools.length >= POOL_PAGE;
  let liquidityUsd = pooledUsd;
  let liquidityPools: number | null = counted.length;
  const total = market?.reserveUsd ?? null;
  if (total != null && pooledUsd > 0 && total >= pooledUsd && total <= pooledUsd * 3) {
    // CoinGecko's all-pool total also counts pools past the first page; trust it when it agrees with the checked pools.
    liquidityUsd = total;
    liquidityPools = null;
  } else if (pools.length === 0 && degraded.includes("pools") && total != null && total > 0 && (fdv == null || total <= 2 * fdv)) {
    liquidityUsd = total;
    liquidityPools = null;
  }

  const whaleMinUsd = Math.round(Math.min(50_000, Math.max(1_500, (marketCap ?? 0) * 0.0005)));

  // Hourly candles for the chart and the move detector. Pool candles ask for this
  // token's side, because in many pools it is the quote.
  let tokenSeriesStale = false;
  async function loadCandles(spec: OhlcvSpec, name: string): Promise<Candle[]> {
    let failed = false;
    if (capabilities.pro) {
      try {
        const c = await getOhlcv({ kind: "token", address }, spec);
        // CoinGecko's token-level series can stop updating while its pools keep
        // trading. When it is more than three candles behind, try the main pool.
        const step = (spec.timeframe === "day" ? 86_400 : spec.timeframe === "hour" ? 3600 : 60) * spec.aggregate;
        const lastT = c.at(-1)?.time ?? 0;
        if (c.length && mainPool && lastT < now - 3 * step) {
          const p = await getOhlcv({ kind: "pool", address: mainPool.address, token: address }, spec).catch(() => [] as Candle[]);
          if ((p.at(-1)?.time ?? 0) > lastT) {
            tokenSeriesStale = true;
            return p;
          }
        }
        if (c.length) return c;
      } catch (e) {
        console.warn("[report]", name, "token", (e as Error).message);
        failed = true;
      }
    }
    if (mainPool) {
      try {
        return await getOhlcv({ kind: "pool", address: mainPool.address, token: address }, spec);
      } catch (e) {
        console.warn("[report]", name, "pool", (e as Error).message);
        failed = true;
      }
    }
    if (failed && !degraded.includes(name)) degraded.push(name);
    return [];
  }

  // Liquidity events exist for PumpSwap and Meteora DAMM v2 pools only.
  const liqPools = ownPools
    .filter((p) => LIQ_EVENT_DEXES.has(p.dex))
    .sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))
    .slice(0, 2);

  // CoinGecko's top holders that are program-derived addresses the RPC's
  // largest-accounts list didn't classify: read them from the chain too, so a
  // multisig counts as a holder and a protocol vault doesn't.
  const rpcOwners = new Set((rpcHolders ?? []).map((h) => h.owner));
  const unclassified = (topHolders ?? []).map((h) => h.address).filter((a) => !rpcOwners.has(a) && isPda(a));

  const interval = 3600;
  // The 30-day zone candles only need the main pool, so they load in this same
  // round-trip: fewer sequential stages keeps a cold report fast.
  const [candles, whaleWindow, liqResults, ownerKinds, zoneCandles] = await Promise.all([
    loadCandles(HOURLY, "candles"),
    attempt("whales", getWhaleTradeWindow(address, mainPool?.address ?? null, whaleMinUsd), null),
    Promise.all(
      liqPools.map(async (p) => ({ pool: p, events: await attempt<LiquidityEvent[] | null>("liquidity", getLiquidityEvents(p.address), null) })),
    ),
    unclassified.length ? attempt<Map<string, OwnerClass> | null>("holderKinds", classifyOwners(unclassified), null) : Promise.resolve(null),
    loadCandles(FOUR_HOURLY, "zones"),
  ]);
  if (tokenSeriesStale && mainPool?.priceUsd && isPlausiblePool(mainPool)) priceUsd = mainPool.priceUsd;
  // Only what the coverage span vouches for, so every sum over these trades matches its label.
  const whaleTrades = whaleWindow ? whaleWindow.trades.filter((t) => t.time >= whaleWindow.from && t.time <= whaleWindow.to) : [];
  const liquidityEvents = liqResults.filter((r) => r.events != null).map((r) => ({ pool: r.pool.address, events: r.events as LiquidityEvent[] }));

  // Liquidity counts as checked only when every pool holding a real share of the
  // token's liquidity was read, and each read reaches back over the chart window.
  const windowStart = candles[0]?.time ?? now - 7 * 86400;
  const ownReserve = ownPools.filter(isPlausiblePool).reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
  const checkedSet = new Set(liquidityEvents.map((e) => e.pool));
  const liquidityChecked =
    liquidityEvents.length > 0 &&
    liqResults.every((r) => r.events != null) &&
    ownPools.filter(isPlausiblePool).every((p) => checkedSet.has(p.address) || (p.reserveUsd ?? 0) < ownReserve * 0.1) &&
    liquidityEvents.every((e) => e.events.length < LIQUIDITY_PAGE || Math.min(...e.events.map((x) => x.time)) <= windowStart);

  const coverage: ReportCoverage = {
    candleCount: candles.length,
    whaleFrom: whaleWindow?.from ?? null,
    whaleTo: whaleWindow?.to ?? null,
    whaleScope: whaleWindow?.scope ?? null,
    liquidityChecked,
    degraded,
  };

  const trendingIdx = trending.findIndex((t) => t.token.address === address);
  const trendingRank = trendingIdx >= 0 ? trendingIdx + 1 : null;
  // Null when no name is known; the Read and the catalysts then say "This token" at a
  // sentence start and "this token" inside one.
  const symbolForText = info?.symbol || market?.symbol || poolSide(mainPool) || null;
  const tradeCoverage = { whaleFrom: coverage.whaleFrom, whaleTo: coverage.whaleTo, whaleScope: coverage.whaleScope, liquidityChecked };

  const catalysts = detectCatalysts({
    symbol: symbolForText,
    candles,
    interval,
    pools,
    whaleTrades,
    whaleMinUsd,
    developerAddress: info?.developerAddress ?? null,
    topHolders,
    holdersChart,
    trendingRank,
    liquidityEvents,
    solCandles,
    launchpad: market?.launchpad ?? null,
    supply,
    levelSupply,
    levelLabel,
    coverage: tradeCoverage,
    now,
  });

  const holders =
    topHolders && priceUsd
      ? analyzeHolders({
          top: topHolders,
          rpcHolders,
          ownerKinds,
          price: priceUsd,
          poolAddresses: pools.map((p) => p.address),
          developerAddress: info?.developerAddress ?? null,
        })
      : null;

  // One "10 largest wallets" figure for the concentration check and the Exit check.
  const concentration = pickConcentration({ holders, rpcHolders, supply, info });
  const risk = buildRisk({
    info,
    mint,
    holders: rpcHolders,
    pools,
    supply,
    marketCap,
    mcIsFdv,
    now,
    concentration,
    liquidity: {
      usd: liquidityUsd,
      poolCount: liquidityPools,
      partial: liquidityPools != null && poolsTruncated,
      unconfirmed: liquidityUnconfirmed,
      volume24h: liquidityUnconfirmed ? counted.reduce((s, p) => s + (p.volume.h24 ?? 0), 0) : null,
    },
  });

  // Exit check: those same wallets selling at once into the same liquidity.
  // Nothing is estimated from a liquidity figure that can't be confirmed.
  const top10Tokens = concentration?.tokens ?? null;
  const top10Pct = top10Tokens != null ? (concentration?.pct ?? null) : null;
  const top10Count = top10Tokens != null ? (concentration?.count ?? null) : null;
  const top10Drop = top10Tokens && priceUsd && !liquidityUnconfirmed ? exitDrop(top10Tokens, liquidityUsd, priceUsd) : null;

  // 30 days of 4h candles for trading zones. Token-level on the Analyst plan
  // (spans every pool); otherwise the main pool. Falls back to the hourly week.
  const profile = priceUsd
    ? zoneCandles.length
      ? volumeProfile(zoneCandles, priceUsd, 36, FOUR_HOURLY.aggregate * 3600)
      : volumeProfile(candles, priceUsd, 36, interval)
    : null;

  const sol24h = (() => {
    if (solCandles.length < 24) return null;
    const last = solCandles.at(-1)!;
    const prev = [...solCandles].reverse().find((c) => c.time <= last.time - 23 * 3600) ?? solCandles[0];
    return (last.close / prev.close - 1) * 100;
  })();

  // 24h change. A pool's change describes its base token and only reaches back
  // to the pool's creation. When the main pool is younger than a day, or quotes
  // this token, use candles that reach a full day back; otherwise say how many
  // hours the figure covers.
  const poolAgeH = mainPool?.createdAt ? (now - new Date(mainPool.createdAt).getTime() / 1000) / 3600 : null;
  const young = poolAgeH != null && poolAgeH < 24;
  let change24h = baseMain && !young ? baseMain.change.h24 : null;
  let changeWindowHours = 24;
  if (change24h == null) {
    const fromCandles = changeFromCandles(candles, interval, now);
    if (fromCandles != null) change24h = fromCandles;
    else if (baseMain && young) {
      change24h = baseMain.change.h24;
      changeWindowHours = Math.max(0, poolAgeH as number);
    }
  }
  // The main pool's h24 counts reach back only to when it opened.
  const buyers24h = baseMain ? baseMain.txns.h24.buyers : null;
  const sellers24h = baseMain ? baseMain.txns.h24.sellers : null;
  const flowWindowHours = poolAgeH != null && poolAgeH < 24 ? Math.max(0, poolAgeH) : 24;
  const whaleNetUsd = whaleTrades.length ? whaleTrades.reduce((sum, t) => sum + (t.kind === "buy" ? t.usd : -t.usd), 0) : null;

  const read = buildRead({
    symbol: symbolForText,
    change24h,
    changeWindowHours,
    marketCap,
    mcIsFdv,
    price: priceUsd,
    levelSupply,
    levelLabel,
    supply,
    catalysts,
    sol24h,
    buyers24h,
    sellers24h,
    flowWindowHours,
    risk,
    holders,
    profile,
    candleCount: candles.length,
    candlesFailed: degraded.includes("candles"),
    coverage: tradeCoverage,
    whaleMinUsd,
    whaleNetUsd,
    whaleNetWallets: new Set(whaleTrades.map((t) => t.wallet)).size,
    now,
  });

  const created = pools.map((p) => (p.createdAt ? new Date(p.createdAt).getTime() : null)).filter((t): t is number => t != null);
  const ageDays = created.length ? (now * 1000 - Math.min(...created)) / 86_400_000 : null;

  return {
    address,
    generatedAt: now,
    info,
    market,
    // Deployer-typed names can carry slurs: draw the mint's ends instead (data unchanged otherwise).
    name: safeLabel(info?.name || market?.name || poolSide(mainPool) || "Unknown token", address, info?.symbol || market?.symbol),
    symbol: isMaskedName(info?.name || market?.name, info?.symbol || market?.symbol) ? "" : info?.symbol || market?.symbol || "",
    image: info?.image && !info.image.includes("missing") ? info.image : null,
    priceUsd,
    marketCap,
    mcIsFdv,
    supply,
    levelSupply,
    levelLabel,
    change24h,
    changeWindowHours,
    volume24h: market?.volume24h ?? null,
    liquidityUsd,
    liquidityPools,
    liquidityUnconfirmed,
    poolsTruncated,
    pools,
    mainPool,
    candles,
    interval,
    catalysts,
    read,
    risk,
    holders,
    topHolders,
    rpcHolders,
    mint,
    profile,
    concentration,
    exit: { top10Drop, top10Pct, count: top10Count },
    sol24h,
    trendingRank,
    ageDays,
    whaleTrades: [...whaleTrades].sort((a, b) => b.time - a.time),
    whaleMinUsd,
    whaleNetUsd,
    coverage,
    caps: { pro: capabilities.pro, key: capabilities.key, rpc: HAS_RPC },
  };
}

/**
 * Cached report shared by the token page, its metadata, the OG image, the
 * share card and the Solana Action, so one page view and its link preview
 * cost one set of API calls. Partial reports (any failed fetch, missing
 * candles or market cap) expire quickly so they are retried soon.
 */
export type TokenLookup = { status: "ok"; report: TokenReport } | { status: "not-found" } | { status: "unavailable" };

export async function getCachedTokenLookup(address: string): Promise<TokenLookup> {
  "use cache";
  const r = await getTokenReport(address);
  if (r === "unavailable") {
    cacheLife({ stale: 15, revalidate: 15, expire: 60 });
    return { status: "unavailable" };
  }
  if (!r || r.candles.length === 0 || r.marketCap == null || r.coverage.degraded.length > 0) cacheLife({ stale: 30, revalidate: 30, expire: 300 });
  else cacheLife("minutes");
  return r ? { status: "ok", report: r } : { status: "not-found" };
}

/** The report, or null when there is none to show (not found or couldn't load). */
export async function getCachedTokenReport(address: string): Promise<TokenReport | null> {
  const l = await getCachedTokenLookup(address);
  return l.status === "ok" ? l.report : null;
}
