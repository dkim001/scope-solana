import "server-only";
import { screenPool, type ScreenResult } from "@/lib/analysis/screen";
import { BUYING_DETAILED, getKolSweep, type KolSweep, type TokenMeta } from "@/lib/cg/kols";
import { MIN_BUYER_USD, type FeedLeg } from "@/lib/kols/aggregate";
import { KOLS, kolAvatar, kolAvatarFallback, kolDisplayName, kolInitials, type KolStatus } from "@/lib/kols/list";
import { decodeEntities } from "@/components/wallet/fmt";
import type { BoardRow, BuyingRow, KolRef, Signal, TokenMap, TokenRef, TradeRow } from "./types";

/** Tokens under this liquidity are hidden from "What KOLs are buying" by default. */
export const THIN_LIQUIDITY_USD = 10_000;
/**
 * Rows sent to the page: the tokens with the most buyers whose details were
 * looked up and screened. The table pages through them 12 at a time and states
 * the total past this cut.
 */
const MAX_BUYING = BUYING_DETAILED;

export type KolsView = {
  status: KolStatus;
  asOf: number;
  newest: number;
  total: number;
  /** Every tracked KOL, by index */
  kols: KolRef[];
  tokens: TokenMap;
  loadedCount: number;
  /** KOL indexes whose wallet didn't load */
  failed: number[];
  /** KOL indexes of loaded wallets with no swaps in the window */
  quiet: number[];
  board: BoardRow[];
  buying: BuyingRow[];
  /** Tokens with two or more KOL buyers in all, including those past MAX_BUYING */
  buyingTotal: number;
  feed: TradeRow[];
  /** The most-bought token, for the sentence */
  top: { mint: string; symbol: string; buyers: number; sellers: number }[];
  totals: { wallets: number; trades: number; tokens: number; boughtUsd: number; soldUsd: number; rows: number };
  /** Wallets that hit the 300-swap page; `cutoff` is the latest point any of them reaches back to */
  capped: { count: number; cutoff: number | null };
  metaFailed: number;
};

const shortMint = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;

const KOL_REFS: KolRef[] = KOLS.map((k) => ({
  wallet: k.wallet,
  name: kolDisplayName(k),
  twitter: k.twitter,
  initials: kolInitials(k),
  avatar: kolAvatar(k),
  avatarFallback: kolAvatarFallback(k),
}));

function token(mint: string, m: TokenMeta | undefined): TokenRef {
  return {
    mint,
    symbol: decodeEntities(m?.symbol) || shortMint(mint),
    name: decodeEntities(m?.name),
    image: m?.image ?? null,
    capUsd: m?.capUsd ?? null,
    capIsFdv: m?.capIsFdv ?? false,
  };
}

const usdShort = (v: number) => {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${Math.round(v)}`;
};

function screen(m: TokenMeta | undefined): ScreenResult {
  try {
    return screenPool({
      candles: null,
      change24h: null,
      volume24hUsd: m?.volume24hUsd ?? null,
      capUsd: m?.capUsd ?? null,
      liquidityUsd: m?.liquidityUsd ?? null,
      trades24h: null,
      traders24h: null,
      ageHours: null,
      feeTierPct: null,
      solPriceUsd: null,
      suspiciousReports: null,
      gtScore: null,
    });
  } catch {
    return { level: "clear", signals: [] };
  }
}

function buyingRows(s: KolSweep): BuyingRow[] {
  return s.buying.slice(0, MAX_BUYING).map((b) => {
    const m = s.meta[b.mint];
    const liq = m?.liquidityUsd ?? null;
    const thin = liq != null && liq < THIN_LIQUIDITY_USD;
    const sc = screen(m);
    const strong = sc.signals.find((x) => x.strength === "strong");
    let signal: Signal | null = null;
    if (thin)
      signal = {
        label: "Thin liquidity",
        detail: `${usdShort(liq)} of liquidity across its pools, under the ${usdShort(THIN_LIQUIDITY_USD)} bar (CoinGecko).`,
      };
    else if (strong) signal = { label: strong.label, detail: strong.detail };
    else if (sc.signals[0]) signal = { label: sc.signals[0].label, detail: sc.signals[0].detail };
    return {
      mint: b.mint,
      buyers: b.buyers,
      sellers: b.sellers,
      boughtUsd: b.boughtUsd,
      soldUsd: b.soldUsd,
      liquidityUsd: liq,
      lastTime: b.lastTime,
      hidden: thin || sc.level === "likely-rug",
      signal,
    };
  });
}

const trade = (l: FeedLeg): TradeRow => ({
  id: `${l.w}:${l.tx.slice(0, 16)}:${l.mint.slice(0, 8)}:${l.side}`,
  k: l.w,
  t: l.t,
  side: l.side,
  usd: l.usd,
  mint: l.mint,
  ...(l.n && l.n > 1 ? { n: l.n } : {}),
});

/** Everything /kols renders, derived from the shared cached sweep. Never throws. */
export async function getKolsView(): Promise<KolsView> {
  let s: KolSweep;
  try {
    s = await getKolSweep();
  } catch {
    s = { status: "unavailable" } as KolSweep;
  }
  const base: KolsView = {
    status: s.status,
    asOf: 0,
    newest: 0,
    total: KOLS.length,
    kols: KOL_REFS,
    tokens: {},
    loadedCount: 0,
    failed: [],
    quiet: [],
    board: [],
    buying: [],
    buyingTotal: 0,
    feed: [],
    top: [],
    totals: { wallets: 0, trades: 0, tokens: 0, boughtUsd: 0, soldUsd: 0, rows: 0 },
    capped: { count: 0, cutoff: null },
    metaFailed: 0,
  };
  if (s.status !== "ok") return base;

  const active = s.board.filter((b) => b.trades > 0);
  const board: BoardRow[] = active
    .map((b) => ({
      k: b.w,
      trades: b.trades,
      tokens: b.tokens,
      boughtUsd: b.boughtUsd,
      soldUsd: b.soldUsd,
      lastTime: b.lastTime ?? 0,
      capped: b.capped,
      since: b.since,
      recent: (s.recentByKol[b.w] ?? []).map(trade),
    }))
    .sort((a, b) => b.boughtUsd + b.soldUsd - (a.boughtUsd + a.soldUsd));
  const buying = buyingRows(s);
  const feed = s.feed.map(trade);

  const tokens: TokenMap = {};
  const use = (mint: string) => {
    if (!tokens[mint]) tokens[mint] = token(mint, s.meta[mint]);
  };
  buying.forEach((b) => use(b.mint));
  feed.forEach((t) => use(t.mint));
  board.forEach((b) => b.recent.forEach((t) => use(t.mint)));

  const first = s.buying[0];
  const top = first
    ? s.buying
        .filter((b) => b.buyers.length === first.buyers.length)
        .slice(0, 3)
        .map((b) => ({ mint: b.mint, symbol: tokens[b.mint]?.symbol ?? shortMint(b.mint), buyers: b.buyers.length, sellers: b.sellers.length }))
    : [];

  const cappedRows = active.filter((b) => b.capped);
  return {
    ...base,
    asOf: s.asOf,
    newest: s.newest,
    tokens,
    loadedCount: s.loaded.length,
    failed: s.failed,
    quiet: s.board.filter((b) => b.trades === 0).map((b) => b.w),
    board,
    buying,
    buyingTotal: s.buying.length,
    feed,
    top,
    totals: {
      wallets: active.length,
      trades: active.reduce((n, b) => n + b.trades, 0),
      tokens: Object.keys(s.byMint).length,
      boughtUsd: active.reduce((n, b) => n + b.boughtUsd, 0),
      soldUsd: active.reduce((n, b) => n + b.soldUsd, 0),
      rows: s.rows,
    },
    capped: {
      count: cappedRows.length,
      cutoff: cappedRows.reduce<number | null>((m, b) => (b.since != null && (m === null || b.since > m) ? b.since : m), null),
    },
    metaFailed: s.metaFailed,
  };
}

export { MIN_BUYER_USD };
