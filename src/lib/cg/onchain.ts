/* eslint-disable @typescript-eslint/no-explicit-any -- raw API payloads; each is normalized into a typed object right here */
import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError, HAS_KEY, HAS_PRO } from "./client";
import type { Candle } from "../types";

/**
 * Typed CoinGecko onchain (GeckoTerminal) fetchers, normalized into plain
 * objects. Each is cached with `use cache`. Permanent failures (401/403/404)
 * return null so callers can degrade; transient ones (429/5xx) throw so they
 * are not cached.
 */

const NET = "/networks/solana";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

async function soft<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof CgError && [400, 401, 403, 404, 422].includes(e.status)) return null;
    throw e;
  }
}

/* ---------- Token ---------- */

export type TokenInfo = {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  image: string | null;
  coingeckoId: string | null;
  description: string | null;
  websites: string[];
  twitter: string | null;
  telegram: string | null;
  gtScore: number | null;
  gtScoreDetails: Record<string, number> | null;
  gtVerified: boolean;
  categories: { id: string; name: string }[];
  holders: {
    count: number | null;
    top10: number | null;
    top11to20: number | null;
    top21to40: number | null;
    rest: number | null;
    updatedAt: string | null;
  };
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  isHoneypot: boolean | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
};

type RawInfo = { data: { attributes: Record<string, any> } };

export async function getTokenInfo(address: string): Promise<TokenInfo | null> {
  "use cache";
  cacheLife("minutes");
  const raw = await soft(() => cg.onchain<RawInfo>(`${NET}/tokens/${address}/info`));
  if (!raw) return null;
  const a = raw.data.attributes;
  const yn = (v: unknown) => (v === "yes" ? true : v === "no" ? false : null);
  const dist = a.holders?.distribution_percentage ?? {};
  return {
    address: a.address,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    image: a.image?.large ?? a.image_url ?? null,
    coingeckoId: a.coingecko_coin_id ?? null,
    description: a.description || null,
    websites: a.websites ?? [],
    twitter: a.twitter_handle ?? null,
    telegram: a.telegram_handle ?? null,
    gtScore: num(a.gt_score),
    gtScoreDetails: a.gt_score_details ?? null,
    gtVerified: !!a.gt_verified,
    categories: (a.gt_category_ids ?? []).map((id: string, i: number) => ({ id, name: a.categories?.[i] ?? id })),
    holders: {
      count: num(a.holders?.count),
      top10: num(dist.top_10),
      top11to20: num(dist["11_20"]),
      top21to40: num(dist["21_40"]),
      rest: num(dist.rest),
      updatedAt: a.holders?.last_updated ?? null,
    },
    mintAuthority: yn(a.mint_authority),
    freezeAuthority: yn(a.freeze_authority),
    isHoneypot: a.is_honeypot === true ? true : a.is_honeypot === false ? false : null,
    developerAddress: a.developer_address ?? null,
    developerHoldingPct: num(a.developer_holding_percentage),
  };
}

export type Pool = {
  address: string;
  name: string;
  dex: string;
  createdAt: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number | null;
  change: Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", number | null>;
  volume: Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", number | null>;
  txns: Record<"m5" | "m15" | "m30" | "h1" | "h6" | "h24", { buys: number; sells: number; buyers: number | null; sellers: number | null }>;
  baseIsToken: boolean;
  quoteSymbol: string;
  lockedLiquidityPct: number | null;
};

type RawPool = { id: string; attributes: Record<string, any>; relationships?: Record<string, any> };

function normalizePool(p: RawPool, tokenAddress: string, included?: { id: string; attributes: Record<string, any> }[]): Pool {
  const a = p.attributes;
  const baseId: string = p.relationships?.base_token?.data?.id ?? "";
  const quoteId: string = p.relationships?.quote_token?.data?.id ?? "";
  const baseIsToken = baseId.endsWith(tokenAddress);
  const quote = included?.find((i) => i.id === (baseIsToken ? quoteId : baseId));
  const windows = ["m5", "m15", "m30", "h1", "h6", "h24"] as const;
  const change = Object.fromEntries(windows.map((w) => [w, num(a.price_change_percentage?.[w])])) as Pool["change"];
  const volume = Object.fromEntries(windows.map((w) => [w, num(a.volume_usd?.[w])])) as Pool["volume"];
  const txns = Object.fromEntries(
    windows.map((w) => [
      w,
      {
        buys: a.transactions?.[w]?.buys ?? 0,
        sells: a.transactions?.[w]?.sells ?? 0,
        buyers: a.transactions?.[w]?.buyers ?? null,
        sellers: a.transactions?.[w]?.sellers ?? null,
      },
    ]),
  ) as Pool["txns"];
  const name: string = a.name ?? "";
  return {
    address: a.address,
    name,
    dex: p.relationships?.dex?.data?.id ?? "unknown",
    createdAt: a.pool_created_at ?? null,
    priceUsd: num(baseIsToken ? a.base_token_price_usd : a.quote_token_price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    reserveUsd: num(a.reserve_in_usd),
    change,
    volume,
    txns,
    baseIsToken,
    quoteSymbol: quote?.attributes?.symbol ?? (name.split(" / ")[baseIsToken ? 1 : 0] || "?"),
    lockedLiquidityPct: num(a.locked_liquidity_percentage),
  };
}

export async function getTokenPools(address: string): Promise<Pool[]> {
  "use cache";
  cacheLife("minutes");
  const raw = await soft(() =>
    cg.onchain<{ data: RawPool[]; included?: any[] }>(`${NET}/tokens/${address}/pools`, {
      include: "base_token,quote_token,dex",
      page: 1,
    }),
  );
  if (!raw) return [];
  return raw.data.map((p) => normalizePool(p, address, raw.included));
}

export type TokenMarket = {
  /** Token name and symbol from /tokens/{address}. Optional so other TokenMarket producers stay valid. */
  name?: string | null;
  symbol?: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  supply: number | null;
  reserveUsd: number | null;
  volume24h: number | null;
  launchpad: { graduation: number | null; completed: boolean; completedAt: string | null } | null;
};

export async function getTokenMarket(address: string): Promise<TokenMarket | null> {
  "use cache";
  cacheLife("minutes");
  const raw = await soft(() => cg.onchain<{ data: { attributes: Record<string, any> } }>(`${NET}/tokens/${address}`));
  if (!raw) return null;
  const a = raw.data.attributes;
  const lp = a.launchpad_details;
  return {
    name: typeof a.name === "string" && a.name ? a.name : null,
    symbol: typeof a.symbol === "string" && a.symbol ? a.symbol : null,
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    supply: num(a.normalized_total_supply),
    reserveUsd: num(a.total_reserve_in_usd),
    volume24h: num(a.volume_usd?.h24),
    launchpad: lp
      ? { graduation: num(lp.graduation_percentage), completed: !!lp.completed, completedAt: lp.completed_at ?? null }
      : null,
  };
}

/* ---------- OHLCV ---------- */

export type OhlcvSpec = { timeframe: "minute" | "hour" | "day"; aggregate: number; limit: number };

/**
 * Candles for a token or a pool. For a pool, `token` picks whose price the
 * candles show: "base", "quote" or a token address. Pass the token's own
 * address whenever the report is about that token, because in many pools it is
 * the quote side and "base" would chart the other token.
 */
export async function getOhlcv(
  target: { kind: "pool" | "token"; address: string; token?: string },
  spec: OhlcvSpec,
): Promise<Candle[]> {
  "use cache";
  cacheLife("minutes");
  if (target.kind === "token" && !HAS_PRO) return [];
  const path =
    target.kind === "pool"
      ? `${NET}/pools/${target.address}/ohlcv/${spec.timeframe}`
      : `${NET}/tokens/${target.address}/ohlcv/${spec.timeframe}`;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: { ohlcv_list: number[][] } } }>(path, {
      aggregate: spec.aggregate,
      limit: spec.limit,
      currency: "usd",
      ...(target.kind === "pool" ? { token: target.token ?? "base" } : {}),
    }),
  );
  if (!raw) return [];
  return raw.data.attributes.ohlcv_list
    .map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }))
    .sort((a, b) => a.time - b.time);
}

/* ---------- Trades ---------- */

export type Trade = {
  time: number;
  tx: string;
  wallet: string;
  kind: "buy" | "sell";
  usd: number;
  priceUsd: number;
  tokenAmount: number;
  pool?: string;
  dex?: string;
};

/**
 * One trade, seen from `tokenAddress`. The API's `kind` is relative to the
 * pool's base token (its /tokens/{address}/trades example labels a USDT-to-WETH
 * swap "buy"), so where this token is the quote side it is inverted. The token
 * flow decides instead: receiving the token is a buy, paying it is a sell.
 * `kind` is used only when neither side names the token.
 */
export function normalizeTrade(a: Record<string, any>, tokenAddress: string): Trade {
  const tokenIsTo = a.to_token_address === tokenAddress;
  const tokenIsFrom = a.from_token_address === tokenAddress;
  const isBuy = tokenIsTo !== tokenIsFrom ? tokenIsTo : a.kind === "buy";
  return {
    time: Math.floor(new Date(a.block_timestamp).getTime() / 1000),
    tx: a.tx_hash,
    wallet: a.tx_from_address,
    kind: isBuy ? "buy" : "sell",
    usd: num(a.volume_in_usd) ?? 0,
    priceUsd: num(tokenIsTo ? a.price_to_in_usd : a.price_from_in_usd) ?? 0,
    tokenAmount: num(tokenIsTo ? a.to_token_amount : a.from_token_amount) ?? 0,
    pool: a.pool_address,
    dex: a.pool_dex,
  };
}

export type WhaleWindow = {
  /** Trades over the threshold, as returned (newest first from the API) */
  trades: Trade[];
  /** unix seconds: the span the trades fully cover. Nothing over the threshold is missing inside it. */
  from: number;
  to: number;
  /** "all" when the trades come from every pool, "main" when only the main pool was read */
  scope: "all" | "main";
};

const TRADE_PAGE = 300;
const MAX_TRADE_PAGES = 4;

type RawTrades = { data: { attributes: Record<string, any> }[]; meta?: { next_cursor?: string | null } };

/**
 * Large trades and the time span they really cover. On the Analyst plan this
 * reads every pool over up to 7 days, following the cursor for a few pages.
 * Otherwise it reads the main pool's last 300 qualifying trades within 24 hours.
 * When a page limit is hit, coverage starts at the oldest trade returned, not at
 * the start of the lookback, so callers never treat unread hours as quiet.
 */
export async function getWhaleTradeWindow(tokenAddress: string, topPool: string | null, minUsd: number): Promise<WhaleWindow | null> {
  "use cache";
  cacheLife("minutes");
  const fetchedAt = Math.floor(Date.now() / 1000);
  if (HAS_PRO) {
    const period = 7 * 86400;
    const trades: Trade[] = [];
    let cursor: string | null = null;
    let exhausted = false;
    let ok = false;
    for (let page = 0; page < MAX_TRADE_PAGES; page++) {
      const fetchPage = () =>
        soft(() =>
          cg.onchain<RawTrades>(`${NET}/tokens/${tokenAddress}/trades`, {
            trading_period: "7d",
            trade_volume_in_usd_greater_than: minUsd,
            per_page: TRADE_PAGE,
            cursor,
          }),
        );
      let raw: RawTrades | null;
      if (page === 0) raw = await fetchPage();
      else {
        // A later page failing keeps what loaded; coverage then starts at the oldest trade read.
        try {
          raw = await fetchPage();
        } catch {
          break;
        }
      }
      if (!raw) break;
      ok = true;
      trades.push(...raw.data.map((t) => normalizeTrade(t.attributes, tokenAddress)));
      cursor = raw.meta?.next_cursor ?? null;
      const oldest = trades.length ? Math.min(...trades.map((t) => t.time)) : fetchedAt;
      // Done only when the API says so: a short page, the lookback reached, or an explicit null cursor.
      const apiSaysDone = raw.meta != null && raw.meta.next_cursor === null;
      if (raw.data.length < TRADE_PAGE || oldest <= fetchedAt - period || apiSaysDone) {
        exhausted = true;
        break;
      }
      if (!cursor) break; // a full page with no way to read further: coverage starts at the oldest trade
    }
    if (ok) {
      const oldest = trades.length ? Math.min(...trades.map((t) => t.time)) : fetchedAt;
      return { trades, from: exhausted ? fetchedAt - period : oldest, to: fetchedAt, scope: "all" };
    }
  }
  if (!topPool) return null;
  const raw = await soft(() =>
    cg.onchain<RawTrades>(`${NET}/pools/${topPool}/trades`, {
      trade_volume_in_usd_greater_than: minUsd,
      token: tokenAddress,
    }),
  );
  if (!raw) return null;
  const trades = raw.data.map((t) => normalizeTrade(t.attributes, tokenAddress));
  // The pool endpoint returns at most 300 trades from the last 24 hours.
  const full = raw.data.length >= TRADE_PAGE;
  const oldest = trades.length ? Math.min(...trades.map((t) => t.time)) : fetchedAt;
  return { trades, from: full ? oldest : fetchedAt - 86400, to: fetchedAt, scope: "main" };
}

/** Large trades, across all pools when the plan allows it. See getWhaleTradeWindow for the span covered. */
export async function getWhaleTrades(tokenAddress: string, topPool: string | null, minUsd: number): Promise<Trade[]> {
  return (await getWhaleTradeWindow(tokenAddress, topPool, minUsd))?.trades ?? [];
}

/** Recent trades (any size) for the tape. */
export async function getRecentTrades(tokenAddress: string, topPool: string | null): Promise<Trade[]> {
  "use cache";
  cacheLife("seconds");
  if (!topPool) return [];
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: Record<string, any> }[] }>(`${NET}/pools/${topPool}/trades`, { token: tokenAddress }),
  );
  return raw ? raw.data.map((t) => normalizeTrade(t.attributes, tokenAddress)) : [];
}

/* ---------- Holders and traders (Analyst plan) ---------- */

export type TopHolder = {
  rank: number;
  address: string;
  label: string | null;
  amount: number;
  pct: number;
  valueUsd: number | null;
  avgBuyUsd: number | null;
  buys: number | null;
  sells: number | null;
  unrealizedUsd: number | null;
  unrealizedPct: number | null;
  realizedUsd: number | null;
};

export async function getTopHolders(address: string): Promise<TopHolder[] | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: { holders: Record<string, any>[]; last_updated_at: string } } }>(
      `${NET}/tokens/${address}/top_holders`,
      { holders: "max", include_pnl_details: true },
    ),
  );
  if (!raw) return null;
  return raw.data.attributes.holders.map((h) => ({
    rank: h.rank,
    address: h.address,
    label: h.label && !/^Wallet \d+$/.test(h.label) ? h.label : null,
    amount: num(h.amount) ?? 0,
    pct: num(h.percentage) ?? 0,
    valueUsd: num(h.value),
    avgBuyUsd: num(h.average_buy_price_usd),
    buys: h.total_buy_count ?? null,
    sells: h.total_sell_count ?? null,
    unrealizedUsd: num(h.unrealized_pnl_usd),
    unrealizedPct: num(h.unrealized_pnl_percentage),
    realizedUsd: num(h.realized_pnl_usd),
  }));
}

export type TopTrader = {
  address: string;
  label: string | null;
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  balance: number | null;
  avgBuyUsd: number | null;
  avgSellUsd: number | null;
  buys: number;
  sells: number;
  boughtUsd: number | null;
  soldUsd: number | null;
};

export async function getTopTraders(
  address: string,
  sort: "realized_pnl_usd_desc" | "token_balance_desc" | "total_buy_usd_desc" = "realized_pnl_usd_desc",
): Promise<TopTrader[] | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: { traders: Record<string, any>[] } } }>(`${NET}/tokens/${address}/top_traders`, {
      traders: "max",
      sort,
      include_address_label: true,
    }),
  );
  if (!raw) return null;
  return raw.data.attributes.traders.map((t) => ({
    address: t.address,
    label: t.label ?? t.name ?? null,
    realizedUsd: num(t.realized_pnl_usd),
    unrealizedUsd: num(t.unrealized_pnl_usd),
    balance: num(t.token_balance),
    avgBuyUsd: num(t.average_buy_price_usd),
    avgSellUsd: num(t.average_sell_price_usd),
    buys: t.total_buy_count ?? 0,
    sells: t.total_sell_count ?? 0,
    boughtUsd: num(t.total_buy_usd),
    soldUsd: num(t.total_sell_usd),
  }));
}

export async function getHoldersChart(address: string, days: "7" | "30" | "max" = "30"): Promise<{ time: number; count: number }[] | null> {
  "use cache";
  cacheLife("hours");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: { token_holders_list: [string, number][] } } }>(
      `${NET}/tokens/${address}/holders_chart`,
      { days },
    ),
  );
  if (!raw) return null;
  return raw.data.attributes.token_holders_list.map(([t, c]) => ({ time: Math.floor(new Date(t).getTime() / 1000), count: c }));
}

export type LiquidityEvent = { time: number; kind: "add" | "remove"; usd: number; wallet: string; tx: string };

/** Most recent liquidity events returned per pool. A full page may not reach back over the whole chart window. */
export const LIQUIDITY_PAGE = 50;

export async function getLiquidityEvents(pool: string): Promise<LiquidityEvent[] | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: Record<string, any> }[] }>(`${NET}/pools/${pool}/liquidity_events`, { per_page: LIQUIDITY_PAGE }),
  );
  if (!raw) return null;
  return raw.data.map(({ attributes: a }) => ({
    time: Math.floor(new Date(a.block_timestamp).getTime() / 1000),
    kind: a.kind === "remove" ? "remove" : "add",
    usd: num(a.volume_in_usd) ?? 0,
    wallet: a.tx_from_address,
    tx: a.tx_hash,
  }));
}

/* ---------- Discovery ---------- */

export type PoolListing = Pool & { token: { address: string; name: string; symbol: string; image: string | null } };

function withToken(raw: { data: RawPool[]; included?: any[] }): PoolListing[] {
  return raw.data.map((p) => {
    const baseId: string = p.relationships?.base_token?.data?.id ?? "";
    const tokenAddress = baseId.replace(/^solana_/, "");
    const t = raw.included?.find((i: any) => i.id === baseId);
    return {
      ...normalizePool(p, tokenAddress, raw.included),
      token: {
        address: tokenAddress,
        name: t?.attributes?.name ?? p.attributes.name,
        symbol: t?.attributes?.symbol ?? "",
        image: t?.attributes?.image_url && t.attributes.image_url !== "missing.png" ? t.attributes.image_url : null,
      },
    };
  });
}

export async function getTrendingPools(duration: "1h" | "6h" | "24h" = "24h"): Promise<PoolListing[]> {
  "use cache";
  cacheLife("minutes");
  const raw = await soft(() =>
    cg.onchain<{ data: RawPool[]; included?: any[] }>(`${NET}/trending_pools`, {
      duration,
      include: "base_token,quote_token,dex",
    }),
  );
  return raw ? withToken(raw) : [];
}

export type OnchainCategory = {
  id: string;
  name: string;
  volumeChange: { h1: number | null; h6: number | null; h12: number | null; h24: number | null };
  reserveUsd: number | null;
  fdvUsd: number | null;
  volume24h: number | null;
  tx24h: number | null;
};

export async function getCategories(): Promise<OnchainCategory[] | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { id: string; attributes: Record<string, any> }[] }>(`/categories`, { sort: "h24_volume_usd_desc" }),
  );
  if (!raw) return null;
  return raw.data.map(({ id, attributes: a }) => ({
    id,
    name: a.name,
    volumeChange: {
      h1: num(a.volume_change_percentage?.h1),
      h6: num(a.volume_change_percentage?.h6),
      h12: num(a.volume_change_percentage?.h12),
      h24: num(a.volume_change_percentage?.h24),
    },
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    volume24h: num(a.h24_volume_usd),
    tx24h: a.h24_tx_count ?? null,
  }));
}

export type MultiTokenMarket = TokenMarket & { name: string; symbol: string; image: string | null; change24h: number | null };

/**
 * Price, 24h change and liquidity, 30 tokens per call. A chunk that fails is
 * skipped rather than discarding the chunks that loaded; if every chunk fails
 * the error is thrown so nothing partial is cached as complete.
 *
 * change24h comes from the token's largest included pool where it is the base
 * token, because a pool's price change is its base token's change. When the
 * token only appears as a quote token, change24h is null rather than another
 * token's move.
 */
export async function getMultiTokens(addresses: string[]): Promise<Map<string, MultiTokenMarket>> {
  "use cache";
  const out = new Map<string, MultiTokenMarket>();
  const chunks: string[][] = [];
  for (let i = 0; i < addresses.length; i += 30) chunks.push(addresses.slice(i, i + 30));
  let failed = 0;
  let lastError: unknown = null;
  for (const chunk of chunks) {
    let raw: { data: { attributes: Record<string, any>; relationships?: Record<string, any> }[]; included?: RawPool[] } | null;
    try {
      raw = await soft(() =>
        cg.onchain<{ data: { attributes: Record<string, any>; relationships?: Record<string, any> }[]; included?: RawPool[] }>(
          `${NET}/tokens/multi/${chunk.join(",")}`,
          { include: "top_pools" },
        ),
      );
    } catch (e) {
      failed++;
      lastError = e;
      continue;
    }
    if (!raw) continue;
    for (const { attributes: a } of raw.data) {
      const own = (raw.included ?? [])
        .filter((p) => p.relationships?.base_token?.data?.id === `solana_${a.address}`)
        .sort((x, y) => (num(y.attributes?.reserve_in_usd) ?? 0) - (num(x.attributes?.reserve_in_usd) ?? 0));
      const pool = own[0];
      out.set(a.address, {
        name: a.name,
        symbol: a.symbol,
        image: a.image_url && a.image_url !== "missing.png" ? a.image_url : null,
        priceUsd: num(a.price_usd),
        fdvUsd: num(a.fdv_usd),
        marketCapUsd: num(a.market_cap_usd),
        supply: num(a.normalized_total_supply),
        reserveUsd: num(a.total_reserve_in_usd),
        volume24h: num(a.volume_usd?.h24),
        launchpad: null,
        change24h: pool ? num(pool.attributes?.price_change_percentage?.h24) : null,
      });
    }
  }
  if (chunks.length > 0 && failed === chunks.length) throw lastError;
  // Partial results are kept briefly so the missing chunks are retried soon.
  if (failed > 0) cacheLife({ stale: 30, revalidate: 30, expire: 300 });
  else cacheLife("minutes");
  return out;
}

/* ---------- Wallet (Analyst plan) ---------- */

export type WalletTokenPnl = {
  address: string;
  name: string;
  symbol: string;
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  avgBuyUsd: number | null;
  avgSellUsd: number | null;
  buys: number;
  sells: number;
  boughtUsd: number | null;
  soldUsd: number | null;
};

export async function getWalletPnl(wallet: string): Promise<{ realizedUsd: number | null; unrealizedUsd: number | null; tokens: WalletTokenPnl[] } | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: Record<string, any> } }>(`/wallets/${wallet}/pnl`, { networks: "solana", per_page: 300 }),
  );
  if (!raw) return null;
  const a = raw.data.attributes;
  return {
    realizedUsd: num(a.total_realized_pnl_usd),
    unrealizedUsd: num(a.total_unrealized_pnl_usd),
    tokens: (a.token_stats ?? []).map((t: Record<string, any>) => ({
      address: t.address,
      name: t.name,
      symbol: t.symbol,
      realizedUsd: num(t.realized_pnl_usd),
      unrealizedUsd: num(t.unrealized_pnl_usd),
      avgBuyUsd: num(t.average_buy_price_usd),
      avgSellUsd: num(t.average_sell_price_usd),
      buys: t.total_buy_count ?? 0,
      sells: t.total_sell_count ?? 0,
      boughtUsd: num(t.total_buy_usd),
      soldUsd: num(t.total_sell_usd),
    })),
  };
}

export const capabilities = { pro: HAS_PRO, key: HAS_KEY };
