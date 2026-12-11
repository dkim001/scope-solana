import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError, HAS_PRO } from "./client";
import type { WalletTokenPnl } from "./onchain";

/**
 * Wallet-side CoinGecko fetchers (Analyst plan): a wallet's swaps, token trades
 * inside a time window, value-ranked balances and extra PnL pages. Same rules as
 * onchain.ts: `use cache`, plain objects, null on permanent failures (400/401/
 * 403/404/422) so pages degrade, and transient failures (429/5xx) throw so they
 * are never cached.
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

/** A swap seen from one token's side: "buy" means the token was received. */
export type TokenSwap = {
  time: number;
  tx: string;
  wallet: string;
  side: "buy" | "sell";
  usd: number;
  priceUsd: number | null;
  tokenAmount: number | null;
  pool: string | null;
  dex: string | null;
};

type Attrs = Record<string, unknown>;
type RawTrade = { attributes: Attrs };
type RawTradePage = { data: RawTrade[]; meta?: { next_cursor?: string | null } };

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

function toSwap(a: Attrs, token: string): TokenSwap | null {
  const isBuy = a.to_token_address === token;
  const isSell = a.from_token_address === token;
  const tx = str(a.tx_hash);
  const wallet = str(a.tx_from_address);
  const time = Date.parse(String(a.block_timestamp));
  if ((!isBuy && !isSell) || !tx || !wallet || !Number.isFinite(time)) return null;
  return {
    time: Math.floor(time / 1000),
    tx,
    wallet,
    side: isBuy ? "buy" : "sell",
    usd: num(a.volume_in_usd) ?? 0,
    priceUsd: num(isBuy ? a.price_to_in_usd : a.price_from_in_usd),
    tokenAmount: num(isBuy ? a.to_token_amount : a.from_token_amount),
    pool: str(a.pool_address),
    dex: str(a.pool_dex),
  };
}

/** Pages of wallet trades read per window (300 each, newest first). */
const WALLET_TRADE_PAGES = 4;

/**
 * One wallet's swaps of one token inside a window of at most 30 days, oldest
 * first. `from` and `to` are ISO strings ("YYYY-MM-DDTHH:MM", UTC). The API
 * returns newest first, 300 per page, so a busy wallet's older buys sit on later
 * pages: follow the cursor for up to 4 pages (1,200 trades). `truncated` says
 * whether older trades in the window were left unread; `read` counts the trades
 * the API returned, so a window cut short by a refused page isn't described as
 * holding 1,200 trades.
 */
export async function getWalletTokenSwapsPaged(
  wallet: string,
  token: string,
  from: string,
  to: string,
): Promise<{ swaps: TokenSwap[]; truncated: boolean; read: number } | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const swaps: TokenSwap[] = [];
  let read = 0;
  let cursor: string | null = null;
  for (let page = 0; page < WALLET_TRADE_PAGES; page++) {
    const raw: RawTradePage | null = await soft(() =>
      cg.onchain<RawTradePage>(`${NET}/wallets/${wallet}/trades`, { token, from, to, per_page: 300, cursor }),
    );
    if (!raw) {
      if (page === 0) return null;
      // A later page refused: keep what was read and say the window was cut short.
      return { swaps: swaps.sort((a, b) => a.time - b.time), truncated: true, read };
    }
    read += raw.data.length;
    for (const t of raw.data) {
      const s = toSwap(t.attributes, token);
      if (s) swaps.push(s);
    }
    cursor = raw.meta?.next_cursor ?? null;
    if (!cursor) break;
  }
  return { swaps: swaps.sort((a, b) => a.time - b.time), truncated: !!cursor, read };
}

/** getWalletTokenSwapsPaged without the truncation flag. */
export async function getWalletTokenSwaps(wallet: string, token: string, from: string, to: string): Promise<TokenSwap[] | null> {
  return (await getWalletTokenSwapsPaged(wallet, token, from, to))?.swaps ?? null;
}

/**
 * Every trade of a token, across all pools, inside a window, above a USD size.
 * Reads up to two pages (600 trades), newest first as the API returns them, so
 * when `truncated` is true the oldest trades in the window are the ones missing.
 * Windows that ended a while ago never change, so they cache for hours.
 */
export async function getTokenSwapsInRange(
  token: string,
  from: string,
  to: string,
  minUsd: number,
  recent: boolean,
): Promise<{ trades: TokenSwap[]; truncated: boolean } | null> {
  "use cache";
  if (recent) cacheLife("minutes");
  else cacheLife("hours");
  if (!HAS_PRO) return null;
  const trades: TokenSwap[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 2; page++) {
    const raw: RawTradePage | null = await soft(() =>
      cg.onchain<RawTradePage>(`${NET}/tokens/${token}/trades/range`, {
        from,
        to,
        trade_volume_in_usd_greater_than: minUsd,
        per_page: 300,
        cursor,
      }),
    );
    if (!raw) return page === 0 ? null : { trades, truncated: true };
    for (const t of raw.data) {
      const s = toSwap(t.attributes, token);
      if (s) trades.push(s);
    }
    cursor = raw.meta?.next_cursor ?? null;
    if (!cursor) break;
  }
  return { trades: trades.sort((a, b) => a.time - b.time), truncated: !!cursor };
}

export type RankedBalance = { mint: string; symbol: string; valueUsd: number | null };

/**
 * The wallet's Solana holdings worth at least $1, most valuable first. Used only
 * to decide which RPC balances to price first when a wallet holds hundreds of
 * airdropped tokens; amounts themselves always come from Solana RPC.
 */
export async function getRankedBalances(wallet: string): Promise<RankedBalance[] | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: { balances?: Attrs[] } } }>(`/wallets/${wallet}/balances`, {
      networks: "solana",
      token_type: "non_native",
      sort: "value_usd_desc",
      value_usd_min: 1,
      per_page: 100,
    }),
  );
  if (!raw) return null;
  return (raw.data.attributes.balances ?? []).flatMap((b) => {
    const mint = str(b.address);
    return mint ? [{ mint, symbol: str(b.symbol) ?? "", valueUsd: num(b.value_usd) }] : [];
  });
}

/** Orders the PnL endpoint accepts. The default is realized_pnl_usd_desc, which puts the worst realized losses last. */
export type PnlSort = "realized_pnl_usd_desc" | "unrealized_pnl_usd_desc" | "total_buy_usd_desc" | "total_sell_usd_desc";

/** Pages after the first of the wallet PnL list (page 1 comes from getWalletPnl). */
export async function getWalletPnlPage(wallet: string, page: number, sort?: PnlSort): Promise<WalletTokenPnl[] | null> {
  return (await getWalletPnlSorted(wallet, page, sort))?.tokens ?? null;
}

/**
 * One page of the wallet PnL list in a chosen order, with the total number of
 * tokens CoinGecko has PnL for (`total_tokens`), so callers can say how much
 * of the list they read.
 */
export async function getWalletPnlSorted(
  wallet: string,
  page: number,
  sort?: PnlSort,
): Promise<{ tokens: WalletTokenPnl[]; totalTokens: number | null } | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw = await soft(() =>
    cg.onchain<{ data: { attributes: { token_stats?: Attrs[]; total_tokens?: unknown } } }>(`/wallets/${wallet}/pnl`, {
      networks: "solana",
      per_page: 300,
      page,
      sort,
    }),
  );
  if (!raw) return null;
  const tokens = (raw.data.attributes.token_stats ?? []).map((t) => ({
    address: String(t.address ?? ""),
    name: String(t.name ?? ""),
    symbol: String(t.symbol ?? ""),
    realizedUsd: num(t.realized_pnl_usd),
    unrealizedUsd: num(t.unrealized_pnl_usd),
    avgBuyUsd: num(t.average_buy_price_usd),
    avgSellUsd: num(t.average_sell_price_usd),
    buys: num(t.total_buy_count) ?? 0,
    sells: num(t.total_sell_count) ?? 0,
    boughtUsd: num(t.total_buy_usd),
    soldUsd: num(t.total_sell_usd),
  }));
  return { tokens, totalTokens: num(raw.data.attributes.total_tokens) };
}

/** One wallet swap, netted per transaction (routing legs removed). */
export type WalletTrade = {
  /** unix seconds */
  time: number;
  tx: string;
  /** "buy" received a non-quote token, "sell" sent one, "swap" moved between quote tokens (SOL, stables) */
  side: "buy" | "sell" | "swap";
  /** The token the row is about: the non-quote token, or the received token on a swap */
  mint: string;
  amount: number | null;
  /** The other side: what was paid (buy) or received (sell, swap) */
  otherMint: string | null;
  otherAmount: number | null;
  usd: number;
  dex: string | null;
};

/** SOL and stablecoins: the side a trade is paid in, not the token it is about. */
export const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
]);

/**
 * Net the legs of one transaction: a token received and not sent was bought, a
 * token sent and not received was sold, a token on both sides is a routing leg.
 */
function netTx(tx: string, legs: Attrs[]): WalletTrade | null {
  const net = new Map<string, number>();
  let usd = 0;
  let time = 0;
  let dex: string | null = null;
  for (const a of legs) {
    const from = str(a.from_token_address);
    const to = str(a.to_token_address);
    const fa = num(a.from_token_amount) ?? 0;
    const ta = num(a.to_token_amount) ?? 0;
    if (from) net.set(from, (net.get(from) ?? 0) - fa);
    if (to) net.set(to, (net.get(to) ?? 0) + ta);
    usd = Math.max(usd, num(a.volume_in_usd) ?? 0);
    const t = Date.parse(String(a.block_timestamp));
    if (Number.isFinite(t)) time = Math.max(time, Math.floor(t / 1000));
    dex ??= str(a.pool_dex);
  }
  if (!time) return null;
  // Legs that cancel out (within rounding) are routing hops.
  const moved = [...net.entries()].filter(([, v]) => Math.abs(v) > 1e-9);
  const gotList = moved.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const sentList = moved.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
  const got = gotList.find(([m]) => !QUOTE_MINTS.has(m));
  const sent = sentList.find(([m]) => !QUOTE_MINTS.has(m));
  if (got) {
    const paid = sentList.find(([m]) => m !== got[0]);
    return { time, tx, side: "buy", mint: got[0], amount: got[1], otherMint: paid?.[0] ?? null, otherAmount: paid ? -paid[1] : null, usd, dex };
  }
  if (sent) {
    const recv = gotList.find(([m]) => m !== sent[0]);
    return { time, tx, side: "sell", mint: sent[0], amount: -sent[1], otherMint: recv?.[0] ?? null, otherAmount: recv?.[1] ?? null, usd, dex };
  }
  const recv = gotList[0];
  const paid = sentList[0];
  if (!recv) return null;
  return { time, tx, side: "swap", mint: recv[0], amount: recv[1], otherMint: paid?.[0] ?? null, otherAmount: paid ? -paid[1] : null, usd, dex };
}

/**
 * A wallet's latest swaps over CoinGecko's default window (the last 7 days),
 * one page of up to 300 rows, netted per transaction, newest first. `truncated`
 * says the page was full, so older swaps in the window were not read. Null on a
 * permanent refusal or without the Analyst plan.
 */
export async function getWalletTrades(wallet: string): Promise<{ trades: WalletTrade[]; rows: number; truncated: boolean } | null> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_PRO) return null;
  const raw: RawTradePage | null = await soft(() => cg.onchain<RawTradePage>(`${NET}/wallets/${wallet}/trades`, { per_page: 300 }));
  if (!raw) return null;
  const byTx = new Map<string, Attrs[]>();
  for (const t of raw.data) {
    const a = t.attributes;
    if (a.is_anomalous === true) continue;
    const tx = str(a.tx_hash);
    if (!tx) continue;
    const list = byTx.get(tx);
    if (list) list.push(a);
    else byTx.set(tx, [a]);
  }
  const trades: WalletTrade[] = [];
  for (const [tx, legs] of byTx) {
    const t = netTx(tx, legs);
    if (t) trades.push(t);
  }
  trades.sort((a, b) => b.time - a.time);
  return { trades, rows: raw.data.length, truncated: !!raw.meta?.next_cursor && raw.data.length >= 300 };
}
