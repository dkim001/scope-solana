import type { TokenReport } from "../report";

/**
 * Mints whose price is a listed coin's by construction. Wrapped SOL is minted
 * and redeemed 1:1 for SOL, so its own "market cap" (the wrapped supply on
 * Solana times the price, about $0.9B) is not SOL's market cap (about $38B),
 * and a reader who opens SOL expects SOL's figures. A plain module, so client
 * components can read the facts the server attached.
 */

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

const TWINS: Record<string, { coinId: string; name: string }> = {
  [WSOL_MINT]: { coinId: "solana", name: "SOL" },
};

export const twinOf = (address: string): { coinId: string; name: string } | null => TWINS[address] ?? null;

export type TwinFacts = {
  /** The listed coin the cap figures come from ("solana") */
  coinId: string;
  /** Its ticker ("SOL") */
  name: string;
  /** The mint's own figure (wrapped supply times price), kept for the tooltips */
  wrappedCap: number | null;
  /** unix seconds: the first day of the coin's CoinGecko price history; null when it didn't load */
  listedSince: number | null;
  /** True when marketCap is the listed coin's; false when its figures didn't load and marketCap is still the wrapped supply's value */
  coinCap: boolean;
};

/** A report as the page shows it: for a twin mint, the cap figures are the listed coin's and `twin` says so. */
export type TokenView = TokenReport & { twin?: TwinFacts };
