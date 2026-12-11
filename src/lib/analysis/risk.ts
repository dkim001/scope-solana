import type { Pool, TokenInfo } from "../cg/onchain";
import type { Holder, MintFacts } from "../solana/rpc";
import type { HolderAnalysis } from "./holders";
import { duration, fmtPct, fmtUsd } from "../format";

export type RiskLevel = "ok" | "caution" | "danger" | "unknown";

const UNKNOWN_NOUN: Record<string, string> = {
  mint: "the mint authority",
  freeze: "the freeze authority",
  concentration: "holder concentration",
  liquidity: "liquidity",
};

function listJoin(xs: string[], word = "or"): string {
  if (xs.length <= 1) return xs[0] ?? "";
  if (xs.length === 2) return `${xs[0]} ${word} ${xs[1]}`;
  return `${xs.slice(0, -1).join(", ")} ${word} ${xs.at(-1)}`;
}

export type RiskCheck = {
  id: string;
  label: string;
  level: RiskLevel;
  /** One plain-English sentence */
  verdict: string;
  /** Short value shown on the right, e.g. "62%" */
  value?: string;
  source: "Solana RPC" | "CoinGecko" | "Computed";
};

export type RiskSnapshot = {
  checks: RiskCheck[];
  dangers: number;
  cautions: number;
  headline: string;
  /**
   * How far the price would fall after selling these USD amounts into the
   * combined liquidity (spot move, the same model as the Exit check). pct is
   * null when there is no liquidity data.
   */
  impact: { usd: number; pct: number | null }[];
  /** Share of supply held by the largest wallets (concentration.count of them) that are not pool or program accounts */
  top10Wallets: number | null;
  /** The figure behind the concentration row and the Exit check: its basis, how many wallets it sums and what it leaves out */
  concentration: Concentration | null;
};

/**
 * False for pools whose reserve can't be real: a fake-priced token makes
 * reserve_in_usd run into the billions while almost nothing trades. Such pools
 * are left out of liquidity totals and main-pool picks.
 */
export function isPlausiblePool(p: Pick<Pool, "reserveUsd" | "volume" | "txns">): boolean {
  const reserve = p.reserveUsd ?? 0;
  if (!(reserve > 0)) return false;
  const volume = p.volume.h24 ?? 0;
  const txns = p.txns.h24.buys + p.txns.h24.sells;
  return !(reserve >= 1_000_000 && reserve > 100 * volume && txns < 500);
}

/** Spot-price fall (percent) above which a $5K sell is a red flag, and above which it is worth watching. */
export const IMPACT_DANGER = 20;
export const IMPACT_CAUTION = 6;

/**
 * Percent the spot price falls after selling `sellUsd` into `totalReserveUsd`
 * of liquidity. Constant-product approximation: the quote side holds about half
 * the reserve, and the price after the sell is p * (Q / (Q + X))^2, which is
 * the same model exitDrop uses. Null when there is no liquidity data.
 */
export function sellImpactPct(sellUsd: number, totalReserveUsd: number): number | null {
  const quote = totalReserveUsd / 2;
  if (!(quote > 0) || !(sellUsd >= 0)) return null;
  const ratio = quote / (quote + sellUsd);
  return (1 - ratio * ratio) * 100;
}

/**
 * The one "10 largest wallets" figure, shared by the concentration check and
 * the Exit check so the two never disagree.
 *  - labeled: CoinGecko's top holders with pools, programs, burned tokens,
 *    labeled exchanges and unidentified contract accounts removed
 *  - chain: the RPC's 20 largest token accounts, merged by owner, with pools,
 *    programs, burned tokens and unidentified contract accounts removed;
 *    exchange wallets can't be told apart here
 *  - distribution: CoinGecko's top-10 share, which counts pools and exchanges
 * Multisig vaults the chain proves count as wallets in both.
 */
export type Concentration = {
  pct: number;
  /** Tokens those wallets hold; null for the distribution basis */
  tokens: number | null;
  /** How many wallets the figure sums (10 unless fewer were visible) */
  count: number;
  basis: "labeled" | "chain" | "distribution";
  /** What was left out among the holders seen, as plural nouns ("pools", "programs", "burned tokens", "exchanges"). Empty for distribution. */
  excluded?: string[];
  /**
   * Share of supply (0..100) in program-derived accounts that couldn't be
   * identified (a team treasury, a vesting lock or a protocol vault). Left out
   * of pct and reported beside it.
   */
  unidentifiedPct?: number;
};

const EXCLUDED_NOUNS = [
  ["pools", "pools"],
  ["programs", "programs"],
  ["burned", "burned tokens"],
  ["exchanges", "exchanges"],
] as const;

export function pickConcentration(args: {
  holders: HolderAnalysis | null;
  rpcHolders: Holder[] | null;
  supply: number | null;
  info: TokenInfo | null;
}): Concentration | null {
  const { holders, rpcHolders, supply, info } = args;
  if (holders && holders.walletCount > 0) {
    // Older cached analyses carry no breakdown; their exclusions were pools, programs and exchanges.
    const ex = holders.excluded ?? { pools: 1, programs: 1, burned: 0, exchanges: 1, unidentified: 0 };
    return {
      pct: holders.top10Pct,
      tokens: holders.top10Amount,
      count: Math.min(10, holders.walletCount),
      basis: "labeled",
      excluded: EXCLUDED_NOUNS.filter(([k]) => ex[k] > 0).map(([, noun]) => noun),
      unidentifiedPct: ex.unidentified,
    };
  }
  if (rpcHolders && rpcHolders.length && supply) {
    // One owner can hold several of the largest token accounts: count it once.
    const byOwner = new Map<string, number>();
    rpcHolders.forEach((h, i) => {
      if (h.isProgramOwned) return;
      const key = h.owner || `account:${i}`;
      byOwner.set(key, (byOwner.get(key) ?? 0) + h.amount);
    });
    const wallets = [...byOwner.values()].sort((a, b) => b - a).slice(0, 10);
    if (wallets.length) {
      const tokens = wallets.reduce((s, v) => s + v, 0);
      const share = (kinds: string[]) =>
        rpcHolders.filter((h) => h.isProgramOwned && kinds.includes(h.ownerKind ?? "program")).reduce((s, h) => s + h.amount, 0);
      const shares = { pools: share(["pool"]), programs: share(["program"]), burned: share(["burn"]), exchanges: 0 };
      return {
        pct: (tokens / supply) * 100,
        tokens,
        count: wallets.length,
        basis: "chain",
        excluded: EXCLUDED_NOUNS.filter(([k]) => shares[k] > 0).map(([, noun]) => noun),
        unidentifiedPct: (share(["contract"]) / supply) * 100,
      };
    }
  }
  const dist = info?.holders.top10;
  if (dist != null) return { pct: dist, tokens: null, count: 10, basis: "distribution", excluded: [], unidentifiedPct: 0 };
  return null;
}

export function buildRisk(args: {
  info: TokenInfo | null;
  mint: MintFacts | null;
  holders: Holder[] | null;
  pools: Pool[];
  supply: number | null;
  marketCap: number | null;
  now: number;
  /** The shared top-10 figure (see pickConcentration). Computed from holders/info when omitted. */
  concentration?: Concentration | null;
  /**
   * Liquidity behind every impact figure, so the risk sheet, the Exit check and
   * the header use one number. poolCount null means it is CoinGecko's all-pool
   * total; partial means the pool list was cut off at its page size.
   * unconfirmed means every pool counted failed the plausibility check (a big
   * reserve that barely trades), so usd is only what the pools report and no
   * impact is estimated from it; volume24h is what those pools traded.
   */
  liquidity?: { usd: number; poolCount: number | null; partial?: boolean; unconfirmed?: boolean; volume24h?: number | null } | null;
  /** True when marketCap is an FDV, so ratios against it say "FDV" */
  mcIsFdv?: boolean;
}): RiskSnapshot {
  const { info, mint, holders, pools, supply, marketCap, now } = args;
  const checks: RiskCheck[] = [];

  // Mint authority: prefer the chain, fall back to CoinGecko.
  const mintAuth = mint ? mint.mintAuthority !== null : info?.mintAuthority ?? null;
  checks.push({
    id: "mint",
    label: "Mint authority",
    level: mintAuth === null ? "unknown" : mintAuth ? "danger" : "ok",
    verdict:
      mintAuth === null
        ? "Couldn't confirm whether new tokens can be minted."
        : mintAuth
          ? "Someone can still mint new tokens, which would dilute every holder."
          : "Supply is fixed. Nobody can mint more.",
    value: mintAuth === null ? "n/a" : mintAuth ? "Active" : "Revoked",
    source: mint ? "Solana RPC" : "CoinGecko",
  });

  const freezeAuth = mint ? mint.freezeAuthority !== null : info?.freezeAuthority ?? null;
  checks.push({
    id: "freeze",
    label: "Freeze authority",
    level: freezeAuth === null ? "unknown" : freezeAuth ? "danger" : "ok",
    verdict:
      freezeAuth === null
        ? "Couldn't confirm whether wallets can be frozen."
        : freezeAuth
          ? "Someone can freeze any wallet's tokens, which can block you from selling."
          : "No one can freeze your tokens.",
    value: freezeAuth === null ? "n/a" : freezeAuth ? "Active" : "Revoked",
    source: mint ? "Solana RPC" : "CoinGecko",
  });

  if (mint?.program === "token-2022") {
    const risky = mint.riskyExtensions;
    checks.push({
      id: "extensions",
      label: "Token-2022 extensions",
      level: risky.some((r) => r.severity === "high") ? "danger" : risky.length ? "caution" : "ok",
      verdict: risky.length ? risky.map((r) => r.plain).join(" ") : "Uses Token-2022, with no extensions that affect holders.",
      value: risky.length ? `${risky.length} flagged` : "Clean",
      source: "Solana RPC",
    });
  }

  // Concentration: one figure, shared with the Exit check.
  const conc = args.concentration !== undefined ? args.concentration : pickConcentration({ holders: null, rpcHolders: holders, supply, info });
  const top10Wallets = conc && conc.basis !== "distribution" ? conc.pct : null;
  {
    const top10 = conc?.pct ?? null;
    const basis = conc?.basis ?? "distribution";
    const pct = top10 === null ? "" : fmtPct(top10, { signed: false, digits: 0 });
    const n = conc?.count ?? 10;
    const largest = `The ${n === 1 ? "largest wallet" : `${n} largest wallets`}`;
    const holdVerb = n === 1 ? "holds" : "hold";
    const notCounting = conc?.excluded?.length ? `, not counting ${listJoin(conc.excluded, "and")}` : "";
    const unidentified = conc?.unidentifiedPct ?? 0;
    let level: RiskLevel;
    let verdict: string;
    if (top10 === null) {
      level = "unknown";
      verdict = "Holder concentration isn't available for this token.";
    } else if (basis === "distribution") {
      // Pool vaults, bonding curves and exchange wallets are inside this figure,
      // so it can't show that a few sellers control the price. Never above caution.
      const who = "The 10 largest accounts, pools and exchanges included,";
      level = top10 > 30 ? "caution" : "ok";
      verdict =
        top10 > 60
          ? `${who} hold ${pct} of supply. Pool vaults and bonding curves can make up much of that, so individual wallets likely hold less.`
          : top10 > 30
            ? `${who} hold ${pct} of supply. Individuals likely hold less.`
            : `${who} hold ${pct} of supply. Ownership is spread out.`;
    } else {
      // Accounts that couldn't be identified may belong to the team: never call
      // ownership spread out when they could change that, and flag them for a
      // look, but don't count them as a red flag without proof.
      const withUnidentified = top10 + unidentified;
      level = top10 > 40 ? "danger" : top10 > 20 || withUnidentified > 20 ? "caution" : "ok";
      const tail =
        top10 > 40
          ? basis === "labeled"
            ? " A few sellers can sink the price."
            : " Unless some are exchange wallets, a few sellers can sink the price."
          : top10 > 20
            ? basis === "labeled"
              ? " Worth watching what they do."
              : " Some may be exchange wallets."
            : withUnidentified > 20
              ? ""
              : " Ownership is spread out.";
      const other =
        unidentified > 0
          ? ` Another ${fmtPct(unidentified, { signed: false, digits: unidentified < 1 ? 1 : 0 })} sits in accounts Scope couldn't identify, which could belong to the team, a vesting lock or a protocol.`
          : "";
      verdict = `${largest} ${holdVerb} ${pct} of supply${notCounting}.${other}${tail}`;
    }
    checks.push({
      id: "concentration",
      label: basis === "distribution" ? "Top 10 accounts" : n === 1 ? "Largest wallet" : `Top ${n} wallets`,
      level,
      verdict,
      value: top10 === null ? "n/a" : fmtPct(top10, { signed: false, digits: 1 }),
      source: basis === "chain" ? "Solana RPC" : "CoinGecko",
    });
  }

  const dev = info?.developerHoldingPct;
  if (dev != null && info?.developerAddress) {
    checks.push({
      id: "dev",
      label: "Developer wallet",
      level: dev > 10 ? "danger" : dev > 3 ? "caution" : "ok",
      verdict:
        dev > 3
          ? `The creator's wallet still holds ${fmtPct(dev, { signed: false, digits: 1 })} of supply.`
          : dev > 0
            ? `The creator's wallet holds a small ${fmtPct(dev, { signed: false, digits: 1 })}.`
            : "The creator's wallet holds none of the supply.",
      value: fmtPct(dev, { signed: false, digits: 1 }),
      source: "CoinGecko",
    });
  }

  // Liquidity depth
  const reserve = args.liquidity ? args.liquidity.usd : pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
  const poolCount = args.liquidity ? args.liquidity.poolCount : pools.length;
  const unconfirmed = !!args.liquidity?.unconfirmed && reserve > 0;
  // A reserve that can't be confirmed would make every sell look free; estimate nothing from it.
  const impact = [500, 5_000, 25_000].map((usd) => ({ usd, pct: unconfirmed ? null : sellImpactPct(usd, reserve) }));
  const i5k = impact[1].pct;
  const liqRatio = marketCap && marketCap > 0 && reserve > 0 ? (reserve / marketCap) * 100 : null;
  const capWord = args.mcIsFdv ? "FDV" : "market cap";
  const across =
    poolCount == null
      ? " across all its pools"
      : args.liquidity?.partial
        ? ` across ${poolCount} of its pools`
        : ` across ${poolCount} pool${poolCount === 1 ? "" : "s"}`;
  const traded = args.liquidity?.volume24h ?? 0;
  checks.push({
    id: "liquidity",
    label: "Liquidity",
    level: unconfirmed ? "caution" : i5k == null ? "unknown" : i5k > IMPACT_DANGER ? "danger" : i5k > IMPACT_CAUTION ? "caution" : "ok",
    verdict: unconfirmed
      ? `Pools report ${fmtUsd(reserve)} of liquidity${across}, but ${traded > 0 ? `only ${fmtUsd(traded)} traded there` : "nothing traded there"} in 24 hours, so Scope can't confirm it is real or estimate what a sale would do to the price.`
      : i5k == null
        ? "No liquidity data."
        : `Selling $5K would push the price down about ${fmtPct(i5k, { signed: false, digits: 1 })}. There's ${fmtUsd(reserve)} of liquidity${across}${liqRatio != null ? `, ${fmtPct(liqRatio, { signed: false, digits: liqRatio < 1 ? 2 : 1 })} of ${capWord}` : ""}.`,
    value: unconfirmed || i5k != null ? fmtUsd(reserve) : "n/a",
    source: "Computed",
  });

  // Age
  const created = pools
    .map((p) => (p.createdAt ? new Date(p.createdAt).getTime() : null))
    .filter((t): t is number => t !== null);
  if (created.length) {
    const age = now * 1000 - Math.min(...created);
    const days = age / 86_400_000;
    checks.push({
      id: "age",
      label: "Age",
      level: days < 1 ? "danger" : days < 7 ? "caution" : "ok",
      verdict:
        days < 1
          ? `The oldest pool is only ${duration(age)} old. Most rugs happen in the first day.`
          : days < 7
            ? `The oldest pool is ${duration(age)} old. Still early.`
            : `Trading for ${duration(age)}.`,
      value: duration(age).replace(" ", " "),
      source: "CoinGecko",
    });
  }

  if (info?.gtScore != null) {
    const s = info.gtScore;
    checks.push({
      id: "gtscore",
      label: "GT Score",
      level: s >= 75 ? "ok" : s >= 50 ? "caution" : "danger",
      verdict:
        s >= 75
          ? "GeckoTerminal rates its pools, activity, age and info as healthy."
          : s >= 50
            ? "GeckoTerminal's score is middling across pools, activity, age and info."
            : "GeckoTerminal's score is weak. Some combination of thin pools, low activity or missing info.",
      value: `${Math.round(s)} / 100`,
      source: "CoinGecko",
    });
  }

  if (info?.isHoneypot) {
    checks.unshift({
      id: "honeypot",
      label: "Honeypot",
      level: "danger",
      verdict: "Flagged as a honeypot: buys may work while sells fail.",
      value: "Flagged",
      source: "CoinGecko",
    });
  }

  const dangers = checks.filter((c) => c.level === "danger").length;
  const cautions = checks.filter((c) => c.level === "caution").length;
  const unknown = checks.filter((c) => c.level === "unknown");
  // Never call a check clean when it didn't come back: name what couldn't be read.
  const unread = unknown.length ? ` Couldn't read ${listJoin(unknown.map((c) => UNKNOWN_NOUN[c.id] ?? c.label.toLowerCase()))}.` : "";
  const headline =
    dangers === 0 && cautions === 0
      ? unknown.length
        ? `No red flags in what we could check.${unread}`
        : "No red flags in the contract, holders or liquidity."
      : dangers === 0
        ? `No red flags, ${cautions} thing${cautions === 1 ? "" : "s"} to watch.${unread}`
        : `${dangers} red flag${dangers === 1 ? "" : "s"}${cautions ? ` and ${cautions} thing${cautions === 1 ? "" : "s"} to watch` : ""}.`;

  return { checks, dangers, cautions, headline, impact, top10Wallets, concentration: conc };
}
