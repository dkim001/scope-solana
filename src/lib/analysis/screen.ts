/**
 * Rug screening for Solana pools: the shared contract.
 *
 * Honest heuristics, never verdicts: the UI says "Likely rug signals", not
 * "rug". Owned by the solana-trending engineer. The Solana page (trenches heat
 * map) and the trending table both import only from here; names and types are
 * stable (new fields are optional, so older callers keep compiling).
 *
 * Calibrated on two live snapshots of 198 Solana pools (Dec 2026: trending
 * 5m/1h/6h/24h, new pools, the megafilter, the top pools by volume and by
 * trades, and 12 established tokens). What the data rules out as a signal:
 * GeckoTerminal's honeypot flag ("unknown" on every pool), locked liquidity
 * (100% on every AMM that reports it), community report counts (established
 * tokens have MORE reports than the fakes), trades per trader on old tokens
 * (arbitrage bots) and the pool fee tier (null on every Solana pool, so a 1%
 * fee is assumed, the high end, which errs toward fewer flags).
 *
 * None of BONK, WIF, TRUMP, POPCAT, JUP, PENGU, FARTCOIN, MEW, MOODENG, GOAT,
 * PNUT or USELESS gets a signal (see __checks__/screen.check.mjs).
 *
 * Pure: no imports, so the check runs it under plain Node.
 */

export type ScreenSignalKey =
  | "one-way-chart"
  | "collapsed"
  | "low-fees"
  | "thin-liquidity"
  | "wash-trading"
  | "new-and-large"
  | "reported"
  | "low-gt-score"
  | "authority";

export type ScreenSignal = {
  key: ScreenSignalKey;
  /** Short chip text, 13px-safe, for example "One-way chart" */
  label: string;
  /** One plain sentence with the numbers behind it */
  detail: string;
  strength: "strong" | "weak";
};

export type ScreenLevel = "clear" | "caution" | "likely-rug";

export type ScreenResult = {
  level: ScreenLevel;
  /** One signal per key, strong first */
  signals: ScreenSignal[];
  /**
   * Checks that could not run because their data is missing (no candles, no
   * token info). A missing check is "not checked", never "clear".
   */
  unchecked?: ScreenSignalKey[];
};

/** One hourly candle. `v` is the hour's USD volume when known; 0 marks an hour without trades. */
export type ScreenCandle = { t: number; o: number; h: number; l: number; c: number; v?: number };

export type ScreenInput = {
  /** Up to 25 hourly candles (24h plus the live hour), oldest first, none before the pool opened */
  candles?: ScreenCandle[] | null;
  change24h: number | null;
  volume24hUsd: number | null;
  /** Market cap, or FDV when no market cap is known */
  capUsd: number | null;
  liquidityUsd: number | null;
  trades24h: number | null;
  traders24h: number | null;
  ageHours: number | null;
  /** Pool fee tier in percent, for example 0.25. Null on every Solana pool today: 1% is assumed */
  feeTierPct: number | null;
  solPriceUsd: number | null;
  suspiciousReports: number | null;
  gtScore: number | null;
  mintAuthority?: boolean | null;
  freezeAuthority?: boolean | null;
  /** Unique buying and selling wallets over 24h (GeckoTerminal transactions.h24) */
  buyers24h?: number | null;
  sellers24h?: number | null;
  /** USD bought and sold over 24h (pools/multi with include_volume_breakdown) */
  buyVolume24hUsd?: number | null;
  sellVolume24hUsd?: number | null;
  /** Holder count from GeckoTerminal token info */
  holders?: number | null;
  /** GeckoTerminal dex id, for example "pump-fun", "pumpswap", "raydium" */
  dex?: string | null;
};

/** Every threshold in one place, so the method text and the check read the same numbers. */
export const SCREEN_RULES = {
  /** Cap-relative rules apply only to tokens younger than this */
  youngHours: 30 * 24,
  assumedFeePct: 1,
  oneWay: { minCandles: 12, strong: { green: 0.8, rise: 25, pullback: 15 }, weak: { green: 0.7, rise: 15, pullback: 10 } },
  collapsed: { minCandles: 3, belowHighPct: 80 },
  lowFees: { minCap: 250_000, strongSolPerM: 1, weakSolPerM: 3 },
  thin: { minCap: 1_000_000, strongShare: 0.02, weakShare: 0.04, dustLiquidity: 1_000, dustVolume: 10_000 },
  wash: { minBuyers: 200, strongRatio: 10, weakRatio: 5, balancedDollars: 0.7, minTraders: 20, strongPerTrader: 100, weakPerTrader: 40, holderTraders: 500, holderMinAge: 6, holderShare: 0.05 },
  newLarge: { maxAge: 72, minCap: 10_000_000, thinShare: 0.03 },
  gtScore: { below: 30, minAge: 24 },
  reports: { min: 5 },
} as const;

const R = SCREEN_RULES;

/** Chip text per signal, 13px-safe. Worded as signals, never as "rug". */
export const SCREEN_LABELS: Record<ScreenSignalKey, string> = {
  "one-way-chart": "One-way chart",
  collapsed: "Down 80%+ from high",
  "low-fees": "Tiny fees for its size",
  "thin-liquidity": "Thin liquidity",
  "wash-trading": "Bot-like volume",
  "new-and-large": "New but already large",
  reported: "Community reports",
  "low-gt-score": "Low GT score",
  authority: "Mint/freeze authority on",
};

/** For tooltips next to a screened list. */
export const SCREEN_METHOD =
  "Screening is a set of heuristics on CoinGecko onchain data, not a verdict. A token is hidden by default when it shows a strong signal: " +
  "a one-way 24h chart, a drop of 80% or more from its 24h high, tiny estimated swap fees for its market cap (at an assumed 1% fee), " +
  "liquidity thin for its cap, bot-like trading (one-sided wallet counts with balanced dollars, or far fewer holders than traders), " +
  "or a token under 3 days old already valued at $10M or more. Weak signals show as a chip and hide nothing.";

const ORDER: ScreenSignalKey[] = ["collapsed", "one-way-chart", "wash-trading", "low-fees", "thin-liquidity", "new-and-large", "authority", "low-gt-score", "reported"];

const fin = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

function usd(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

const count = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (v: number) => `${v >= 10 || v === 0 ? v.toFixed(0) : v.toFixed(1)}%`;

function hours(h: number): string {
  if (h < 48) return `${Math.max(1, Math.round(h))}h`;
  return `${Math.round(h / 24)} days`;
}

/** Candles with real numbers, oldest first. */
function clean(candles: ScreenCandle[] | null | undefined): ScreenCandle[] {
  if (!candles) return [];
  return candles
    .filter((k) => [k.o, k.h, k.l, k.c].every((v) => Number.isFinite(v) && v > 0))
    .slice()
    .sort((a, b) => a.t - b.t);
}

/** An hour with trades. Without volume data every candle counts; a flat zero-volume candle is an empty hour. */
const traded = (k: ScreenCandle) => (k.v == null ? true : k.v > 0);

/** The chart reading the one-way and collapse rules use. Exported for the check and for detail lines. */
export function readCandles(candles: ScreenCandle[] | null | undefined) {
  const cs = clean(candles).filter(traded);
  if (!cs.length) return null;
  const green = cs.filter((k) => k.c > k.o).length;
  const red = cs.filter((k) => k.c < k.o).length;
  const first = cs[0].o;
  const last = cs[cs.length - 1].c;
  const rise = first > 0 ? (last / first - 1) * 100 : 0;
  let peak = 0;
  let pullback = 0;
  for (const k of cs) {
    peak = Math.max(peak, k.c);
    pullback = Math.max(pullback, (1 - k.c / peak) * 100);
  }
  const high = Math.max(...cs.map((k) => k.h));
  const belowHigh = high > 0 ? (1 - last / high) * 100 : 0;
  return { n: cs.length, green, red, share: green / Math.max(1, green + red), rise, pullback, belowHigh };
}

export function screenPool(input: ScreenInput): ScreenResult {
  const raw: ScreenSignal[] = [];
  const unchecked: ScreenSignalKey[] = [];
  const add = (key: ScreenSignalKey, strength: ScreenSignal["strength"], detail: string) => raw.push({ key, label: SCREEN_LABELS[key], detail, strength });

  const age = fin(input.ageHours) ? input.ageHours : null;
  const young = age != null && age < R.youngHours;
  const cap = fin(input.capUsd) && input.capUsd > 0 ? input.capUsd : null;
  const liq = fin(input.liquidityUsd) ? input.liquidityUsd : null;
  const vol = fin(input.volume24hUsd) ? input.volume24hUsd : null;

  /* Chart: one-way and collapsed. */
  const chart = readCandles(input.candles);
  if (!chart) {
    unchecked.push("one-way-chart", "collapsed");
  } else {
    if (chart.n >= R.oneWay.minCandles) {
      const S = R.oneWay.strong;
      const W = R.oneWay.weak;
      const moving = chart.green + chart.red;
      if (chart.share >= S.green && chart.rise >= S.rise && chart.pullback <= S.pullback) {
        add("one-way-chart", young ? "strong" : "weak", `${chart.green} of ${moving} hourly candles green, up ${pct(chart.rise)} with no pullback over ${pct(chart.pullback)}`);
      } else if (chart.share >= W.green && chart.rise >= W.rise && chart.pullback <= W.pullback) {
        add("one-way-chart", "weak", `${chart.green} of ${moving} hourly candles green, up ${pct(chart.rise)}, worst pullback ${pct(chart.pullback)}`);
      }
    } else {
      // Under 12 traded hours (a pool younger than half a day): too short to call one-way.
      unchecked.push("one-way-chart");
    }
    if (chart.n >= R.collapsed.minCandles && chart.belowHigh >= R.collapsed.belowHighPct) {
      add("collapsed", "strong", `Last price is ${pct(chart.belowHigh)} below its 24h high`);
    } else if (chart.n < R.collapsed.minCandles) {
      unchecked.push("collapsed");
    }
  }

  /* Estimated swap fees against the cap. */
  if (young && cap != null && cap >= R.lowFees.minCap) {
    const sol = fin(input.solPriceUsd) && input.solPriceUsd > 0 ? input.solPriceUsd : null;
    if (sol == null || vol == null) unchecked.push("low-fees");
    else {
      const feePct = fin(input.feeTierPct) && input.feeTierPct > 0 ? input.feeTierPct : R.assumedFeePct;
      const fees = (vol * feePct) / 100 / sol;
      const perM = fees / (cap / 1e6);
      const basis = fin(input.feeTierPct) && input.feeTierPct > 0 ? `at its ${input.feeTierPct}% fee` : "est. at a 1% swap fee";
      const solTxt = fees >= 10 ? fees.toFixed(0) : fees.toFixed(1);
      if (perM < R.lowFees.strongSolPerM) add("low-fees", "strong", `About ${solTxt} SOL of fees in 24h (${basis}) on a ${usd(cap)} cap, ${perM.toFixed(2)} SOL per $1M`);
      else if (perM < R.lowFees.weakSolPerM) add("low-fees", "weak", `About ${solTxt} SOL of fees in 24h (${basis}), ${perM.toFixed(2)} SOL per $1M of cap`);
    }
  }

  /* Liquidity against the cap, and volume through an empty pool. */
  if (young && cap != null && cap >= R.thin.minCap && liq != null) {
    const share = liq / cap;
    if (share < R.thin.strongShare) add("thin-liquidity", "strong", `${usd(liq)} of liquidity under a ${usd(cap)} cap (${pct(share * 100)})`);
    else if (share < R.thin.weakShare) add("thin-liquidity", "weak", `Liquidity is ${pct(share * 100)} of the ${usd(cap)} cap`);
  }
  // Pump.fun bonding curves read $0 after graduation, so they are skipped here.
  if (input.dex !== "pump-fun" && liq != null && liq < R.thin.dustLiquidity && vol != null && vol > R.thin.dustVolume) {
    add("thin-liquidity", "strong", `${usd(vol)} traded in 24h through a pool holding ${usd(liq)}`);
  }

  /* Wash trading. */
  const W = R.wash;
  const b = fin(input.buyers24h) ? input.buyers24h : 0;
  const s = fin(input.sellers24h) ? input.sellers24h : 0;
  const bv = fin(input.buyVolume24hUsd) ? input.buyVolume24hUsd : null;
  const sv = fin(input.sellVolume24hUsd) ? input.sellVolume24hUsd : null;
  if (b >= W.minBuyers && s > 0 && b / s >= W.strongRatio && bv != null && sv != null && bv > 0 && sv / bv >= W.balancedDollars) {
    add("wash-trading", "strong", `${count(b)} buying wallets against ${count(s)} selling, yet ${usd(sv)} sold against ${usd(bv)} bought in 24h`);
  } else if (b >= W.minBuyers && s > 0 && b / s >= W.weakRatio) {
    add("wash-trading", "weak", `${count(b)} buying wallets against ${count(s)} selling in 24h`);
  }
  const traders = fin(input.traders24h) ? input.traders24h : null;
  const trades = fin(input.trades24h) ? input.trades24h : null;
  if (young && traders != null && traders >= W.minTraders && trades != null) {
    const per = trades / traders;
    if (per >= W.weakPerTrader) add("wash-trading", per >= W.strongPerTrader ? "strong" : "weak", `${per.toFixed(0)} trades per trading wallet in 24h`);
  }
  const holders = fin(input.holders) ? input.holders : null;
  if (traders != null && traders >= W.holderTraders && age != null && age >= W.holderMinAge && holders != null && holders < W.holderShare * traders) {
    add("wash-trading", "strong", `${count(traders)} trading wallets in 24h but only ${count(holders)} holders`);
  }

  /* New and already large. */
  if (age != null && age < R.newLarge.maxAge && cap != null && cap >= R.newLarge.minCap) {
    const thin = liq != null && liq / cap < R.newLarge.thinShare;
    add("new-and-large", thin ? "strong" : "weak", `${hours(age)} old and already valued at ${usd(cap)}`);
  }

  /* Weak-only signals. */
  const auth = [input.mintAuthority === true ? "mint" : null, input.freezeAuthority === true ? "freeze" : null].filter(Boolean);
  if (auth.length) add("authority", "weak", `${auth.join(" and ")} authority still enabled`.replace(/^./, (c) => c.toUpperCase()));
  else if (input.mintAuthority == null && input.freezeAuthority == null) unchecked.push("authority");

  if (fin(input.gtScore)) {
    if (input.gtScore < R.gtScore.below && age != null && age >= R.gtScore.minAge) add("low-gt-score", "weak", `GeckoTerminal score ${input.gtScore.toFixed(0)} of 100`);
  } else unchecked.push("low-gt-score");

  if (fin(input.suspiciousReports)) {
    if (input.suspiciousReports >= R.reports.min && young) add("reported", "weak", `${count(input.suspiciousReports)} suspicious reports on GeckoTerminal`);
  } else unchecked.push("reported");

  /* One signal per key: the strongest, with every detail behind it. */
  const merged = new Map<ScreenSignalKey, ScreenSignal>();
  for (const sig of raw) {
    const prev = merged.get(sig.key);
    if (!prev) merged.set(sig.key, { ...sig });
    else {
      const strongFirst = sig.strength === "strong" && prev.strength === "weak";
      merged.set(sig.key, {
        ...prev,
        strength: prev.strength === "strong" || sig.strength === "strong" ? "strong" : "weak",
        detail: strongFirst ? `${sig.detail}. ${prev.detail}` : `${prev.detail}. ${sig.detail}`,
      });
    }
  }
  const signals = [...merged.values()].sort((x, y) => (x.strength === y.strength ? ORDER.indexOf(x.key) - ORDER.indexOf(y.key) : x.strength === "strong" ? -1 : 1));
  const level: ScreenLevel = signals.some((x) => x.strength === "strong") ? "likely-rug" : signals.length ? "caution" : "clear";
  return { level, signals, unchecked: [...new Set(unchecked)] };
}

/** The one signal a row's chip shows: the first (strongest) signal, or null when clear. */
export function leadSignal(result: ScreenResult): ScreenSignal | null {
  return result.signals[0] ?? null;
}
