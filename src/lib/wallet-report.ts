import "server-only";
import { io } from "next/cache";
import { isAddress } from "@solana/kit";
import {
  capabilities,
  getMultiTokens,
  getTokenInfo,
  getTopHolders,
  getWalletPnl,
  type TopHolder,
  type WalletTokenPnl,
} from "./cg/onchain";
import { getSolCandles } from "./cg/core";
import {
  getRankedBalances,
  getTokenSwapsInRange,
  getWalletPnlPage,
  getWalletPnlSorted,
  getWalletTokenSwapsPaged,
  getWalletTrades,
  type TokenSwap,
  type WalletTrade,
} from "./cg/wallet";
import { classifyAddress, getSolBalance, getWalletTokens, resolveSolName, type WalletToken } from "./solana/rpc";
import { fmtMc } from "./format";
import { usdWords } from "@/components/wallet/fmt";

/**
 * Wallet page data: balances from Solana RPC priced with CoinGecko, the 24-hour
 * bag briefing, and the "was this wallet exit liquidity?" post-mortem.
 * Everything degrades: a failed call leaves its part empty and says so, it never
 * takes the page down.
 */

export const WSOL = "So11111111111111111111111111111111111111112";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** CoinGecko's multi-token endpoint omits images for a few majors; fill them in. */
const KNOWN_LOGOS: Record<string, string> = {
  So11111111111111111111111111111111111111112: "https://coin-images.coingecko.com/coins/images/4128/large/solana.png",
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png",
};

/** Mints priced first when a wallet holds more tokens than we can price. */
const KNOWN_MINTS = [
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // BONK
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // JupSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", // JLP
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", // POPCAT
  "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", // PENGU
  "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", // TRUMP
  "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux", // HNT
  "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", // RENDER
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
];

/**
 * Stablecoins, SOL and liquid-staked SOL: a loss on these is not an exit-liquidity
 * story. Staked-SOL tokens outside this list are caught by price in getPostMortems.
 */
const NOT_A_POST_MORTEM = new Set([
  WSOL,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", // USD1
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // JupSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4", // JLP
  "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A", // hSOL
  "Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ", // dSOL
  "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", // BNSOL
  "vSoLxydx6akxyMD9XEcPvGYNGq6Nn66oqVb3UkGkei7", // vSOL
  "Bybit2vBJGhPF52GBdNaQfUJ6ZpThSgHBobjWZpLPb4B", // bbSOL
]);

export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}`;
export const solscanAccount = (addr: string) => `https://solscan.io/account/${addr}`;

async function settle<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch (e) {
    console.warn("[wallet]", (e as Error).message.slice(0, 160));
    return fallback;
  }
}

export function isWalletAddress(s: string): boolean {
  return BASE58.test(s) && isAddress(s);
}

/** Show a .sol name from the URL only when it really resolves to this wallet. */
export async function verifiedSolName(address: string, name: string | null): Promise<string | null> {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,63}\.sol$/.test(n)) return null;
  const owner = await resolveSolName(n).catch(() => null);
  return owner === address ? n : null;
}

/** Was this "wallet" actually a token mint? Mints can hold balances (tokens sent to the mint address), so check regardless. */
export async function looksLikeMint(address: string): Promise<boolean> {
  return (await classifyAddress(address).catch(() => null)) === "mint";
}

/* ---------- Holdings ---------- */

type MultiToken = Awaited<ReturnType<typeof getMultiTokens>> extends Map<string, infer V> ? V : never;

export type Holding = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  change24h: number | null;
  /** Dollar change in this position over 24 hours from the price move alone */
  impactUsd: number | null;
  isSol: boolean;
  /** Priced off a pool too thin to sell into; left out of totals and the briefing */
  thin: boolean;
  /** CoinGecko didn't answer for this token (rate limit), as opposed to having no price */
  priceFailed: boolean;
  /** Liquidity across the token's pools in USD, from CoinGecko; null when unknown */
  liquidityUsd: number | null;
  pnl: { realizedUsd: number | null; unrealizedUsd: number | null; avgBuyUsd: number | null } | null;
};

export type WalletSnapshot = {
  address: string;
  generatedAt: number;
  /** Solana RPC answered for token balances */
  rpcOk: boolean;
  /** Solana RPC answered for the native SOL balance (a separate call that can fail on its own) */
  solOk: boolean;
  /** Native plus wrapped SOL. When !solOk this is wrapped SOL only, or null */
  solBalance: number | null;
  /** SOL plus every priced token, most valuable first, then balances we couldn't price */
  holdings: Holding[];
  /** Fungible token balances found on Solana, excluding wrapped SOL */
  tokenBalances: number;
  /** How many of those we asked CoinGecko to price */
  pricedAttempted: number;
  pricesOk: boolean;
  /** Tokens whose price request failed (rate limit), so they show without a value */
  priceFailures: number;
  solPriced: boolean;
  totalUsd: number | null;
  change24hUsd: number | null;
  change24hPct: number | null;
  pnl: {
    realizedUsd: number | null;
    unrealizedUsd: number | null;
    tokens: WalletTokenPnl[];
    /** Every token CoinGecko has PnL for was read */
    complete: boolean;
    /** Tokens read (unique) */
    read: number;
    /** Tokens CoinGecko has PnL for, when it said */
    totalTokens: number | null;
    /**
     * When the list was too long to read whole: the smallest dollars-bought among
     * the 300 biggest positions, which were read in full. No position can lose
     * more than was put in, so every loss bigger than this is in `tokens`.
     */
    buyFloorUsd: number | null;
  } | null;
  caps: { pro: boolean; key: boolean };
};

/** Significant digits in a balance. Traded amounts have many; airdropped spam is usually round. */
function sigDigits(x: number): number {
  const s = x
    .toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 12 })
    .replace(".", "")
    .replace(/^0+/, "")
    .replace(/0+$/, "");
  return s.length;
}

function priorityOrder(tokens: WalletToken[], ranked: string[] | null): WalletToken[] {
  const rankIdx = new Map((ranked ?? []).map((m, i) => [m, i]));
  const knownIdx = new Map(KNOWN_MINTS.map((m, i) => [m, i]));
  const score = (t: WalletToken) => {
    const r = rankIdx.get(t.mint);
    if (r !== undefined) return -1_000_000 + r;
    const k = knownIdx.get(t.mint);
    if (k !== undefined) return -10_000 + k;
    return -sigDigits(t.amount);
  };
  return [...tokens].sort((a, b) => score(a) - score(b));
}

/**
 * A price you couldn't sell at: the pool is tiny, the position is a big slice of
 * it, or nothing traded in a day. Airdropped spam often looks like this.
 */
function isThin(value: number | null, m: MultiToken | undefined): boolean {
  if (value == null || !m || m.reserveUsd == null) return false;
  if (m.reserveUsd < 1_000) return true;
  if (value > m.reserveUsd * 0.5) return true;
  return m.volume24h != null && m.volume24h < 1 && m.reserveUsd < 10_000;
}

function impact(value: number | null, change: number | null): number | null {
  if (value == null || change == null || change <= -100) return null;
  return value - value / (1 + change / 100);
}

async function getWalletPnlAll(address: string): Promise<WalletSnapshot["pnl"]> {
  const first = await getWalletPnl(address);
  if (!first) return null;
  let tokens = first.tokens;
  let complete = tokens.length < 300;
  let totalTokens: number | null = complete ? tokens.length : null;
  let buyFloorUsd: number | null = null;
  if (!complete) {
    // The default order is realized PnL, best first, so the worst realized losses
    // sit on the last pages, past what we read. Also read the 300 biggest
    // positions by dollars bought: big losses need big buys.
    const byBuyP = settle(getWalletPnlSorted(address, 1, "total_buy_usd_desc"), null);
    // Large traders can have thousands of tokens. Read at most 4 pages (1,200 tokens).
    for (let page = 2; !complete && page <= 4; page++) {
      const next = await settle(getWalletPnlPage(address, page), null);
      if (!next) break;
      tokens = tokens.concat(next);
      if (next.length < 300) complete = true;
    }
    const byBuy = await byBuyP;
    if (byBuy) {
      totalTokens = byBuy.totalTokens;
      const have = new Set(tokens.map((t) => t.address));
      tokens = tokens.concat(byBuy.tokens.filter((t) => !have.has(t.address)));
      const last = byBuy.tokens[byBuy.tokens.length - 1];
      if (byBuy.tokens.length < 300) complete = true;
      else if (last?.boughtUsd != null) buyFloorUsd = last.boughtUsd;
    }
  }
  if (totalTokens != null && tokens.length >= totalTokens) complete = true;
  return {
    realizedUsd: first.realizedUsd,
    unrealizedUsd: first.unrealizedUsd,
    tokens,
    complete,
    read: tokens.length,
    totalTokens,
    buyFloorUsd: complete ? null : buyFloorUsd,
  };
}

export async function getWalletSnapshot(address: string): Promise<WalletSnapshot> {
  await io();
  const generatedAt = Date.now();
  const caps = { pro: capabilities.pro, key: capabilities.key };
  const cap = caps.pro ? 150 : caps.key ? 90 : 60;

  const [tokens, sol, pnl] = await Promise.all([
    settle(getWalletTokens(address), null),
    settle(getSolBalance(address), null),
    caps.pro ? settle(getWalletPnlAll(address), null) : Promise.resolve(null),
  ]);

  const list = tokens ?? [];
  const wsolAmt = list.find((t) => t.mint === WSOL)?.amount ?? 0;
  const others = list.filter((t) => t.mint !== WSOL);

  // Busy wallets collect hundreds of airdropped tokens. Price the likely-real ones first.
  let attempt = others;
  if (others.length > cap - 1) {
    const ranked = caps.pro ? await settle(getRankedBalances(address), null) : null;
    let n = cap - 1;
    if (ranked) {
      // CoinGecko already says which holdings are worth $1+. Price those, known
      // tokens, and one extra page of likely-traded ones; skip the airdrop pile.
      const strong = new Set([...ranked.map((r) => r.mint), ...KNOWN_MINTS]);
      n = Math.min(cap - 1, others.filter((t) => strong.has(t.mint)).length + 29);
    }
    attempt = priorityOrder(others, ranked ? ranked.map((r) => r.mint) : null).slice(0, n);
  }
  const mintsToPrice = [WSOL, ...attempt.map((t) => t.mint)];

  const chunks: string[][] = [];
  for (let i = 0; i < mintsToPrice.length; i += 30) chunks.push(mintsToPrice.slice(i, i + 30).sort());
  const results = await Promise.all(chunks.map((c) => settle(getMultiTokens(c), null)));
  const prices = new Map<string, MultiToken>();
  const failed = new Set<string>();
  results.forEach((r, i) => {
    if (r) for (const [k, v] of r) prices.set(k, v);
    else for (const m of chunks[i]) failed.add(m);
  });
  const pricesOk = results.some((r) => r !== null);

  // The multi-token call reads 24h change from a pool where the token is the base,
  // which SOL rarely is, and its wrapped-SOL price can lag. Price SOL from the
  // SOL/USD chart other pages already cache, falling back to the multi-token row.
  let solPrice: number | null = null;
  let solChange: number | null = null;
  if ((sol ?? 0) + (list.find((t) => t.mint === WSOL)?.amount ?? 0) > 0) {
    const candles = await settle(getSolCandles(7), []);
    const last = candles[candles.length - 1];
    if (last && last.close > 0) {
      const dayAgo = [...candles].reverse().find((c) => c.time <= last.time - DAY);
      solPrice = last.close;
      if (dayAgo && dayAgo.close > 0) solChange = (last.close / dayAgo.close - 1) * 100;
    }
  }
  solPrice ??= prices.get(WSOL)?.priceUsd ?? null;
  solChange ??= prices.get(WSOL)?.change24h ?? null;

  const pnlByMint = new Map((pnl?.tokens ?? []).map((t) => [t.address, t]));
  const pnlOf = (mint: string): Holding["pnl"] => {
    const p = pnlByMint.get(mint);
    return p ? { realizedUsd: p.realizedUsd, unrealizedUsd: p.unrealizedUsd, avgBuyUsd: p.avgBuyUsd } : null;
  };

  const holdings: Holding[] = [];
  const solAmount = (sol ?? 0) + wsolAmt;
  const solMarket = prices.get(WSOL);
  if (solAmount > 0) {
    const value = solPrice != null ? solAmount * solPrice : null;
    holdings.push({
      mint: WSOL,
      symbol: "SOL",
      // When the native balance didn't load, this row is wrapped SOL alone; say so.
      name: sol === null ? "Wrapped SOL only (SOL balance didn't load)" : "Solana",
      image: solMarket?.image ?? KNOWN_LOGOS[WSOL] ?? null,
      amount: solAmount,
      priceUsd: solPrice,
      valueUsd: value,
      change24h: solChange,
      impactUsd: impact(value, solChange),
      isSol: true,
      thin: false,
      priceFailed: solPrice == null && failed.has(WSOL),
      liquidityUsd: solMarket?.reserveUsd ?? null,
      pnl: null,
    });
  }
  for (const t of attempt) {
    const m = prices.get(t.mint);
    const value = m?.priceUsd != null ? t.amount * m.priceUsd : null;
    const thin = isThin(value, m);
    holdings.push({
      mint: t.mint,
      symbol: m?.symbol || pnlByMint.get(t.mint)?.symbol || "",
      name: m?.name || pnlByMint.get(t.mint)?.name || "",
      image: m?.image ?? KNOWN_LOGOS[t.mint] ?? null,
      amount: t.amount,
      priceUsd: m?.priceUsd ?? null,
      valueUsd: value,
      change24h: m?.change24h ?? null,
      impactUsd: thin ? null : impact(value, m?.change24h ?? null),
      isSol: false,
      thin,
      priceFailed: failed.has(t.mint),
      liquidityUsd: m?.reserveUsd ?? null,
      pnl: pnlOf(t.mint),
    });
  }
  holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  const priced = holdings.filter((h) => h.valueUsd != null && !h.thin);
  const totalUsd = priced.length
    ? priced.reduce((s, h) => s + (h.valueUsd ?? 0), 0)
    : tokens !== null && sol !== null && holdings.length === 0
      ? 0
      : null;
  const moved = priced.filter((h) => h.impactUsd != null);
  const change24hUsd = moved.length ? moved.reduce((s, h) => s + (h.impactUsd ?? 0), 0) : totalUsd === 0 ? 0 : null;
  const base = totalUsd != null && change24hUsd != null ? totalUsd - change24hUsd : null;
  const change24hPct = base && base > 0 && change24hUsd != null ? (change24hUsd / base) * 100 : null;

  return {
    address,
    generatedAt,
    rpcOk: tokens !== null,
    solOk: sol !== null,
    solBalance: sol === null && wsolAmt === 0 ? null : solAmount,
    holdings,
    tokenBalances: others.length,
    pricedAttempted: attempt.length,
    pricesOk: pricesOk || solPrice != null,
    priceFailures: holdings.filter((h) => h.priceFailed && !h.isSol).length,
    solPriced: solPrice != null,
    totalUsd,
    change24hUsd,
    change24hPct,
    pnl,
    caps,
  };
}

/* ---------- Activity: recent swaps ---------- */

export type TokenMeta = { symbol: string; name: string; image: string | null };

export type ActivityRow = WalletTrade & { token: TokenMeta | null; other: TokenMeta | null };

export type WalletActivity = {
  status: "ok" | "needs-key" | "unavailable";
  rows: ActivityRow[];
  /** Raw swap legs CoinGecko returned (before netting) */
  legs: number;
  /** The page of 300 was full, so older swaps in the 7-day window were not read */
  truncated: boolean;
  /** unix seconds of the oldest swap read */
  since: number | null;
  boughtUsd: number;
  soldUsd: number;
  /** Distinct non-quote tokens traded */
  tokens: number;
};

const QUOTE_META: Record<string, TokenMeta> = {
  [WSOL]: { symbol: "SOL", name: "Solana", image: KNOWN_LOGOS[WSOL] },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", name: "USD Coin", image: KNOWN_LOGOS.EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", name: "Tether", image: KNOWN_LOGOS.Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB },
};

/**
 * The wallet's latest swaps (CoinGecko onchain wallet trades, Analyst plan),
 * netted per transaction and named with token details. Never throws: no key is
 * "needs-key", a failed call is "unavailable".
 */
export async function getWalletActivity(address: string, known: Holding[]): Promise<WalletActivity> {
  const empty = { rows: [], legs: 0, truncated: false, since: null, boughtUsd: 0, soldUsd: 0, tokens: 0 };
  if (!capabilities.pro) return { status: "needs-key", ...empty };
  const res = await settle(getWalletTrades(address), null);
  if (!res) return { status: "unavailable", ...empty };
  const meta = new Map<string, TokenMeta>(Object.entries(QUOTE_META));
  for (const h of known) if (h.symbol) meta.set(h.mint, { symbol: h.symbol, name: h.name, image: h.image });
  const missing = [...new Set(res.trades.flatMap((t) => [t.mint, t.otherMint]).filter((m): m is string => !!m && !meta.has(m)))].slice(0, 60);
  if (missing.length) {
    const found = await settle(getMultiTokens(missing.sort()), null);
    if (found) for (const [k, v] of found) meta.set(k, { symbol: v.symbol, name: v.name, image: v.image });
  }
  const rows = res.trades.map((t) => ({ ...t, token: meta.get(t.mint) ?? null, other: t.otherMint ? meta.get(t.otherMint) ?? null : null }));
  const boughtUsd = rows.filter((r) => r.side === "buy").reduce((a, r) => a + r.usd, 0);
  const soldUsd = rows.filter((r) => r.side === "sell").reduce((a, r) => a + r.usd, 0);
  return {
    status: "ok",
    rows,
    legs: res.rows,
    truncated: res.truncated,
    since: rows.length ? rows[rows.length - 1].time : null,
    boughtUsd,
    soldUsd,
    tokens: new Set(rows.filter((r) => r.side !== "swap").map((r) => r.mint)).size,
  };
}

/**
 * Logos for tokens the page names without one (the PnL lists): from the
 * holdings already priced, then one cached CoinGecko multi-token lookup for the
 * rest (at most 30). A missing or failed lookup leaves the token without a logo,
 * and the avatar falls back to its letters.
 */
export async function getTokenImages(mints: string[], known: Holding[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const [m, meta] of Object.entries(QUOTE_META)) out[m] = meta.image;
  for (const h of known) if (h.image) out[h.mint] = h.image;
  const missing = [...new Set(mints)].filter((m) => !(m in out)).slice(0, 30);
  if (missing.length) {
    const found = await settle(getMultiTokens(missing.sort()), null);
    if (found) for (const [k, v] of found) out[k] = v.image ?? KNOWN_LOGOS[k] ?? null;
  }
  return out;
}

/* ---------- Bag briefing ---------- */

export type Briefing = { verdict: string; movers: Holding[]; netUsd: number | null; maxAbs: number };

/**
 * True when the dollar figures cover only part of the wallet: some token prices
 * failed, SOL is held but unpriced, or the SOL balance itself didn't load.
 */
export function isPartialValuation(s: Pick<WalletSnapshot, "priceFailures" | "solBalance" | "solPriced" | "solOk">): boolean {
  return s.priceFailures > 0 || ((s.solBalance ?? 0) > 0 && !s.solPriced) || s.solOk === false;
}

/**
 * How SOL figures in the totals when the native balance read failed, so the
 * header, the briefing and the holdings all say the same thing. When native SOL
 * failed, `solBalance` is wrapped SOL alone, and it counts in the total whenever
 * SOL has a price. Null when native SOL loaded.
 */
export function solGapNote(s: Pick<WalletSnapshot, "solOk" | "solBalance" | "solPriced">): { short: string; long: string } | null {
  if (s.solOk !== false) return null;
  const wrapped = (s.solBalance ?? 0) > 0;
  if (wrapped && s.solPriced) {
    return {
      short: "Native SOL left out (didn't load), wrapped SOL included",
      long: "Native SOL balance didn't load, so it's left out; wrapped SOL is included.",
    };
  }
  if (wrapped) {
    return {
      short: "Excludes SOL: native balance and price didn't load",
      long: "Native SOL balance didn't load and SOL has no price, so SOL, wrapped SOL included, is left out.",
    };
  }
  return { short: "Excludes SOL, balance didn't load", long: "SOL balance didn't load, so SOL is left out." };
}

export function buildBriefing(s: WalletSnapshot): Briefing {
  const rows = s.holdings
    .filter((h) => h.impactUsd != null && Math.abs(h.impactUsd) >= 0.01)
    .sort((a, b) => Math.abs(b.impactUsd!) - Math.abs(a.impactUsd!));
  const movers = rows.slice(0, 8);
  const maxAbs = movers.length ? Math.abs(movers[0].impactUsd!) : 0;
  const net = s.change24hUsd;
  const name = (h: Holding) => h.symbol || "an unnamed token";
  const verb = (v: number) => (v < 0 ? "cost" : "added");
  // A move stated over part of the wallet must say so, as the holdings verdict does.
  const partial = isPartialValuation(s);
  const bags = partial ? "Of what Scope could price, this wallet is" : "This wallet is";

  if (s.solOk === false && !s.holdings.length) {
    return { verdict: "Solana didn't return this wallet's SOL balance just now, and it holds no tokens, so there is no briefing yet. Reload in a minute.", movers: [], netUsd: null, maxAbs: 0 };
  }
  if (!s.pricesOk) {
    return { verdict: "Prices are unavailable right now, so there is no 24-hour briefing yet. Balances below come straight from Solana.", movers: [], netUsd: null, maxAbs: 0 };
  }
  if (net == null) {
    return { verdict: "CoinGecko has no 24-hour price change for these holdings yet.", movers: [], netUsd: null, maxAbs: 0 };
  }
  if (!rows.length) {
    return {
      verdict: partial ? "Of what Scope could price, no position moved by more than a cent today." : "This wallet is flat today: no position moved by more than a cent.",
      movers: [],
      netUsd: net,
      maxAbs: 0,
    };
  }
  const total = s.totalUsd ?? 0;
  const pct = s.change24hPct;
  const pctText = pct != null && Math.abs(pct) >= 0.1 ? ` (${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}%)` : "";
  if (Math.abs(net) < Math.max(1, total * 0.0025)) {
    const lead = rows[0];
    const share = net !== 0 ? lead.impactUsd! / net : 0;
    const opp = rows.find((h) => Math.sign(h.impactUsd!) !== Math.sign(lead.impactUsd!));
    let who = "";
    // "Almost all of it" only when the lead's move is about the size of the net, not
    // a much bigger move cancelled out by others.
    if (share >= 0.5 && share <= 1.05) who = share >= 0.95 ? `, almost all of it ${name(lead)}` : `, mostly ${name(lead)}`;
    const head = `${bags} roughly flat today${who ? `: ${net >= 0 ? "up" : "down"} ${usdWords(net)}${who}` : ` (${net >= 0 ? "up" : "down"} ${usdWords(net)})`}`;
    if (!who && opp && Math.abs(lead.impactUsd!) > Math.abs(net) * 1.05) {
      return {
        verdict: `${head}: ${name(lead)} ${verb(lead.impactUsd!)} ${usdWords(lead.impactUsd!)} and ${name(opp)} ${verb(opp.impactUsd!)} ${usdWords(opp.impactUsd!)}.`,
        movers,
        netUsd: net,
        maxAbs,
      };
    }
    return { verdict: `${head}.`, movers, netUsd: net, maxAbs };
  }

  const dir = net < 0 ? "down" : "up";
  const lead = `${bags} ${dir} ${usdWords(net)}${pctText} today`;
  const same = rows.filter((h) => Math.sign(h.impactUsd!) === Math.sign(net));
  const opposite = rows.filter((h) => Math.sign(h.impactUsd!) !== Math.sign(net));
  const top = same[0];
  const against = opposite[0];
  if (!top) return { verdict: `${lead}.`, movers, netUsd: net, maxAbs };

  let verdict: string;
  if (against && Math.abs(against.impactUsd!) >= Math.abs(net) * 0.5) {
    verdict = `${lead}: ${name(top)} ${verb(top.impactUsd!)} ${usdWords(top.impactUsd!)} while ${name(against)} ${verb(against.impactUsd!)} ${usdWords(against.impactUsd!)}.`;
  } else {
    const share = top.impactUsd! / net;
    if (share > 1.05 && opposite.length) {
      // The lead moved more than the whole wallet did; others pulled the other way.
      verdict = `${lead}: ${name(top)} ${verb(top.impactUsd!)} ${usdWords(top.impactUsd!)}, partly offset by ${opposite.length} token${opposite.length === 1 ? "" : "s"} moving the other way.`;
    } else if (share >= 0.95) verdict = `${lead}, and almost all of that is ${name(top)}.`;
    else if (share >= 0.5) verdict = `${lead}, and ${Math.round(share * 100)}% of that is ${name(top)}.`;
    else if (same[1] && (top.impactUsd! + same[1].impactUsd!) / net >= 0.65) verdict = `${lead}, mostly from ${name(top)} and ${name(same[1])}.`;
    else verdict = `${lead}, spread across ${same.length} tokens.`;
  }
  return { verdict, movers, netUsd: net, maxAbs };
}

/* ---------- Post-mortem: was this wallet exit liquidity? ---------- */

export type LossCandidate = {
  address: string;
  symbol: string;
  name: string;
  lossUsd: number;
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  avgBuyUsd: number | null;
};

/** The three biggest losing positions worth examining (bought, not stablecoins or SOL). */
export function pickLossCandidates(pnl: WalletSnapshot["pnl"], max = 3): LossCandidate[] {
  if (!pnl) return [];
  return pnl.tokens
    .filter((t) => !NOT_A_POST_MORTEM.has(t.address) && t.buys > 0)
    .map((t) => ({
      address: t.address,
      symbol: t.symbol,
      name: t.name,
      lossUsd: (t.realizedUsd ?? 0) + (t.unrealizedUsd ?? 0),
      realizedUsd: t.realizedUsd,
      unrealizedUsd: t.unrealizedUsd,
      avgBuyUsd: t.avgBuyUsd,
    }))
    .filter((t) => t.lossUsd <= -5)
    .sort((a, b) => a.lossUsd - b.lossUsd)
    .slice(0, max);
}

export type SellerRole = "developer" | "top-holder" | "other";

export type Seller = {
  wallet: string;
  role: SellerRole;
  /** Current top-40 rank, when the wallet is in CoinGecko's top holders */
  rank: number | null;
  label: string | null;
  usd: number;
  count: number;
  largestTx: string;
  largestUsd: number;
  /** Plain-English timing against the user's buys, e.g. "25 minutes before this wallet's first buy" */
  timing: string;
  /** At least one of these sells landed while the user was buying (inside the buy session, or within 90 seconds of a single buy) */
  during: boolean;
};

/**
 * flagged          the developer wallet or a current top-40 holder sold in the window
 * large-sellers    other wallets sold at least twice the large-trade size each
 * smaller-sellers  wallets sold above the large-trade size, but none reached twice it
 * clear            nobody else sold above the large-trade size in the window
 * no-entry         no buys in the last 60 days of trade history
 * cut-short        the history loaded but hit the read limit before reaching any buy
 * unavailable      a call failed, so nothing was judged
 */
export type PostMortemStatus = "flagged" | "large-sellers" | "smaller-sellers" | "clear" | "no-entry" | "cut-short" | "unavailable";

/**
 * When each flagged role sold, judged per role: null when that role didn't sell
 * in the window, true when one of its sales landed inside the buy session, false
 * when its sales were only within the 2 hours around it.
 */
export type RoleTiming = { developer: boolean | null; holder: boolean | null };

export type PostMortem = {
  token: { address: string; symbol: string; name: string; image: string | null };
  lossUsd: number;
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  status: PostMortemStatus;
  /** Short verdict for the card's top line */
  headline: string;
  /** The shareable sentence: entry, then who sold around it */
  story: string;
  entry: {
    usd: number;
    buys: number;
    firstTime: number;
    lastTime: number;
    avgPriceUsd: number | null;
    /** Average entry price times circulating supply (MC) or, without a market cap, total supply (FDV) */
    entryMc: number | null;
    entryBasis: "MC" | "FDV";
    largestTx: string;
  } | null;
  minUsd: number | null;
  sellers: Seller[];
  /** Large sellers not listed individually */
  rest: { count: number; usd: number };
  flow: { soldUsd: number; boughtUsd: number } | null;
  sinceEntryPct: number | null;
  truncated: boolean;
  /** Says which trades in the window were read when `truncated` */
  truncatedNote: string | null;
  /** The developer wallet is known, so its sells were checked */
  devKnown: boolean;
  /** Top-40 holders loaded, so holder ranks were checked */
  holdersKnown: boolean;
  /** The token-info call failed, so "no developer wallet" is unknown rather than CoinGecko listing none */
  infoFailed: boolean;
  /** A flagged developer or holder sold while the user was buying (not just within the 2-hour window) */
  during: boolean;
  /** The same, per role, so a verdict never says one role sold during the buys because another did */
  roleDuring: RoleTiming;
  /** Part of the 60-day trade history didn't load or was cut short, so an older entry may be missing */
  historyNote: string | null;
  /** Big, liquid tokens see large sells in any window */
  liquidToken: boolean;
};

const HOUR = 3600;
const DAY = 86_400;
const WINDOW_PAD = 2 * HOUR;
const LOOKBACK_WINDOW = 30 * DAY - 60; // the trades endpoints accept at most 30 days per call
/** When the window holds more large trades than one read returns, also read this close to the buys. */
const NEAR_PAD = 15 * 60;

function isoMinute(sec: number): string {
  return new Date(Math.floor(sec / 60) * 60_000).toISOString().slice(0, 16);
}

function span(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round((m / 60) * 2) / 2;
  return `${h % 1 ? h.toFixed(1) : h} hour${h === 1 ? "" : "s"}`;
}

/**
 * When a seller's sells fell against the wallet's buys. "While this wallet was buying"
 * only when a sell is inside the buy session (or within 90 seconds of a single
 * buy); otherwise the nearest sell on each side, so a wallet that sold well
 * before and well after is never described as selling at the entry.
 */
export function timingOf(times: number[], userFirst: number, userLast: number): { text: string; during: boolean } {
  const single = userFirst === userLast;
  if (single) {
    if (times.some((t) => Math.abs(t - userFirst) < 90)) return { text: "around the minute this wallet bought", during: true };
  } else if (times.some((t) => t >= userFirst && t <= userLast)) {
    return { text: "while this wallet was buying", during: true };
  }
  const before = times.filter((t) => t < userFirst);
  const after = times.filter((t) => t > userLast);
  const gapBefore = before.length ? span(userFirst - Math.max(...before)) : null;
  const gapAfter = after.length ? span(Math.min(...after) - userLast) : null;
  const first = single ? "this wallet's buy" : "this wallet's first buy";
  const last = single ? "this wallet's buy" : "this wallet's last buy";
  if (gapBefore && gapAfter) return { text: `${gapBefore} before ${first} and ${gapAfter} after ${single ? "it" : "its last"}`, during: false };
  if (gapBefore) return { text: `${gapBefore} before ${first}`, during: false };
  return { text: `${gapAfter ?? "0 minutes"} after ${last}`, during: false };
}

function andList(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function sellerName(s: Seller): string {
  if (s.role === "developer") return "the developer wallet";
  if (s.role === "top-holder") return `top holder #${s.rank}`;
  return "a large wallet";
}

/** Group buys into sessions (gaps of 3 hours or less) and keep the one with the most dollars in. Buys must be oldest first. */
export function entryWindow(buys: TokenSwap[]): TokenSwap[] {
  const sessions: TokenSwap[][] = [];
  for (const b of buys) {
    const cur = sessions[sessions.length - 1];
    if (cur && b.time - cur[cur.length - 1].time <= 3 * HOUR) cur.push(b);
    else sessions.push([b]);
  }
  const usd = (s: TokenSwap[]) => s.reduce((a, b) => a + b.usd, 0);
  const best = sessions.sort((a, b) => usd(b) - usd(a))[0];
  // A session that sprawls across a day is not one entry. Use its largest buy.
  if (best[best.length - 1].time - best[0].time > 20 * HOUR) {
    return [best.reduce((a, b) => (b.usd > a.usd ? b : a))];
  }
  return best;
}

function mergeSwaps(a: TokenSwap[], b: TokenSwap[]): TokenSwap[] {
  const key = (t: TokenSwap) => `${t.tx}:${t.wallet}:${t.side}:${t.usd}:${t.time}`;
  const seen = new Set(a.map(key));
  return a.concat(b.filter((t) => !seen.has(key(t)))).sort((x, y) => x.time - y.time);
}

async function examine(
  wallet: string,
  c: LossCandidate,
  market: MultiToken | undefined,
  now: number,
): Promise<PostMortem> {
  const symbol = c.symbol || market?.symbol || "this token";
  const base: PostMortem = {
    token: { address: c.address, symbol, name: c.name || market?.name || symbol, image: market?.image ?? null },
    lossUsd: c.lossUsd,
    realizedUsd: c.realizedUsd,
    unrealizedUsd: c.unrealizedUsd,
    status: "unavailable",
    headline: "",
    story: "",
    entry: null,
    minUsd: null,
    sellers: [],
    rest: { count: 0, usd: 0 },
    flow: null,
    sinceEntryPct: null,
    truncated: false,
    truncatedNote: null,
    devKnown: false,
    holdersKnown: false,
    infoFailed: false,
    during: false,
    roleDuring: { developer: null, holder: null },
    historyNote: null,
    liquidToken: false,
  };

  // 1. The wallet's buys of this token over the last 60 days, read as two
  //    30-day windows (the API's limit) and merged, so an older main entry is
  //    weighed against a small recent top-up rather than hidden behind it.
  const end = Math.floor((now - 60) / 600) * 600;
  const windows: [number, number][] = [
    [end - LOOKBACK_WINDOW, end],
    [end - 2 * LOOKBACK_WINDOW, end - LOOKBACK_WINDOW],
  ];
  const reads = await Promise.all(
    windows.map(([from, to]) => settle(getWalletTokenSwapsPaged(wallet, c.address, isoMinute(from), isoMinute(to)), null)),
  );
  const buys = reads
    .flatMap((r) => r?.swaps ?? [])
    .filter((s) => s.side === "buy" && s.usd > 0)
    .sort((a, b) => a.time - b.time);
  const failed = reads.some((r) => r === null);
  const cut = reads.some((r) => r?.truncated);
  // Trades read in the window that was cut short (older cache entries lack the count).
  const cutRead = Math.max(0, ...reads.map((r) => (r?.truncated ? (r.read ?? 1200) : 0)));
  const cutCount = cutRead.toLocaleString("en-US");
  if (!buys.length) {
    if (failed) {
      return { ...base, headline: "Trade history unavailable", story: `CoinGecko didn't return this wallet's ${symbol} trades just now, so there's no entry to examine. Try again in a minute.` };
    }
    if (cut) {
      return {
        ...base,
        status: "cut-short",
        headline: "Too many trades to find the entry",
        story: `This wallet traded ${symbol} more than ${cutCount} times in a 30-day window, and the trades read had no buys, so there's no entry to examine.`,
      };
    }
    return {
      ...base,
      status: "no-entry",
      headline: "Bought more than 60 days ago",
      story: `No buys of ${symbol} in the last 60 days of this wallet's trade history, so there's no recent entry to examine.`,
    };
  }
  const historyNote = reads[0] === null
    ? "This wallet's trades from the last 30 days didn't load, so a more recent entry may be missing."
    : reads[1] === null
      ? "This wallet's trades from 30 to 60 days ago didn't load, so an older entry may be missing."
      : cut
        ? `This wallet traded ${symbol} more than ${cutCount} times in one 30-day window; the oldest of those trades were not read.`
        : null;

  // 2. The entry: the buying session with the most dollars in.
  const d = describeEntry(entryWindow(buys), market, symbol);
  const { entry } = d;

  // 3. Everyone else's large trades in the 2 hours either side, plus who they are.
  const from = entry.firstTime - WINDOW_PAD;
  const to = Math.min(entry.lastTime + WINDOW_PAD, now - 60);
  const recent = to > now - 3 * HOUR;
  const [info, holders, range] = await Promise.all([
    settle(getTokenInfo(c.address), null),
    settle(getTopHolders(c.address), null),
    settle(getTokenSwapsInRange(c.address, isoMinute(from), isoMinute(to), d.minUsd, recent), null),
  ]);
  const developer = info?.developerAddress ?? null;
  const holderList = holders ?? [];
  const withEntry: PostMortem = {
    ...base,
    entry,
    minUsd: d.minUsd,
    sinceEntryPct: d.sinceEntryPct,
    liquidToken: d.liquidToken,
    devKnown: !!developer,
    holdersKnown: holderList.length > 0,
    infoFailed: info === null,
    historyNote,
  };
  if (!range) {
    return {
      ...withEntry,
      headline: "Trades around the entry unavailable",
      story: `${d.entryLine} CoinGecko didn't return the trades around this entry just now. Try again in a minute.`,
    };
  }
  let trades = range.trades;
  let truncatedNote: string | null = null;
  if (range.truncated) {
    // The read kept the newest 600 large trades; make sure the ones right at the buys are in.
    const near = await settle(
      getTokenSwapsInRange(c.address, isoMinute(entry.firstTime - NEAR_PAD), isoMinute(Math.min(entry.lastTime + NEAR_PAD, now - 60)), d.minUsd, recent),
      null,
    );
    if (near) trades = mergeSwaps(trades, near.trades);
    truncatedNote =
      near && !near.truncated
        ? "There were more than 600 large trades in the window. Read the latest 600 and every one within 15 minutes of this wallet's buys; earlier ones were not read."
        : "There were more than 600 large trades in the window. Read the latest 600; earlier ones were not read.";
  }
  const j = judgeWindow({ wallet, entry, minUsd: d.minUsd, trades, developer, holders: holderList });
  return { ...withEntry, ...j, story: `${d.entryLine} ${j.finding}`, truncated: range.truncated, truncatedNote };
}

/** The entry facts and the sentence that opens the card. Pure, so it can be tested. */
export function describeEntry(
  session: TokenSwap[],
  market: { priceUsd: number | null; supply: number | null; marketCapUsd?: number | null } | undefined,
  symbol: string,
) {
  const usdIn = session.reduce((a, b) => a + b.usd, 0);
  const tokensIn = session.reduce((a, b) => a + (b.tokenAmount ?? 0), 0);
  const avgPrice = tokensIn > 0 ? usdIn / tokensIn : (session.find((b) => b.priceUsd != null)?.priceUsd ?? null);
  // Market cap needs circulating supply, which CoinGecko gives only as market cap over price.
  // Without it, total supply gives FDV, and the label says so.
  const circulating = market?.marketCapUsd && market.marketCapUsd > 0 && market.priceUsd ? market.marketCapUsd / market.priceUsd : null;
  const supply = circulating ?? market?.supply ?? null;
  const entryBasis: "MC" | "FDV" = circulating ? "MC" : "FDV";
  const entryMc = avgPrice != null && supply ? avgPrice * supply : null;
  const first = session[0].time;
  const last = session[session.length - 1].time;
  const largestBuy = session.reduce((a, b) => (b.usd > a.usd ? b : a));
  const entry = { usd: usdIn, buys: session.length, firstTime: first, lastTime: last, avgPriceUsd: avgPrice, entryMc, entryBasis, largestTx: largestBuy.tx };
  const sinceEntryPct = avgPrice && market?.priceUsd != null ? (market.priceUsd / avgPrice - 1) * 100 : null;
  // "Large" scales with the token: 0.01% of its valuation at entry, between $250 and $20K.
  const minUsd = entryMc != null ? Math.round(Math.min(20_000, Math.max(250, entryMc * 0.0001))) : 500;
  const day = new Date(first * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const entryLine =
    `This wallet bought ${usdWords(usdIn)} of ${symbol}` +
    (entryMc != null ? ` at ${fmtMc(entryMc, entryBasis)}` : "") +
    (session.length > 1 ? ` across ${session.length} buys` : "") +
    ` on ${day}.`;
  return { entry, entryLine, minUsd, sinceEntryPct, liquidToken: (entryMc ?? 0) > 100_000_000 };
}

/** Who sold into the entry window, and the verdict that follows. Pure, so it can be tested. */
export function judgeWindow({
  wallet,
  entry,
  minUsd,
  trades,
  developer,
  holders,
}: {
  wallet: string;
  entry: { firstTime: number; lastTime: number };
  minUsd: number;
  trades: TokenSwap[];
  /** null when CoinGecko lists none or the info call failed: developer sells can't be told apart then */
  developer: string | null;
  /** [] when top holders didn't load: holder ranks can't be checked then */
  holders: TopHolder[];
}): Pick<PostMortem, "status" | "headline" | "sellers" | "rest" | "flow" | "during" | "roleDuring"> & { finding: string } {
  const first = entry.firstTime;
  const last = entry.lastTime;
  const dev = developer;
  const devKnown = !!dev;
  const holdersKnown = holders.length > 0;
  const ranks = new Map<string, TopHolder>(holders.map((h) => [h.address, h]));
  const others = trades.filter((t) => t.wallet !== wallet);
  const flow = {
    soldUsd: others.filter((t) => t.side === "sell").reduce((a, t) => a + t.usd, 0),
    boughtUsd: others.filter((t) => t.side === "buy").reduce((a, t) => a + t.usd, 0),
  };

  const byWallet = new Map<string, TokenSwap[]>();
  for (const t of others) {
    if (t.side !== "sell") continue;
    const arr = byWallet.get(t.wallet);
    if (arr) arr.push(t);
    else byWallet.set(t.wallet, [t]);
  }
  const sellers: Seller[] = [...byWallet.entries()].map(([w, ts]) => {
    const largest = ts.reduce((a, b) => (b.usd > a.usd ? b : a));
    const holder = ranks.get(w);
    const timing = timingOf(
      ts.map((t) => t.time),
      first,
      last,
    );
    return {
      wallet: w,
      role: w === dev ? "developer" : holder ? "top-holder" : "other",
      rank: holder?.rank ?? null,
      label: holder?.label ?? null,
      usd: ts.reduce((a, b) => a + b.usd, 0),
      count: ts.length,
      largestTx: largest.tx,
      largestUsd: largest.usd,
      timing: timing.text,
      during: timing.during,
    };
  });
  sellers.sort((a, b) => b.usd - a.usd);

  const devSeller = sellers.find((s) => s.role === "developer");
  const holderSellers = sellers.filter((s) => s.role === "top-holder");
  const bigOthers = sellers.filter((s) => s.role === "other" && s.usd >= minUsd * 2);
  const listed = [...(devSeller ? [devSeller] : []), ...holderSellers.slice(0, 3), ...bigOthers.slice(0, 3)];
  const unlisted = sellers.filter((s) => !listed.includes(s));
  const rest = { count: unlisted.length, usd: unlisted.reduce((a, s) => a + s.usd, 0) };
  const during = [devSeller, ...holderSellers].some((s) => s?.during);
  // Every holder that sold counts here, not only the three listed on the card.
  const roleDuring: RoleTiming = {
    developer: devSeller ? devSeller.during : null,
    holder: holderSellers.length ? holderSellers.some((s) => s.during) : null,
  };
  const when = (d: boolean) => (d ? "while this wallet was buying" : "within 2 hours of its buys");
  const min = usdWords(minUsd);
  const big = usdWords(minUsd * 2);

  let status: PostMortemStatus;
  let headline: string;
  let finding: string;
  if (devSeller || holderSellers.length) {
    status = "flagged";
    const parts: string[] = [];
    if (devSeller) parts.push(`the developer wallet sold ${usdWords(devSeller.usd)}`);
    for (const h of holderSellers.slice(0, 2)) parts.push(`top holder #${h.rank} sold ${usdWords(h.usd)}`);
    if (holderSellers.length > 2) {
      const more = holderSellers.slice(2);
      parts.push(`${more.length} more top-40 holder${more.length === 1 ? "" : "s"} sold ${usdWords(more.reduce((a, s) => a + s.usd, 0))}`);
    }
    finding = `In the 2 hours around its buys, ${andList(parts)}.`;
    headline = devSeller
      ? `The developer wallet sold ${when(devSeller.during)}`
      : `Top holder #${holderSellers[0].rank} sold ${when(holderSellers[0].during)}`;
  } else if (bigOthers.length) {
    status = "large-sellers";
    const sum = bigOthers.reduce((a, s) => a + s.usd, 0);
    const what =
      bigOthers.length === 1
        ? `one large wallet sold ${usdWords(sum)} in the 2 hours around its buys`
        : `${bigOthers.length} large wallets sold ${usdWords(sum)} between them in the 2 hours around its buys`;
    // Say no developer or holder sold only for the roles that were actually checked.
    const none =
      devKnown && holdersKnown
        ? `No developer or top-40 holder sale above ${min} around the entry`
        : holdersKnown
          ? `No top-40 holder sale above ${min} around the entry`
          : devKnown
            ? `No developer-wallet sale above ${min} around the entry`
            : null;
    finding = none
      ? `${none}, but ${what}.`
      : `${what[0].toUpperCase()}${what.slice(1)}. The developer wallet and top-40 holders couldn't be checked.`;
    headline = "Large wallets sold around the entry";
  } else if (rest.count) {
    // Wallets sold above the large-trade size, but none reached the large-seller bar.
    status = "smaller-sellers";
    finding =
      rest.count === 1
        ? `One wallet sold ${usdWords(rest.usd)} in trades above ${min} in the 2 hours around its buys, under the ${big} this check counts as a large seller.`
        : `${rest.count.toLocaleString("en-US")} wallets sold ${usdWords(rest.usd)} between them in trades above ${min} in the 2 hours around its buys, each under the ${big} this check counts as a large seller.`;
    headline = "Smaller wallets sold around the entry";
  } else {
    status = "clear";
    finding = `Nobody else sold more than ${min} in one trade in the 2 hours around its buys.`;
    headline = "No large sellers around the entry";
  }

  return { status, headline, finding, sellers: listed, rest, flow, during, roleDuring };
}

/**
 * Staked-SOL tokens trade at 1 to about 1.5 SOL. One whose symbol ends in "SOL"
 * and is priced in that band is staked SOL, not a memecoin someone exited.
 */
function looksLikeStakedSol(c: LossCandidate, m: MultiToken | undefined, solPrice: number | null): boolean {
  const sym = (c.symbol || m?.symbol || "").trim();
  if (!/sol$/i.test(sym) || m?.priceUsd == null || solPrice == null || solPrice <= 0) return false;
  const r = m.priceUsd / solPrice;
  return r >= 0.98 && r <= 1.6;
}

/** A dollar or euro coin outside NOT_A_POST_MORTEM: a stablecoin symbol priced at its peg (EUR/USD for euros). */
function looksLikeStablecoin(c: LossCandidate, m: MultiToken | undefined): boolean {
  const sym = (c.symbol || m?.symbol || "").trim();
  const p = m?.priceUsd;
  if (p == null) return false;
  if (/usd/i.test(sym)) return Math.abs(p - 1) < 0.05;
  if (/eur/i.test(sym)) return p >= 0.95 && p <= 1.35;
  return false;
}

/**
 * Cards for up to `max` losses. Pass a few more candidates than `max`: ones that
 * turn out to be staked SOL or stablecoins (by price) are dropped and the next loss moves up.
 */
export async function getPostMortems(wallet: string, candidates: LossCandidate[], max = 3): Promise<PostMortem[]> {
  await io();
  const now = Math.floor(Date.now() / 1000);
  if (!candidates.length) return [];
  const markets = await settle(getMultiTokens([...new Set([WSOL, ...candidates.map((c) => c.address)])].sort()), new Map<string, MultiToken>());
  const solPrice = markets.get(WSOL)?.priceUsd ?? null;
  const keep = candidates
    .filter((c) => !looksLikeStakedSol(c, markets.get(c.address), solPrice) && !looksLikeStablecoin(c, markets.get(c.address)))
    .slice(0, max);
  return Promise.all(keep.map((c) => examine(wallet, c, markets.get(c.address), now)));
}

const EXAMINED: PostMortemStatus[] = ["flagged", "large-sellers", "smaller-sellers", "clear"];

type VerdictCard = Pick<PostMortem, "status" | "during" | "devKnown" | "holdersKnown" | "sellers" | "token"> & Partial<Pick<PostMortem, "roleDuring">>;

/** A card's per-role timing, rebuilt from its listed sellers when the card predates `roleDuring`. */
function roleTimingOf(c: VerdictCard): RoleTiming {
  if (c.roleDuring) return c.roleDuring;
  const of = (role: SellerRole) => {
    const ss = (c.sellers ?? []).filter((s) => s.role === role);
    return ss.length ? ss.some((s) => !!s.during) : null;
  };
  return { developer: of("developer"), holder: of("top-holder") };
}

/**
 * Who sold and when, for flagged cards. Each role is "while this wallet was buying"
 * only when its own sales were inside the buy session, in every card where it
 * sold; otherwise "within 2 hours of its buys". One card joins roles with
 * "and"; several with "or", since each card may hold only one of them.
 */
function flaggedClause(flagged: VerdictCard[]): string {
  const DURING = "while this wallet was buying";
  const WINDOW = "within 2 hours of its buys";
  const state = (role: keyof RoleTiming): boolean | null => {
    const ts = flagged.map((c) => roleTimingOf(c)[role]).filter((t): t is boolean => t != null);
    return ts.length ? ts.every(Boolean) : null;
  };
  const dev = state("developer");
  const holder = state("holder");
  const join = flagged.length === 1 ? "and" : "or";
  if (dev == null && holder == null) {
    // Nothing says which role sold: name both, and claim "during" only when every card says so.
    return `the developer wallet or a top-40 holder sold ${flagged.every((c) => c.during) ? DURING : WINDOW}`;
  }
  if (holder == null) return `the developer wallet sold ${dev ? DURING : WINDOW}`;
  if (dev == null) return `a top-40 holder sold ${holder ? DURING : WINDOW}`;
  if (dev === holder) return `the developer wallet ${join} a top-40 holder sold ${dev ? DURING : WINDOW}`;
  const [inside, near] = dev ? ["the developer wallet", "a top-40 holder"] : ["a top-40 holder", "the developer wallet"];
  return `${inside} sold ${DURING} ${join} ${near} sold ${WINDOW}`;
}

/** "a", "a, or b", "a, b, or c" */
function orList(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")}, or ${parts[parts.length - 1]}`;
}

/**
 * The section's one-line verdict. Counts only the cards that were actually
 * examined; skipped ones (older entries, cut-short histories, failed calls) are
 * named with their own reason, never counted as clean. "While this wallet was buying"
 * only for a role whose own sale really was.
 * With `partial`, the losses are the biggest Scope found, not provably the wallet's biggest.
 */
export function postMortemVerdict(cards: VerdictCard[], opts: { partial?: boolean } = {}): string {
  const n = cards.length;
  const partial = !!opts.partial;
  const losses = (k: number) =>
    k === 1 ? (partial ? "the biggest loss Scope found" : "this wallet's biggest loss") : partial ? `the ${k} biggest losses Scope found` : `this wallet's ${k} biggest losses`;
  const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
  const examined = cards.filter((c) => EXAMINED.includes(c.status));
  const m = examined.length;

  const skipped = cards.filter((c) => !EXAMINED.includes(c.status));
  const why = orList(
    [
      skipped.some((c) => c.status === "no-entry") ? "bought more than 60 days ago" : null,
      skipped.some((c) => c.status === "cut-short") ? "too many trades to reach the entry" : null,
      skipped.some((c) => c.status === "unavailable") ? "trade history didn't load" : null,
    ].filter((x): x is string => !!x),
  );

  if (!m) {
    if (cards.every((c) => c.status === "no-entry")) return `${cap(losses(n))} ${n === 1 ? "was" : "were"} bought more than 60 days ago, beyond the trade history this check reads.`;
    if (cards.every((c) => c.status === "unavailable")) return "CoinGecko didn't return enough trade history to examine this wallet's entries just now.";
    return n === 1 ? `${cap(losses(1))} couldn't be checked (${why}).` : `None of ${losses(n)} could be checked (${why}).`;
  }

  const tail = skipped.length ? ` The other ${skipped.length === 1 ? "one" : skipped.length} couldn't be checked (${why}).` : "";

  const flagged = examined.filter((c) => c.status === "flagged");
  const large = examined.filter((c) => c.status === "large-sellers");
  const smaller = examined.filter((c) => c.status === "smaller-sellers");
  const rolesChecked = large.every((c) => c.devKnown && c.holdersKnown);
  const largeClause = rolesChecked
    ? "large wallets sold around the entry, none of them the developer or a top-40 holder"
    : "large wallets sold within 2 hours of its buys";

  if (m === 1) {
    const c = examined[0];
    // Name the clause once: "Scope found" already sits inside losses(n) when partial.
    const where = n === 1 ? `In ${losses(1)}` : `In ${c.token?.symbol || "one"}, the only one of ${losses(n)} ${partial ? "that could be checked" : "Scope could check"}`;
    let clause: string;
    if (c.status === "flagged") clause = flaggedClause([c]);
    else if (c.status === "large-sellers") clause = largeClause;
    else if (c.status === "smaller-sellers") clause = "no one sold enough to count as a large seller, though smaller wallets did sell around the entry";
    else clause = "nobody large was selling around the entry";
    return `${where}, ${clause}.${tail}`;
  }

  const of = m === n ? losses(n) : `the ${m} losses Scope could check`;
  // One in/of phrasing for every branch: "In 2 of this wallet's 3 biggest losses", "In both of...", "In all this wallet's 3 biggest losses".
  const inK = (k: number) => (k < m ? `In ${k} of ${of}` : m === 2 ? `In both of ${of}` : `In all ${of}`);
  const around = (k: number) => (k === m ? (m === 2 ? "both" : `all ${m}`) : k === 1 ? "one of them" : `${k} of them`);
  let lead: string;
  if (flagged.length) lead = `${inK(flagged.length)}, ${flaggedClause(flagged)}.`;
  else if (large.length) lead = `${inK(large.length)}, ${largeClause}.`;
  else if (smaller.length) lead = `No large sellers around the entries in ${of}, though smaller wallets sold around ${around(smaller.length)}.`;
  else lead = `Nobody large was selling around the entries in ${of}.`;
  return `${lead}${tail}`;
}

/**
 * Whether the post-mortem's losses are provably the wallet's biggest. True when
 * the whole PnL list was read, or when every card's loss is at least the
 * smallest of the 300 biggest buys (which were all read).
 */
export function lossesComplete(pnl: WalletSnapshot["pnl"], cards: Pick<PostMortem, "lossUsd">[]): boolean {
  if (!pnl) return false;
  if (pnl.complete) return true;
  return pnl.buyFloorUsd != null && cards.every((c) => -c.lossUsd >= pnl.buyFloorUsd!);
}

/** One sentence on how much of a long PnL list was read, or null when all of it was. */
export function pnlReadNote(pnl: WalletSnapshot["pnl"], covered: boolean): string | null {
  if (!pnl || pnl.complete) return null;
  const read = pnl.read.toLocaleString("en-US");
  const total = pnl.totalTokens != null ? pnl.totalTokens.toLocaleString("en-US") : null;
  const has = total ? `This wallet has PnL for ${total} tokens and Scope read ${read}` : `This wallet has more tokens than Scope read (${read})`;
  if (pnl.buyFloorUsd != null) {
    const floor = usdWords(pnl.buyFloorUsd);
    return covered
      ? `${has}, including every position with more than ${floor} bought, so no bigger loss is missing.`
      : `${has}, including every position with more than ${floor} bought; a loss under ${floor} could be missing.`;
  }
  return `${has}, so a bigger loss may be missing.`;
}

/** "Developer wallet", "Top holder #4", "Large wallet" */
export function sellerLabel(s: Seller): string {
  const n = sellerName(s);
  return n.replace(/^(the|a) /, "").replace(/^./, (c) => c.toUpperCase());
}
