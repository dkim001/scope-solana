/**
 * View-model types for /kols. Client-safe (types only). Rows point into two
 * shared lookups, `KolRef[]` by KOL index and `TokenMap` by mint, so the page
 * payload carries each name and token once.
 */

export type KolRef = {
  wallet: string;
  name: string;
  twitter: string | null;
  initials: string;
  /** X profile picture (kolscan's copy), then unavatar.io's mirror; null when neither exists */
  avatar: string | null;
  avatarFallback: string | null;
};

export type TokenRef = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  /** Market cap, or FDV when CoinGecko has none (capIsFdv) */
  capUsd: number | null;
  capIsFdv: boolean;
};

export type TokenMap = Record<string, TokenRef>;

export type Signal = { label: string; detail: string };

export type BuyingRow = {
  mint: string;
  /** KOL indexes, biggest buyer first */
  buyers: number[];
  /** KOL indexes, biggest seller first */
  sellers: number[];
  boughtUsd: number;
  soldUsd: number;
  liquidityUsd: number | null;
  lastTime: number;
  /** Hidden by default: thin liquidity or strong rug signals */
  hidden: boolean;
  signal: Signal | null;
};

export type TradeRow = {
  id: string;
  /** KOL index */
  k: number;
  t: number;
  side: "buy" | "sell";
  usd: number;
  mint: string;
  /** Trades merged into this row (consecutive, same token and side); absent for one */
  n?: number;
};

export type BoardRow = {
  /** KOL index */
  k: number;
  trades: number;
  tokens: number;
  boughtUsd: number;
  soldUsd: number;
  lastTime: number;
  /** The wallet made more than 300 swaps; only the latest 300 (back to `since`) were read */
  capped: boolean;
  since: number | null;
  recent: TradeRow[];
};
