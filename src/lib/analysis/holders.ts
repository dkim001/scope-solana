import { address as toAddress, isOffCurveAddress } from "@solana/kit";
import type { TopHolder } from "../cg/onchain";
import type { Holder, OwnerClass, OwnerKind } from "../solana/rpc";

/**
 * Honest holder profitability.
 *
 * Scope: the largest holders CoinGecko reports (top 40 on Solana), with pool
 * vaults, bonding curves, program accounts, burned tokens and labeled
 * exchanges removed. Multisig vaults the chain proves count as holders. A
 * program-derived owner the chain couldn't identify is left out and reported
 * on its own (unidentifiedPct). Everything is weighted by supply, not wallet
 * count, and wallets without a known cost basis (tokens received by transfer,
 * airdrops) are reported as unknown rather than assumed to be zero-cost.
 */

const POOLISH = /(raydium|meteora|orca|pump|bonding|curve|pool|vault|lp\b|liquidity|jupiter|amm|dex)/i;
const EXCHANGE = /(binance|coinbase|okx|bybit|kraken|kucoin|gate|mexc|bitget|htx|upbit|crypto\.com|exchange|hot wallet)/i;

export type HolderRow = TopHolder & {
  /** wallet and multisig rows are counted; program (pools, programs, burned, unidentified contracts) and exchange rows are not */
  kind: "wallet" | "multisig" | "program" | "exchange";
  /** The chain's classification of the address, when it was read */
  ownerKind?: OwnerKind;
  /** Display name for a non-wallet owner, e.g. "Raydium pool", "Burn address", "Unidentified contract" */
  ownerLabel?: string;
  costKnown: boolean;
  inProfit: boolean | null;
};

/** Supply shares (0..100) left out of the wallet figures, by reason. */
export type HolderExclusions = {
  pools: number;
  programs: number;
  burned: number;
  exchanges: number;
  /** Program-derived accounts that couldn't be identified: a team treasury, a vesting lock or a protocol vault */
  unidentified: number;
};

export type HolderAnalysis = {
  rows: HolderRow[];
  /** Supply share (0..100) of the included wallets */
  coveredPct: number;
  excludedPct: number;
  /** excludedPct split by reason */
  excluded: HolderExclusions;
  /** Shares of the included wallets' supply (0..1) */
  profitShare: number;
  underwaterShare: number;
  unknownShare: number;
  /** Range for "in profit" once unknown-cost supply is assigned to each side */
  profitRange: [number, number];
  /** Known-cost share of included supply (0..1). Drives confidence. */
  coverage: number;
  confidence: "high" | "medium" | "low";
  /**
   * Prices below which at least 25/50/75% of the included wallets' supply
   * would be underwater. Same base as profitShare/underwaterShare (all
   * included supply), counting only wallets with a known entry, so each level
   * is a floor. A share that known-cost supply can't reach is omitted.
   */
  breakEven: { q: number; price: number }[];
  walletCount: number;
  /** Top 10 included wallets, by supply share of total supply */
  top10Pct: number;
  top10Amount: number;
};

function offCurve(addr: string) {
  try {
    return isOffCurveAddress(toAddress(addr));
  } catch {
    return false;
  }
}

/** Which exclusion bucket a non-wallet row falls in. */
function exclusionOf(r: HolderRow): keyof HolderExclusions | null {
  if (r.kind === "wallet" || r.kind === "multisig") return null;
  if (r.kind === "exchange") return "exchanges";
  if (r.ownerKind === "burn") return "burned";
  if (r.ownerKind === "contract") return "unidentified";
  if (r.ownerKind === "program") return "programs";
  return "pools";
}

export function analyzeHolders(args: {
  top: TopHolder[];
  rpcHolders: Holder[] | null;
  /** Chain classification of CoinGecko holder addresses the RPC list doesn't cover (see classifyOwners) */
  ownerKinds?: Map<string, OwnerClass> | null;
  price: number;
  poolAddresses: string[];
  developerAddress: string | null;
}): HolderAnalysis | null {
  const { top, rpcHolders, price, poolAddresses } = args;
  if (!top.length || !(price > 0)) return null;
  // The chain's classification of each owner: the RPC's largest accounts first, then any extra lookups.
  const chain = new Map<string, OwnerClass>();
  for (const h of rpcHolders ?? []) if (h.owner && h.ownerKind && !chain.has(h.owner)) chain.set(h.owner, { kind: h.ownerKind, label: h.label });
  for (const [a, c] of args.ownerKinds ?? []) if (!chain.has(a)) chain.set(a, c);
  const pools = new Set(poolAddresses);

  const rows: HolderRow[] = top.map((h) => {
    const label = h.label ?? "";
    const c = chain.get(h.address);
    let kind: HolderRow["kind"];
    let ownerKind: OwnerKind | undefined = c?.kind;
    let ownerLabel: string | undefined = c?.kind !== "wallet" ? c?.label : undefined;
    if (pools.has(h.address)) {
      kind = "program";
      ownerKind = "pool";
      ownerLabel = ownerLabel ?? "Pool";
    } else if (c && c.kind !== "wallet" && c.kind !== "multisig" && c.kind !== "contract") {
      kind = "program"; // pool, program or burn, read from the chain
    } else if (EXCHANGE.test(label)) {
      kind = "exchange"; // customer funds, even when held in a multisig
    } else if (c?.kind === "multisig") {
      kind = "multisig"; // proven from the chain, so a "vault" label doesn't make it a pool
    } else if (POOLISH.test(label)) {
      kind = "program";
      ownerKind = "pool";
      ownerLabel = h.label ?? undefined;
    } else if (c?.kind === "contract" || (!c && offCurve(h.address))) {
      // A program-derived owner with no proof of who controls it, or one the chain wasn't asked about.
      kind = "program";
      ownerKind = "contract";
      ownerLabel = "Unidentified contract";
    } else {
      kind = "wallet";
    }
    const counted = kind === "wallet" || kind === "multisig";
    const costKnown = counted && h.avgBuyUsd != null && h.avgBuyUsd > 0 && (h.buys ?? 0) > 0;
    return {
      ...h,
      kind,
      ...(ownerKind ? { ownerKind } : {}),
      ...(ownerLabel ? { ownerLabel } : {}),
      costKnown,
      inProfit: costKnown ? (h.avgBuyUsd as number) < price : null,
    };
  });

  const wallets = rows.filter((r) => r.kind === "wallet" || r.kind === "multisig");
  const total = wallets.reduce((s, r) => s + r.amount, 0);
  if (total <= 0) return null;
  const profit = wallets.filter((r) => r.inProfit === true).reduce((s, r) => s + r.amount, 0);
  const under = wallets.filter((r) => r.inProfit === false).reduce((s, r) => s + r.amount, 0);
  const unknown = total - profit - under;
  const coverage = (profit + under) / total;

  // Break-even: sort known-cost wallets by entry, highest first. As price falls
  // through each entry, that wallet's supply goes underwater. Shares are of all
  // included supply (the same base as the profit/underwater bar), so a level is
  // only listed when known-cost supply alone reaches it.
  const known = wallets.filter((r) => r.costKnown).sort((a, b) => (b.avgBuyUsd as number) - (a.avgBuyUsd as number));
  const breakEven: { q: number; price: number }[] = [];
  for (const q of [0.25, 0.5, 0.75]) {
    let cum = 0;
    for (const r of known) {
      cum += r.amount;
      if (cum / total >= q) {
        breakEven.push({ q, price: r.avgBuyUsd as number });
        break;
      }
    }
  }

  const sumPct = (list: HolderRow[]) => list.reduce((s, r) => s + r.pct, 0);
  const top10 = wallets.slice(0, 10);

  const excluded: HolderExclusions = { pools: 0, programs: 0, burned: 0, exchanges: 0, unidentified: 0 };
  for (const r of rows) {
    const bucket = exclusionOf(r);
    if (bucket) excluded[bucket] += r.pct;
  }

  return {
    rows,
    coveredPct: sumPct(wallets),
    excludedPct: sumPct(rows.filter((r) => !wallets.includes(r))),
    excluded,
    profitShare: profit / total,
    underwaterShare: under / total,
    unknownShare: unknown / total,
    profitRange: [profit / total, (profit + unknown) / total],
    coverage,
    confidence: coverage >= 0.7 ? "high" : coverage >= 0.4 ? "medium" : "low",
    breakEven,
    walletCount: wallets.length,
    top10Pct: sumPct(top10),
    top10Amount: top10.reduce((s, r) => s + r.amount, 0),
  };
}

/**
 * If these tokens were sold into the pools at once, how far would price fall?
 * Constant-product estimate across combined liquidity. Real routing splits
 * across pools with different curves, so treat this as an order of magnitude.
 */
export function exitDrop(tokens: number, totalReserveUsd: number, price: number): number | null {
  if (!(tokens > 0) || !(totalReserveUsd > 0) || !(price > 0)) return null;
  const baseReserve = totalReserveUsd / 2 / price;
  const ratio = baseReserve / (baseReserve + tokens);
  return (1 - ratio * ratio) * 100;
}
