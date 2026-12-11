import type { OnchainCategory, PoolListing } from "./cg/onchain";
import { fmtCount, fmtUsd } from "./format";

/**
 * Home page interpretation layer. Pure functions only: no fetching, no clock.
 * Callers pass `now` so the same input always gives the same sentence.
 *
 * Everything here works from data already in the GeckoTerminal trending
 * listing (or the onchain categories list), so a row's reason costs no extra
 * API calls.
 */

export type TrendWindow = "24h" | "1h";
export type Tone = "up" | "down" | "warn" | "neutral";

export type ReasonRule =
  | "imbalance"
  | "reversal"
  | "falling"
  | "new-pool"
  | "breakout"
  | "churn"
  | "buy-pressure"
  | "sell-pressure"
  | "hour-pace"
  | "flat"
  | "move";

/**
 * Why a trending row is worth a look.
 *   text  one plain sentence (for a tooltip or a detail line)
 *   chip  a short typed label with its number ("New pool 20h", "Churn 13x", "Buyers 1.6x, price down"),
 *         null for the generic "flat" and "move" rules, which only restate the row's own columns
 */
export type Reason = { text: string; tone: Tone; rule: ReasonRule; chip: string | null };

export type TrendingRow = {
  mint: string;
  pool: string;
  name: string;
  symbol: string;
  image: string | null;
  dex: string;
  venue: string;
  /**
   * GeckoTerminal's own 1-based position for this pool in its trending list,
   * before Scope drops SOL, stablecoins and repeat tokens. Label it
   * "#n on GeckoTerminal"; the row's index in `rows` is Scope's list position.
   */
  gtRank: number;
  /**
   * Market cap when CoinGecko has it, otherwise FDV (labelled by capKind). A
   * market cap above the pool's FDV is impossible for this token (GeckoTerminal
   * sends the global coin's cap for a bridged copy), so FDV is used then.
   */
  cap: number | null;
  capKind: "MC" | "FDV";
  /** The label under the cap cell: "MC", "FDV", or why there is no figure ("no valuation yet" when the token has a price) */
  capNote: "MC" | "FDV" | "no valuation yet" | "not priced yet";
  /** The token's USD price in this pool, when GeckoTerminal has one */
  priceUsd: number | null;
  liquidity: number | null;
  /** Price change over the list's window */
  change: number | null;
  change24h: number | null;
  volume24h: number | null;
  ageHours: number | null;
  reason: Reason;
};

/**
 * Why a trending report has the rows it has.
 *   ok        rows to show
 *   filtered  CoinGecko returned pools, but every one was a stablecoin, SOL or staked SOL
 *   empty     CoinGecko answered with an empty list
 *   auth      CoinGecko refused the request (400/401/403/404/422: a key or plan problem, not a rate limit)
 */
export type TrendingStatus = "ok" | "filtered" | "empty" | "auth";
/** TrendingStatus plus the two failures that never produce a report (they are not cached). */
export type TrendingFetchStatus = TrendingStatus | "rate-limited" | "error";
export type ApiPlan = "pro" | "demo" | "public";

export type TrendingResult = {
  /** ok, filtered, empty or auth come with a report; rate-limited and error never do */
  status: TrendingFetchStatus;
  report: TrendingReport | null;
  plan: ApiPlan;
  /** What to show instead of the list when it has no rows; null when there are rows */
  message: string | null;
};

export type TrendingReport = {
  window: TrendWindow;
  /** Up to 20 rows; the home page shows the first TRENDING_SHOWN and derives every count from those */
  rows: TrendingRow[];
  /** One sentence over the first TRENDING_SHOWN rows */
  summary: string | null;
  asOf: number;
  /** Pools CoinGecko returned before filtering; 0 means the list itself was empty or refused */
  poolCount: number;
  status: TrendingStatus;
};

/* ---------- Thresholds ---------- */

/**
 * Every threshold the reason line uses, in one place. Rules are checked in
 * the order listed in `explainPool`; the first match wins.
 */
export const REASON_THRESHOLDS = {
  /** Unique buyers per seller in the last hour that reads as abnormal, with a minimum crowd. */
  imbalanceRatio: 20,
  imbalanceMinWallets: 100,
  /** A big day followed by a sharp last-hour drop. */
  reversalUp24h: 50,
  reversalDown1h: -15,
  /** Drop that counts as "falling while trending", per window. */
  falling: { "24h": -30, "1h": -15 },
  /** Pools younger than this are "new". */
  newPoolHours: 48,
  /** Under this age, the 24h change roughly equals the change since the pool opened. */
  sinceOpenHours: 24,
  sinceOpenMinGain: 100,
  /** Rise that counts as a breakout, per window. */
  breakout: { "24h": 50, "1h": 20 },
  /** 24h volume divided by liquidity. Above this the same dollars change hands many times. */
  churn: 10,
  /** Buyer:seller (or seller:buyer) ratio over the last hour, with a minimum on the bigger side. */
  pressureRatio: 1.5,
  pressureMinWallets: 30,
  /** Last-hour volume versus the hourly average of the last 24h. */
  paceRatio: 3,
  paceMinUsd: 25_000,
  /** Absolute change under which a token is "flat", per window. */
  flat: { "24h": 5, "1h": 1 },
} as const;

const T = REASON_THRESHOLDS;

/* ---------- Formatting helpers (prose, no signs) ---------- */

/** "1,309%", "54%", "7.1%": magnitude only, the sentence carries the direction. */
export function pctWords(v: number): string {
  const a = Math.abs(v);
  if (a >= 10) return `${Math.round(a).toLocaleString("en-US")}%`;
  return `${a.toFixed(1)}%`;
}

/** Signed change for table cells: "+1,309%", "−4.2%". */
export function pctSigned(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  const a = Math.abs(v);
  const s = a >= 100 ? Math.round(a).toLocaleString("en-US") : a >= 10 ? a.toFixed(1) : a.toFixed(2);
  return `${sign}${s}%`;
}

function times(x: number): string {
  return x >= 10 ? `${Math.round(x).toLocaleString("en-US")}x` : `${x.toFixed(1)}x`;
}

function ratio(x: number): string {
  return x >= 10 ? String(Math.round(x)) : x.toFixed(1);
}

/** "45m", "20h", "3d": a pool age for a chip. */
function ageShort(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}d`;
}

/** "+52%", "−18%": a signed change for a chip, whole numbers from 10% up. */
function chipPct(v: number): string {
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${pctWords(v)}`;
}

/** "45 minutes", "1 hour", "9 hours", "3 days". */
export function ageWords(hours: number): string {
  if (hours < 1) {
    const m = Math.max(1, Math.round(hours * 60));
    return `${m} ${m === 1 ? "minute" : "minutes"}`;
  }
  if (hours < 48) {
    const h = Math.round(hours);
    return `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  const d = Math.round(hours / 24);
  return `${d} days`;
}

/* ---------- Venues ---------- */

const VENUE_NAMES: Record<string, string> = {
  pumpswap: "PumpSwap",
  "pump-fun": "Pump.fun",
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "raydium-cp": "Raydium CPMM",
  "raydium-launchlab": "Raydium LaunchLab",
  meteora: "Meteora",
  "meteora-damm-v2": "Meteora DAMM v2",
  "meteora-dbc": "Meteora DBC",
  orca: "Orca",
  "lifinity-v2": "Lifinity",
  "fluxbeam": "FluxBeam",
  "phoenix": "Phoenix",
};

export function venueName(dex: string): string {
  return (
    VENUE_NAMES[dex] ??
    dex
      .split(/[-_]/)
      .map((w) => (w.length <= 3 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
      .join(" ")
  );
}

/* ---------- Exclusions ---------- */

const SOL_MINT = "So11111111111111111111111111111111111111112";

/** SOL itself, liquid-staked SOL and the main stablecoins. */
const EXCLUDED_MINTS = new Set([
  SOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // JupSOL
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", // INF
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", // USD1
  "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A", // hSOL
  "Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ", // dSOL
  "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", // BNSOL
  "vSoLxydx6akxyMD9XEcPvGYNGq6Nn66oqVb3UkGkei7", // vSOL
  "Bybit2vBJGhPF52GBdNaQfUJ6ZpThSgHBobjWZpLPb4B", // bbSOL
  // Wrapped and bridged majors: they trade on Solana, but they are not Solana tokens.
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // WETH (Wormhole)
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", // WBTC (Wormhole)
  "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", // cbBTC
  "zBTCug3er3tLyffELcvDNrKkCymbPWysGcWihESYfLg", // zBTC
  "6DNSN2BJsaPFdFFc1zP37kkeNe4Usc1Sqkzr9C9vPWcU", // tBTC
  "2FPyTwcZLUg1MDrwsyoP4D6s1tM7hAkHYRjkNb5w6Pxk", // soETH (Sollet)
  "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E", // BTC (Sollet)
]);

const EXCLUDED_SYMBOLS =
  /^(w?sol|usdc|usdt|usdc\.e|pyusd|usds|usd1|usdg|usdh|usde|usdy|usdstar|fdusd|dai|eurc|uxd|jitosol|msol|bsol|jupsol|inf|hsol|bbsol|stsol|jsol|dsol|vsol|weth|wbtc|cbbtc|zbtc|tbtc|lbtc|xbtc|wsteth|steth|weeth|wbnb|wavax|wpol|wmatic)$/i;

/** A bridged or wrapped copy of a major named as one ("Wrapped Ether (Wormhole)", "Bitcoin (Portal)"). */
const BRIDGED_NAME =
  /\((wormhole|portal|sollet|allbridge|wormhole bridged)\)|^wrapped\s+(ether|eth|bitcoin|btc|bnb|avax|matic|pol|sui|aptos|steth)\b|^bridged\s/i;

/** Euro coins trade near EUR/USD, not $1. A wide band, so only paired with a euro symbol and a flat day. */
const EUR_BAND = { min: 0.95, max: 1.35, maxDayMove: 2 } as const;

/**
 * SOL itself, stablecoins, liquid-staked SOL and wrapped or bridged majors
 * (WETH, WBTC, cbBTC and the like): pools the Solana lists leave out. `name`
 * is optional; when given, a bridged name such as "(Wormhole)" also counts.
 */
export function isExcludedToken(
  t: { address: string; symbol: string; name?: string | null },
  priceUsd: number | null,
  change24h: number | null = null,
): boolean {
  if (EXCLUDED_MINTS.has(t.address) || EXCLUDED_SYMBOLS.test(t.symbol.trim())) return true;
  if (t.name && BRIDGED_NAME.test(t.name.trim())) return true;
  if (priceUsd == null) return false;
  // Any other dollar coin at its peg.
  if (/usd/i.test(t.symbol) && Math.abs(priceUsd - 1) < 0.03) return true;
  // Euro coins (EUROe, VEUR, ...) at the EUR/USD rate on a flat day.
  if (/eur/i.test(t.symbol) && priceUsd >= EUR_BAND.min && priceUsd <= EUR_BAND.max && change24h != null && Math.abs(change24h) < EUR_BAND.maxDayMove) {
    return true;
  }
  // Dollar coins without "usd" in the symbol (CASH, USX, ...): pinned to $1 all day. A memecoin
  // sitting within 1% of $1 with under half a percent of movement in 24 hours is not plausible.
  if (Math.abs(priceUsd - 1) < 0.01 && change24h != null && Math.abs(change24h) < 0.5) return true;
  return false;
}

/* ---------- Valuation ---------- */

/**
 * The token's valuation from one pool listing: market cap when CoinGecko has
 * one, otherwise FDV. For a bridged token GeckoTerminal sends the global coin's
 * market cap (ApeCoin's $62M on a Solana copy with a $182K FDV); a market cap
 * above FDV is impossible for one token, so FDV wins then.
 */
export function valuation(p: { marketCapUsd: number | null; fdvUsd: number | null }): { cap: number | null; kind: "MC" | "FDV" } {
  const mc = p.marketCapUsd && p.marketCapUsd > 0 ? p.marketCapUsd : null;
  const fdv = p.fdvUsd && p.fdvUsd > 0 ? p.fdvUsd : null;
  if (mc != null && (fdv == null || mc <= fdv * 1.001)) return { cap: mc, kind: "MC" };
  return { cap: fdv, kind: "FDV" };
}

/* ---------- The reason line ---------- */

function wallets(p: PoolListing, w: "h1" | "h24") {
  const t = p.txns[w];
  // Unique wallets when GeckoTerminal has them, transaction counts otherwise; the
  // nouns follow, so a count of trades is never called a count of people.
  const unique = t.buyers != null && t.sellers != null;
  const buyers = unique ? t.buyers! : t.buys;
  const sellers = unique ? t.sellers! : t.sells;
  const noun = unique
    ? {
        buyer: "buyer",
        buyers: "buyers",
        seller: "seller",
        sellers: "sellers",
        moreBuying: (b: string, s: string) => `More wallets bought (${b}) than sold (${s})`,
        moreSelling: (s: string, b: string) => `More wallets sold (${s}) than bought (${b})`,
      }
    : {
        buyer: "buy",
        buyers: "buys",
        seller: "sell",
        sellers: "sells",
        moreBuying: (b: string, s: string) => `More buys (${b}) than sells (${s})`,
        moreSelling: (s: string, b: string) => `More sells (${s}) than buys (${b})`,
      };
  return { buyers, sellers, noun };
}

/** "Bonk/USDC" from GeckoTerminal's "Bonk / USDC" (fee tiers and all), or the venue when the name is missing. */
function poolLabel(p: PoolListing): string {
  const name = p.name.trim().replace(/\s*\/\s*/g, "/");
  return name ? `${name} pool` : `${venueName(p.dex)} pool`;
}

export function poolAgeHours(p: PoolListing, now: number): number | null {
  if (!p.createdAt) return null;
  const t = new Date(p.createdAt).getTime();
  return Number.isFinite(t) ? Math.max(0, (now - t) / 3_600_000) : null;
}

/**
 * One plain-English line saying why a trending pool is worth a look,
 * computed only from the listing itself. The first rule that matches wins.
 *
 *   imbalance      ≥100 buyers and ≥20 buyers per seller in the last hour (or the reverse)
 *   reversal       up ≥50% in 24h but down ≥15% in the last hour
 *   falling        down ≥30% in 24h (24h list) or ≥15% in the last hour (1h list)
 *   new-pool       pool under 48 hours old; under 24h with a ≥100% gain it says "up X% since"
 *   breakout       up ≥50% in 24h (24h list) or ≥20% in the last hour (1h list)
 *   churn          24h volume ≥10x the pool's liquidity
 *   buy-pressure   ≥30 buyers and ≥1.5 buyers per seller in the last hour, with the hour's price up
 *                  (with the hour's price down it reports the split instead, tone "warn")
 *   sell-pressure  ≥30 sellers and ≥1.5 sellers per buyer in the last hour, with the hour's price down
 *                  (with the hour's price up it reports the split instead, tone "warn")
 *   hour-pace      last-hour volume ≥$25K and ≥3x the 24h hourly average
 *   flat           moved less than 5% in 24h (24h list) or 1% in the last hour (1h list)
 *   move           fallback: the window's change and volume
 *
 * The 24h list checks them in that order. The 1h list moves the last-hour
 * rules (pressure, pace) ahead of churn so its lines describe the last hour.
 *
 * Liquidity is per pool, not per token, so no rule compares one pool's
 * liquidity with the token's market cap: a token with several pools would
 * look thinner than it is. Volume-to-liquidity is fine because both numbers
 * describe the same pool, and the sentence names the pool. A pool whose listed
 * liquidity is half the token's valuation or more is mostly the token itself
 * (a one-sided position), so its dollar figure is not quoted as depth.
 *
 * Every 24h figure is GeckoTerminal's rolling 24 hours, so sentences say
 * "in 24h", never "today" (at 01:00 UTC "today" would be one hour).
 *
 * Sentences state counts and moves, never a cause the listing can't show:
 * "sellers outnumber buyers" appears only when the same window's counts say so.
 */
export function explainPool(p: PoolListing, window: TrendWindow, now: number): Reason {
  const age = poolAgeHours(p, now);
  const liq = p.reserveUsd;
  const ch1 = p.change.h1;
  const ch24 = p.change.h24;
  const ch = window === "1h" ? ch1 : ch24;
  const span = window === "1h" ? "in the last hour" : "in 24h";
  const vol24 = p.volume.h24;
  const vol1 = p.volume.h1;
  const vol = window === "1h" ? vol1 : vol24;
  const turnover = vol24 != null && liq ? vol24 / liq : null;
  const { buyers, sellers, noun } = wallets(p, "h1");
  const hourTrades = p.txns.h1.buys + p.txns.h1.sells;
  const value = valuation(p);
  const cap = value.cap;
  const capKind = value.kind === "MC" ? "market cap" : "FDV";
  /** Listed liquidity at half the valuation or more: mostly the token's own supply, not two-sided depth. */
  const oneSided = liq != null && cap != null && liq >= 0.5 * cap;
  const plural = (n: number, one: string, many: string) => `${fmtCount(n)} ${n === 1 ? one : many}`;
  const cap1 = (w: string) => `${w[0].toUpperCase()}${w.slice(1)}`;
  /** fmtUsd rounds cents to "$0"; a pool that traded 24 cents did trade. */
  const usd = (v: number | null) => (v != null && v > 0 && v < 1 ? "under $1" : fmtUsd(v));

  const rules: Record<ReasonRule, () => Reason | null> = {
    imbalance: () => {
      if (buyers >= T.imbalanceMinWallets && buyers >= T.imbalanceRatio * Math.max(sellers, 1)) {
        return {
          rule: "imbalance",
          tone: "warn",
          chip: sellers === 0 ? `No ${noun.sellers}, 1h` : `${cap1(noun.buyers)} ${ratio(buyers / sellers)}x, 1h`,
          text:
            sellers === 0
              ? `${plural(buyers, noun.buyer, noun.buyers)} and no ${noun.sellers} in the last hour, an unusual imbalance`
              : `${plural(buyers, noun.buyer, noun.buyers)} and only ${plural(sellers, noun.seller, noun.sellers)} in the last hour, an unusual imbalance`,
        };
      }
      if (sellers >= T.imbalanceMinWallets && sellers >= T.imbalanceRatio * Math.max(buyers, 1)) {
        return {
          rule: "imbalance",
          tone: "down",
          chip: buyers === 0 ? `No ${noun.buyers}, 1h` : `${cap1(noun.sellers)} ${ratio(sellers / buyers)}x, 1h`,
          text:
            buyers === 0
              ? `${plural(sellers, noun.seller, noun.sellers)} and no ${noun.buyers} in the last hour`
              : `${plural(sellers, noun.seller, noun.sellers)} and only ${plural(buyers, noun.buyer, noun.buyers)} in the last hour`,
        };
      }
      return null;
    },
    reversal: () => {
      if (ch24 == null || ch1 == null || ch24 < T.reversalUp24h || ch1 > T.reversalDown1h) return null;
      const takeover = sellers > buyers ? `, with more ${noun.sellers} than ${noun.buyers}` : "";
      return { rule: "reversal", tone: "warn", chip: `Reversal ${chipPct(ch1)} 1h`, text: `Up ${pctWords(ch24)} in 24h, but down ${pctWords(ch1)} in the last hour${takeover}` };
    },
    falling: () => {
      if (ch == null || ch > T.falling[window]) return null;
      // Only say who is winning when the same window's counts say it.
      const w = wallets(p, window === "1h" ? "h1" : "h24");
      const tail = w.sellers > w.buyers ? `, with more ${w.noun.sellers} than ${w.noun.buyers}` : "";
      return { rule: "falling", tone: "down", chip: `Falling ${chipPct(ch)}`, text: `Down ${pctWords(ch)} ${span} and still trending${tail}` };
    },
    "new-pool": () => {
      if (age == null || age >= T.newPoolHours) return null;
      const quiet = window === "1h" && hourTrades === 0 ? ", with no trades in the last hour" : "";
      const depth =
        liq == null
          ? null
          : oneSided
            ? `listed liquidity is ${liq < cap! ? Math.min(99, Math.round((liq / cap!) * 100)) : Math.round((liq / cap!) * 100)}% of the token's ${capKind}`
            : `${fmtUsd(liq)} liquidity`;
      if (age < T.sinceOpenHours && ch24 != null && ch24 >= T.sinceOpenMinGain) {
        const on = depth == null ? "" : oneSided ? `; ${depth}` : `, on ${depth}`;
        return { rule: "new-pool", tone: "up", chip: `New pool ${ageShort(age)}`, text: `Pool opened ${ageWords(age)} ago and is up ${pctWords(ch24)} since${on}${quiet}` };
      }
      const on = depth == null ? "" : oneSided ? `; ${depth}` : `, ${depth}`;
      return { rule: "new-pool", tone: "neutral", chip: `New pool ${ageShort(age)}`, text: `New ${venueName(p.dex)} pool, ${ageWords(age)} old${quiet}${on}` };
    },
    breakout: () => {
      if (ch == null || ch < T.breakout[window]) return null;
      if (window === "1h") return { rule: "breakout", tone: "up", chip: "Breakout", text: `Up ${pctWords(ch)} in the last hour on ${usd(vol1)} of volume` };
      const on = turnover != null && turnover >= T.churn ? `volume ${times(turnover)} this pool's liquidity` : `${usd(vol24)} of volume`;
      return { rule: "breakout", tone: "up", chip: turnover != null && turnover >= T.churn ? `Breakout, churn ${times(turnover)}` : "Breakout", text: `Up ${pctWords(ch)} in 24h on ${on}` };
    },
    churn: () =>
      turnover != null && turnover >= T.churn
        ? { rule: "churn", tone: "warn", chip: `Churn ${times(turnover)}`, text: `The ${poolLabel(p)} traded ${times(turnover)} its liquidity in 24h, a sign of heavy churn` }
        : null,
    "buy-pressure": () => {
      if (buyers < T.pressureMinWallets || buyers < T.pressureRatio * Math.max(sellers, 1) || ch1 == null || ch1 === 0) return null;
      if (ch1 < 0) {
        return {
          rule: "buy-pressure",
          tone: "warn",
          chip: `${cap1(noun.buyers)} ${ratio(buyers / Math.max(sellers, 1))}x, price down`,
          text: `${noun.moreBuying(fmtCount(buyers), fmtCount(sellers))} in the last hour, yet the price fell ${pctWords(ch1)}`,
        };
      }
      const split =
        sellers === 0
          ? `${plural(buyers, noun.buyer, noun.buyers)} and no ${noun.sellers} in the last hour`
          : `${noun.buyers[0].toUpperCase()}${noun.buyers.slice(1)} outnumber ${noun.sellers} ${ratio(buyers / sellers)} to 1 in the last hour`;
      return {
        rule: "buy-pressure",
        tone: "up",
        chip: sellers === 0 ? `No ${noun.sellers}, 1h` : `${cap1(noun.buyers)} ${ratio(buyers / sellers)}x, 1h`,
        text: `${split}, and the price is up ${pctWords(ch1)}`,
      };
    },
    "sell-pressure": () => {
      if (sellers < T.pressureMinWallets || sellers < T.pressureRatio * Math.max(buyers, 1) || ch1 == null || ch1 === 0) return null;
      if (ch1 > 0) {
        return {
          rule: "sell-pressure",
          tone: "warn",
          chip: `${cap1(noun.sellers)} ${ratio(sellers / Math.max(buyers, 1))}x, price up`,
          text: `${noun.moreSelling(fmtCount(sellers), fmtCount(buyers))} in the last hour, yet the price rose ${pctWords(ch1)}`,
        };
      }
      const split =
        buyers === 0
          ? `${plural(sellers, noun.seller, noun.sellers)} and no ${noun.buyers} in the last hour`
          : `${noun.sellers[0].toUpperCase()}${noun.sellers.slice(1)} outnumber ${noun.buyers} ${ratio(sellers / buyers)} to 1 in the last hour`;
      return {
        rule: "sell-pressure",
        tone: "down",
        chip: buyers === 0 ? `No ${noun.buyers}, 1h` : `${cap1(noun.sellers)} ${ratio(sellers / buyers)}x, 1h`,
        text: `${split}, and the price is down ${pctWords(ch1)}`,
      };
    },
    "hour-pace": () =>
      vol1 != null && vol24 && vol1 >= T.paceMinUsd && vol1 >= T.paceRatio * (vol24 / 24)
        ? {
            rule: "hour-pace",
            tone: "neutral",
            chip: `Hour volume ${times(vol1 / (vol24 / 24))}`,
            text: `Last hour's volume is ${times(vol1 / (vol24 / 24))} its hourly average over 24h`,
          }
        : null,
    flat: () => {
      if (ch == null || Math.abs(ch) >= T.flat[window]) return null;
      if (window === "1h" && hourTrades === 0) return { rule: "flat", tone: "neutral", chip: "No trades 1h", text: "No trades in the last hour, but still on the trending list" };
      return { rule: "flat", tone: "neutral", chip: null, text: `Flat ${span} on ${usd(vol)} of volume: trending on attention, not price` };
    },
    move: () => {
      if (ch == null) return { rule: "move", tone: "neutral", chip: null, text: `${usd(vol)} traded ${span}` };
      return { rule: "move", tone: ch > 0 ? "up" : "down", chip: null, text: `${ch > 0 ? "Up" : "Down"} ${pctWords(ch)} ${span} on ${usd(vol)} of volume` };
    },
  };

  for (const rule of RULE_ORDER[window]) {
    const reason = rules[rule]();
    if (reason) return reason;
  }
  return rules.move()!;
}

const RULE_ORDER: Record<TrendWindow, ReasonRule[]> = {
  "24h": ["imbalance", "reversal", "falling", "new-pool", "breakout", "churn", "buy-pressure", "sell-pressure", "hour-pace", "flat", "move"],
  "1h": ["imbalance", "reversal", "falling", "new-pool", "breakout", "buy-pressure", "sell-pressure", "hour-pace", "churn", "flat", "move"],
};

/* ---------- Trending list ---------- */

/** Rows shown on the home page; the rest still feed the narratives grouping. */
export const TRENDING_SHOWN = 12;

export function buildTrendingRows(pools: PoolListing[], window: TrendWindow, now: number, limit = 12): TrendingRow[] {
  const seen = new Set<string>();
  const rows: TrendingRow[] = [];
  for (const [i, p] of pools.entries()) {
    const t = p.token;
    if (!t.address || seen.has(t.address)) continue;
    if (isExcludedToken(t, p.priceUsd, p.change.h24)) continue;
    seen.add(t.address);
    const { cap, kind } = valuation(p);
    const priceUsd = p.priceUsd != null && p.priceUsd > 0 ? p.priceUsd : null;
    rows.push({
      mint: t.address,
      pool: p.address,
      gtRank: i + 1,
      name: t.name || t.symbol || "Unknown token",
      symbol: t.symbol,
      image: t.image,
      dex: p.dex,
      venue: venueName(p.dex),
      cap,
      capKind: kind,
      capNote: cap != null ? kind : priceUsd != null ? "no valuation yet" : "not priced yet",
      priceUsd,
      liquidity: p.reserveUsd,
      change: window === "1h" ? p.change.h1 : p.change.h24,
      change24h: p.change.h24,
      volume24h: p.volume.h24,
      ageHours: poolAgeHours(p, now),
      reason: explainPool(p, window, now),
    });
    if (rows.length >= limit) break;
  }
  return rows;
}

/** Mints minted by Pump.fun end in "pump"; LetsBonk mints end in "bonk". */
export function launchpadOf(mint: string): "Pump.fun" | "LetsBonk" | null {
  if (mint.endsWith("pump")) return "Pump.fun";
  if (mint.endsWith("bonk")) return "LetsBonk";
  return null;
}

/** One sentence that sums up the list, built from its two most telling facts. */
export function summarizeTrending(rows: TrendingRow[], window: TrendWindow): string | null {
  const n = rows.length;
  if (n < 3) return null;
  const span = window === "1h" ? "in the last hour" : "in 24h";
  const facts: string[] = [];
  const fresh = rows.filter((r) => r.ageHours != null && r.ageHours < T.newPoolHours).length;
  const pump = rows.filter((r) => launchpadOf(r.mint) === "Pump.fun").length;
  const up = rows.filter((r) => (r.change ?? 0) > 0).length;
  const down = rows.filter((r) => (r.change ?? 0) < 0).length;

  const are = (k: number) => (k === 1 ? "is" : "are");

  if (pump >= n / 2) facts.push(`${pump} of these ${n} tokens launched on Pump.fun`);
  if (fresh >= 3) facts.push(`${fresh} trade in pools less than two days old`);
  // Counts of price moves only: the listing can't say why most of the list fell.
  if (up >= n * 0.7) facts.push(`${up} of ${n} ${are(up)} up ${span}`);
  else if (down >= n * 0.6) facts.push(`${down} of ${n} ${are(down)} down ${span}`);
  else facts.push(`${up} ${are(up)} up and ${down} ${are(down)} down ${span}`);

  const [a, b] = facts;
  const sentence = b ? `${a}, and ${b}.` : `${a}.`;
  return sentence[0].toUpperCase() + sentence.slice(1);
}

/* ---------- Example tokens for the hero ---------- */

export const BONK = {
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  symbol: "BONK",
  image: "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
};

/** Used only when the trending list is unavailable. */
const FALLBACK_EXAMPLES = [
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", image: null },
  { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", symbol: "POPCAT", image: null },
];

export type Example = { mint: string; symbol: string; image: string | null; note: string };

const EXAMPLE_RULES = { minCap: 2_000_000, minLiquidity: 150_000, minAgeHours: 72 } as const;

/**
 * Two live memecoins from the trending list that are established enough to
 * have a meaningful page: at least $2M valuation, $150K liquidity and 3 days
 * old, with a logo. Pump.fun or LetsBonk launches (or PumpSwap pools) first.
 */
export function pickExamples(rows: TrendingRow[], count = 2): Example[] {
  const eligible = rows.filter(
    (r) =>
      r.mint !== BONK.mint &&
      r.image &&
      (r.cap ?? 0) >= EXAMPLE_RULES.minCap &&
      (r.liquidity ?? 0) >= EXAMPLE_RULES.minLiquidity &&
      (r.ageHours ?? 0) >= EXAMPLE_RULES.minAgeHours,
  );
  const isMeme = (r: TrendingRow) => launchpadOf(r.mint) != null || r.dex.startsWith("pump");
  const ordered = [...eligible.filter(isMeme), ...eligible.filter((r) => !isMeme(r))];
  const picked: Example[] = ordered.slice(0, count).map((r) => ({
    mint: r.mint,
    symbol: r.symbol || r.name,
    image: r.image,
    note: "trending now",
  }));
  for (const f of FALLBACK_EXAMPLES) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.mint === f.mint)) picked.push({ ...f, note: "memecoin" });
  }
  return picked;
}

/* ---------- Narratives ---------- */

export type Narrative = {
  key: string;
  name: string;
  /** Category volume or summed pool volume over 24h */
  volume24h: number | null;
  /** Category: 24h volume change (%). Derived: share of the trending list's volume (%). */
  change24h: number | null;
  changeKind: "volume" | "share";
  verdict: string;
  tone: Tone;
  solana: boolean;
  /** Derived groups only: how many trending tokens fall in the group */
  share?: { count: number; total: number };
  tokens?: { mint: string; symbol: string; image: string | null }[];
  /** Derived groups only: launchpads among the group's tokens (read from the mint suffix), most first */
  launchpads?: { name: "Pump.fun" | "LetsBonk"; count: number }[];
  /** Derived groups only: the token with the biggest slice of the group's volume, when it is half or more */
  topShare?: { symbol: string; pct: number };
};

/**
 * Why the narratives section shows what it shows (fields are optional so a
 * hand-built `{ source: "none", items: [] }` fallback still type-checks).
 *   categories  used       category data loaded and is shown
 *               no-key     no Analyst-plan key configured, so categories were not requested
 *               denied     CoinGecko refused the categories request (4xx): the key lacks the plan, or is invalid
 *               failed     the categories request failed transiently (429/5xx/network)
 *               no-movers  categories loaded but none had $1M+ volume and a 24h change to rank
 *   trending    why the trending fallback had nothing (source "none" only)
 */
export type CategoriesStatus = "used" | "no-key" | "denied" | "failed" | "no-movers";

export type NarrativesReport =
  | { source: "categories"; items: Narrative[]; categories?: "used" }
  | { source: "trending"; items: Narrative[]; categories?: CategoriesStatus }
  | { source: "none"; items: []; categories?: CategoriesStatus; trending?: TrendingFetchStatus };

const SOLANA_CATEGORY = /(solana|pump[ .-]?fun|pumpswap|bonk|raydium|meteora|orca|jupiter|moonshot|believe|boop|bags)/i;

const NARRATIVE_RULES = { minVolume: 1_000_000, smallBase: 5_000_000, max: 8 } as const;

function categoryVerdict(change: number, volume: number): { verdict: string; tone: Tone } {
  if (change >= 100 && volume < NARRATIVE_RULES.smallBase) return { verdict: "A big jump on a small base, so treat it with care", tone: "warn" };
  if (change >= 100) return { verdict: `Volume is ${times(1 + change / 100)} the previous 24h: money is rotating in`, tone: "up" };
  if (change >= 30) return { verdict: "Picking up: more trading than the previous 24h", tone: "up" };
  if (change <= -40) return { verdict: "Interest is leaving: volume has dropped sharply", tone: "down" };
  if (change <= -15) return { verdict: "Cooling off: less trading than the previous 24h", tone: "down" };
  return { verdict: "Steady: about as busy as the previous 24h", tone: "neutral" };
}

/**
 * Categories with at least $1M of 24h volume, ranked by the size of their
 * 24h volume change (up or down), top 8, shown biggest inflow first.
 */
export function narrativesFromCategories(cats: OnchainCategory[]): Narrative[] {
  return cats
    .filter((c) => (c.volume24h ?? 0) >= NARRATIVE_RULES.minVolume && c.volumeChange.h24 != null)
    .sort((a, b) => Math.abs(b.volumeChange.h24!) - Math.abs(a.volumeChange.h24!))
    .slice(0, NARRATIVE_RULES.max)
    .sort((a, b) => b.volumeChange.h24! - a.volumeChange.h24!)
    .map((c) => {
      const { verdict, tone } = categoryVerdict(c.volumeChange.h24!, c.volume24h!);
      return {
        key: c.id,
        name: c.name,
        volume24h: c.volume24h,
        change24h: c.volumeChange.h24,
        changeKind: "volume" as const,
        verdict,
        tone,
        solana: SOLANA_CATEGORY.test(`${c.id} ${c.name}`),
      };
    });
}

/** The DEX family a pool trades on: every Raydium pool type is "Raydium", and so on. */
export function dexFamily(dex: string): string {
  if (dex.startsWith("pump")) return "PumpSwap";
  if (dex.startsWith("raydium")) return "Raydium";
  if (dex.startsWith("meteora")) return "Meteora";
  if (dex.startsWith("orca")) return "Orca";
  return venueName(dex);
}

/**
 * Without category data: group the trending tokens by the DEX family their
 * trending pool trades on, so every group is the same kind of thing and the
 * volume shares add up by venue. Launchpads (read from the mint suffix) are
 * counted inside each group rather than pulled out into groups of their own,
 * which would leave "PumpSwap pools" holding only the non-Pump.fun leftovers.
 *
 * Each group gets its summed 24h volume, its share of the list's volume, how
 * many of its tokens are up, its launchpad count and, when one token is half
 * or more of the group's volume, that token's share. Groups of one are dropped
 * when at least two larger groups exist, except the group with the most volume.
 * Top 4 by volume, always including the group with the most tokens.
 */
export function narrativesFromTrending(rows: TrendingRow[]): Narrative[] {
  const total = rows.length;
  if (total < 3) return [];
  const totalVolume = rows.reduce((s, r) => s + (r.volume24h ?? 0), 0);
  const groups = new Map<string, { name: string; rows: TrendingRow[] }>();
  for (const r of rows) {
    const family = dexFamily(r.dex);
    const key = `dex-${family}`;
    const entry = groups.get(key) ?? { name: `${family} pools`, rows: [] };
    entry.rows.push(r);
    groups.set(key, entry);
  }
  const all = [...groups.entries()].map(([key, g]) => {
    const count = g.rows.length;
    const volume = g.rows.reduce((s, r) => s + (r.volume24h ?? 0), 0);
    const up = g.rows.filter((r) => (r.change24h ?? 0) > 0).length;
    const down = g.rows.filter((r) => (r.change24h ?? 0) < 0).length;
    const only = g.rows[0];
    const moves =
      count === 1
        ? `Only ${only.symbol || only.name}, ${pctSigned(only.change24h)} in 24h`
        : up === count
          ? `${count === 2 ? "Both" : `All ${count}`} are up in 24h`
          : down === count
            ? `${count === 2 ? "Both" : `All ${count}`} are down in 24h`
            : `${up} of ${count} ${up === 1 ? "is" : "are"} up in 24h`;

    const lpCounts = new Map<"Pump.fun" | "LetsBonk", number>();
    for (const r of g.rows) {
      const lp = launchpadOf(r.mint);
      if (lp) lpCounts.set(lp, (lpCounts.get(lp) ?? 0) + 1);
    }
    const launchpads = [...lpCounts.entries()].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count);
    const lead = launchpads[0];
    const lpText = !lead
      ? null
      : count === 1
        ? `a ${lead.name} launch`
        : lead.count === count
          ? `${count === 2 ? "both" : "all"} ${lead.name} launches`
          : `${lead.count} ${lead.count === 1 ? "is a" : "are"} ${lead.name} ${lead.count === 1 ? "launch" : "launches"}`;

    const biggest = g.rows.reduce((a, r) => ((r.volume24h ?? 0) > (a.volume24h ?? 0) ? r : a));
    const bigPct = volume > 0 ? ((biggest.volume24h ?? 0) / volume) * 100 : 0;
    const topShare = count > 1 && bigPct >= 50 ? { symbol: biggest.symbol || biggest.name, pct: Math.round(bigPct) } : undefined;

    const verdict = [moves, lpText, topShare ? `${topShare.symbol} alone is ${topShare.pct}% of this volume` : null].filter(Boolean).join("; ");
    const tone: Tone = up >= (count * 2) / 3 ? "up" : down >= (count * 2) / 3 ? "down" : "neutral";
    return {
      key,
      name: g.name,
      volume24h: volume,
      change24h: totalVolume > 0 ? (volume / totalVolume) * 100 : null,
      changeKind: "share" as const,
      verdict,
      tone,
      solana: true,
      share: { count, total },
      tokens: g.rows.slice(0, 4).map((r) => ({ mint: r.mint, symbol: r.symbol, image: r.image })),
      launchpads,
      topShare,
    };
  });
  const byVolume = [...all].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
  const volumeLeader = byVolume[0];
  const countLeader = [...byVolume].sort((a, b) => b.share.count - a.share.count)[0];
  const multi = byVolume.filter((n) => n.share.count >= 2 || n === volumeLeader);
  const pool = multi.filter((n) => n.share.count >= 2).length >= 2 ? multi : byVolume;
  const shown = pool.slice(0, 4);
  // The headline compares the volume leader with the count leader, so both must be shown.
  if (!shown.includes(countLeader)) shown[shown.length - 1] = countLeader;
  return shown;
}

/** The one-line verdict over the narratives section. */
export function narrativesHeadline(report: NarrativesReport): string | null {
  const items = report.items;
  if (!items.length) return null;
  if (report.source === "categories") {
    const rising = items.filter((n) => (n.change24h ?? 0) >= 30);
    const falling = items.filter((n) => (n.change24h ?? 0) <= -30);
    if (rising.length >= 2) return `Volume is rotating into ${rising[0].name} and ${rising[1].name}.`;
    if (rising.length === 1) return `Volume is rotating into ${rising[0].name}${falling.length ? ` and out of ${falling[falling.length - 1].name}` : ""}.`;
    if (falling.length) return `Volume is cooling, most of all in ${falling[falling.length - 1].name}.`;
    return "No big rotation in 24h: the busiest categories are trading about as much as the previous 24h.";
  }
  // Every group is a DEX family (see narrativesFromTrending), so these compare like with like.
  const byVolume = [...items].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0))[0];
  const byCount = [...items].sort((a, b) => (b.share?.count ?? 0) - (a.share?.count ?? 0) || (b.volume24h ?? 0) - (a.volume24h ?? 0))[0];
  const pct = (n: Narrative) => `${Math.round(n.change24h ?? 0)}%`;
  if (!byVolume.share || !byCount.share) return null;
  // A tie on count means no group leads by count, so don't imply one does.
  const tied = items.filter((n) => n.share?.count === byCount.share!.count).length > 1;
  // One short line: the rows under it carry the counts.
  if (tied || byVolume.key === byCount.key) return `${byVolume.name} hold ${pct(byVolume)} of trending volume.`;
  return `${byVolume.name} hold ${pct(byVolume)} of trending volume; ${byCount.name} have the most tokens.`;
}

/** Plain-text footnote for the narratives section: says why it shows trending groups instead of categories. */
export function narrativesNote(report: NarrativesReport): string | null {
  if (report.source === "categories") return null;
  const why: Record<CategoriesStatus, string | null> = {
    used: null,
    "no-key": "Grouped from GeckoTerminal's 24h Solana trending list by DEX.",
    denied: "CoinGecko refused the category request for this site's key, so this shows the 24h trending tokens instead.",
    failed: "Category data didn't load just now, so this shows the 24h trending tokens instead.",
    "no-movers": "No CoinGecko category had enough volume and a 24-hour change to rank just now, so this shows the 24h trending tokens instead.",
  };
  if (report.source === "trending") return report.categories ? why[report.categories] : null;
  const parts = ["Narrative data isn't available right now."];
  if (report.trending) parts.push(trendingUnavailableText(report.trending, null));
  return parts.join(" ");
}

/**
 * What to say when a trending list has no rows, true for the failure that
 * actually happened. `plan` picks the rate-limit wording (the free public API
 * versus a keyed CoinGecko plan); pass null when unknown.
 */
export function trendingUnavailableText(status: TrendingFetchStatus, plan: ApiPlan | null): string {
  switch (status) {
    case "ok":
      return "";
    case "filtered":
      return "Nothing on the trending list passed the filters right now. Stablecoins and SOL itself are left out.";
    case "empty":
      return "The trending list for Solana came back empty just now.";
    case "auth":
      return `The trending list didn't load because ${plan === "public" ? "GeckoTerminal" : "CoinGecko"} refused the request.`;
    case "rate-limited":
      return plan === "public"
        ? "The trending list didn't load: GeckoTerminal's free API allows only a few calls a minute. Try again in a minute."
        : "The trending list didn't load: CoinGecko is rate-limiting requests right now. Try again in a minute.";
    default:
      return "The trending list didn't load just now. Try again in a minute.";
  }
}
