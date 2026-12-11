import { isPartialValuation, type Holding, type WalletSnapshot } from "@/lib/wallet-report";

/**
 * Spam and dust: which balances the dossier lists and which it hides. Pure, so
 * the header, the composition, the heat map and the holdings table all read
 * the same split and the same totals.
 *
 * Spam (hidden, left out of the total):
 *   - the name or symbol carries a web address, or words used to lure clicks
 *     (claim, visit, airdrop, reward, voucher, bonus, giveaway, redeem)
 *   - CoinGecko has no price for it (a price that failed to load is not spam)
 *   - its pools hold under $1,000, or the position is too big for its pool to
 *     sell into
 * Dust (hidden, counted in the total): priced and sellable, but worth under $1
 * or under 0.01% of the wallet.
 */

export const SPAM_RULES = [
  "a web address, or words like claim, visit, airdrop or reward, in the name or symbol",
  "no CoinGecko price",
  "under $1,000 of liquidity, or too large for its pool to sell into",
] as const;
export const DUST_RULES = ["worth under $1", "under 0.01% of the wallet"] as const;

const URL_RE = /(https?:|www\.|t\.me\/|\.(com|io|xyz|net|org|app|fun|site|top|cc|gg|vip|club|live|info|pro|to|ly|link|claim)\b)/i;
const LURE_RE = /\b(claim|claims|visit|airdrop|airdrops|reward|rewards|voucher|bonus|giveaway|redeem)\b/i;
const LIQ_FLOOR = 1_000;
const DUST_USD = 1;
const DUST_SHARE = 0.0001;

export type HiddenReason = "lure" | "no-price" | "no-liquidity" | "thin" | "under-1" | "tiny-share";

export const REASON_TEXT: Record<HiddenReason, string> = {
  lure: "Link or lure in name",
  "no-price": "No CoinGecko price",
  "no-liquidity": "Under $1K liquidity",
  thin: "Too thin to sell into",
  "under-1": "Under $1",
  "tiny-share": "Under 0.01% of wallet",
};

export type Hidden = { h: Holding; reason: HiddenReason };

export type Portfolio = {
  /** Listed positions, most valuable first; price failures sit at the end */
  listed: Holding[];
  spam: Hidden[];
  dust: Hidden[];
  /** Value of listed plus dust: the wallet total every share is measured against */
  total: number | null;
  change24hUsd: number | null;
  change24hPct: number | null;
  /** Listed tokens (SOL excluded) */
  tokenCount: number;
  /** Token balances that got a CoinGecko price, SOL excluded */
  pricedTokens: number;
  /** Token balances never sent for pricing (busy wallets) */
  skipped: number;
  /** Figures cover only part of the wallet (failed prices, SOL gaps) */
  partial: boolean;
  sol: Holding | undefined;
};

function lure(h: Holding): boolean {
  const text = `${h.symbol} ${h.name}`;
  return URL_RE.test(text) || LURE_RE.test(text);
}

export function readPortfolio(s: WalletSnapshot): Portfolio {
  const spam: Hidden[] = [];
  const keep: Holding[] = [];
  for (const h of s.holdings) {
    if (h.isSol) {
      keep.push(h);
      continue;
    }
    let reason: HiddenReason | null = null;
    if (lure(h)) reason = "lure";
    else if (s.pricesOk && h.priceUsd == null && !h.priceFailed) reason = "no-price";
    else if (h.liquidityUsd != null && h.liquidityUsd < LIQ_FLOOR) reason = "no-liquidity";
    else if (h.thin) reason = "thin";
    if (reason) spam.push({ h, reason });
    else keep.push(h);
  }

  const valued = keep.filter((h) => h.valueUsd != null);
  const sum = valued.reduce((a, h) => a + (h.valueUsd ?? 0), 0);
  const total = valued.length ? sum : s.rpcOk && s.solOk && s.holdings.length === 0 ? 0 : null;

  const dust: Hidden[] = [];
  const listed: Holding[] = [];
  for (const h of keep) {
    if (!h.isSol && h.valueUsd != null && h.valueUsd < DUST_USD) dust.push({ h, reason: "under-1" });
    else if (!h.isSol && h.valueUsd != null && total && h.valueUsd / total < DUST_SHARE) dust.push({ h, reason: "tiny-share" });
    else listed.push(h);
  }
  listed.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  const moved = valued.filter((h) => h.impactUsd != null);
  const change24hUsd = moved.length ? moved.reduce((a, h) => a + (h.impactUsd ?? 0), 0) : total === 0 ? 0 : null;
  const base = total != null && change24hUsd != null ? total - change24hUsd : null;
  const change24hPct = base && base > 0 && change24hUsd != null ? (change24hUsd / base) * 100 : null;

  return {
    listed,
    spam,
    dust,
    total,
    change24hUsd,
    change24hPct,
    tokenCount: listed.filter((h) => !h.isSol).length,
    pricedTokens: s.holdings.filter((h) => !h.isSol && h.valueUsd != null).length,
    skipped: Math.max(0, s.tokenBalances - s.pricedAttempted),
    partial: isPartialValuation(s),
    sol: s.holdings.find((h) => h.isSol),
  };
}
