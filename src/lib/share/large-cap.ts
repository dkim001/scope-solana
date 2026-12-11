/**
 * Large caps (v5.1): wrapped SOL, the main stables, liquid staking tokens,
 * Solana's core majors, anything with more than $5M of confirmed liquidity,
 * and anything CoinGecko ranks in its top 200 by market cap. For these a
 * modelled "sell $X and the price falls Y%" from Solana pool liquidity alone
 * misleads (most of the trading is elsewhere), so the token rail drops its
 * Sell size section and exit-check lead, and the share card and post skip the
 * exit check. A plain module, so client code can use the sync rule.
 */

const MAJOR_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", // JTO
  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", // PYTH
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
]);

export const LARGE_CAP_RANK = 200;
const LARGE_CAP_LIQUIDITY = 5_000_000;

type LargeCapInput = { address: string; liquidityUsd: number; liquidityUnconfirmed: boolean };

/** The rule without CoinGecko's rank: a major mint, or more than $5M of confirmed liquidity. */
export function isLargeCapSync(r: LargeCapInput): boolean {
  return MAJOR_MINTS.has(r.address) || (!r.liquidityUnconfirmed && r.liquidityUsd > LARGE_CAP_LIQUIDITY);
}

/** The full rule: the sync rule, or a CoinGecko market cap rank inside the top 200. */
export function isLargeCap(r: LargeCapInput, rank: number | null): boolean {
  return isLargeCapSync(r) || (rank != null && rank > 0 && rank <= LARGE_CAP_RANK);
}
