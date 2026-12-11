import { duration, fmtCount, fmtUsd } from "./format";
import type {
  AttentionSignal,
  AttentionSignals,
  HubStatus,
  LaunchpadScore,
  LaunchpadScoreboard,
  NewLaunch,
  PathPoint,
  SearchTrends,
  TrendingExtras,
} from "./hub-types";
import { dexFamily, isExcludedToken, launchpadOf, TRENDING_SHOWN, valuation, type TrendingRow } from "./market-report";

/**
 * Information-hub interpretation layer. Pure functions only: no fetching, no
 * clock. Callers pass `now` (ms) so the same input always gives the same
 * output. Raw API payloads are normalized in src/lib/cg/hub.ts first.
 *
 * Honesty rule (see hub-types.ts): every sentence names its source and
 * window. CoinGecko search trends are "most searched on CoinGecko", never
 * "talked about on X". Times are the pool's, never the token's.
 */

type Win = "m5" | "m15" | "m30" | "h1" | "h6" | "h24";

export type Sentiment = NonNullable<TrendingExtras["sentiment"]>;

/** A pool from a GeckoTerminal listing, normalized by src/lib/cg/hub.ts. `token` is the pool's base token. */
export type HubPool = {
  address: string;
  name: string;
  dex: string;
  createdAt: string | null;
  /** The base token's USD price; a pool's price change is its base token's change */
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number | null;
  change: Record<Win, number | null>;
  volume: Record<Win, number | null>;
  txns: Record<Win, { buys: number; sells: number; buyers: number | null; sellers: number | null }>;
  token: { address: string; name: string; symbol: string; image: string | null; coingeckoId: string | null };
  /** GeckoTerminal community data; null when the payload had none */
  sentiment: Sentiment | null;
};

/** The fields extras need. Both HubPool and onchain.ts's PoolListing fit, so extras come from whichever listing the rows came from. */
export type ExtrasPool = Pick<HubPool, "address" | "createdAt" | "priceUsd" | "change" | "volume" | "txns">;

/* ---------- Small parsers ---------- */

/** Number from a number or a "$1,234.5" string, as CoinGecko's search payload formats caps. */
export function parseUsd(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[$,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * CoinGecko's fear and greed label: `key` exactly as sent, lower-cased
 * ("extreme_fear"), and `label` in words ("Extreme fear"). Null when
 * CoinGecko gave no label: the label is never derived from the value.
 */
export function fearGreedLabel(sentiment: unknown): { key: string; label: string } | null {
  if (typeof sentiment !== "string" || !sentiment.trim()) return null;
  const key = sentiment.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const words = key.replace(/_+/g, " ");
  return { key, label: words[0].toUpperCase() + words.slice(1) };
}

/**
 * GeckoTerminal sends 0 / 0 vote percentages when nobody has voted, so a
 * pair that sums to zero means "no votes", not "0% bullish". Suspicious
 * reports are a plain count and kept as given.
 */
export function sentimentFrom(pos: number | null, neg: number | null, sus: number | null): Sentiment | null {
  if (pos == null && neg == null && sus == null) return null;
  const voted = (pos ?? 0) + (neg ?? 0) > 0;
  return { bullishPct: voted ? pos : null, bearishPct: voted ? neg : null, suspiciousReports: sus };
}

export function ageHours(createdAt: string | null, now: number): number | null {
  if (!createdAt) return null;
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) ? Math.max(0, (now - t) / 3_600_000) : null;
}

/** "+1.2%", "−38%", "+4,907%": one decimal under 10%, whole numbers with separators above. */
function signedPct(v: number): string {
  const a = Math.abs(v);
  const s = a >= 10 ? Math.round(a).toLocaleString("en-US") : a.toFixed(1);
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${s}%`;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/* ---------- Trending extras ---------- */

/** GeckoTerminal's change windows and how many hours back each one reaches, oldest first. */
const WINDOW_HOURS: [Win, number][] = [
  ["h24", 24],
  ["h6", 6],
  ["h1", 1],
  ["m30", 0.5],
  ["m15", 0.25],
  ["m5", 1 / 12],
];

/**
 * Coarse price path from a pool's change windows, with true time: the price
 * 24h, 6h, 1h, 30m, 15m and 5m ago (price / (1 + change)), then now.
 *
 * Windows older than the pool are dropped: GeckoTerminal measures those from
 * the pool's first trade (a 2-hour-old pool's 24h and 6h changes are both its
 * change since open, checked live), so plotting them at -24h and -6h would draw
 * time before the pool existed. For a pool under 24 hours old the 24h change is
 * its change since open, so the opening price becomes the first point, at
 * hoursAgo = the pool's age. With no creation time every window is kept.
 */
export function timedPath(
  price: number | null,
  ch: Partial<Record<Win, number | null>>,
  age: number | null,
): { path: PathPoint[]; fromOpen: boolean } {
  if (price == null || !(price > 0)) return { path: [], fromOpen: false };
  const at = (c: number | null | undefined) => (c == null || !Number.isFinite(c) || c <= -100 ? null : price / (1 + c / 100));
  const path: PathPoint[] = [];
  let fromOpen = false;
  if (age != null && age < 24 && age > 0) {
    const open = at(ch.h24);
    if (open != null) {
      path.push({ hoursAgo: round3(age), price: open });
      fromOpen = true;
    }
  }
  for (const [w, h] of WINDOW_HOURS) {
    // Older than the pool, or (with an opening point) within a minute of it.
    if (age != null && (h > age || (fromOpen && h > age - 1 / 60))) continue;
    const p = at(ch[w]);
    if (p != null) path.push({ hoursAgo: round3(h), price: p });
  }
  path.push({ hoursAgo: 0, price });
  return { path, fromOpen };
}

/**
 * Per-pool extras keyed by pool address, from the same listing the rows were
 * built from. `now` is the snapshot time (the report's asOf). The first entry
 * wins when a pool repeats. Sentiment is merged later from its own call.
 */
export function buildTrendingExtras(pools: ExtrasPool[], now: number): Map<string, TrendingExtras> {
  const out = new Map<string, TrendingExtras>();
  for (const p of pools) {
    if (!p.address || out.has(p.address)) continue;
    const age = ageHours(p.createdAt, now);
    const { path, fromOpen } = timedPath(p.priceUsd, p.change, age);
    out.set(p.address, {
      pool: p.address,
      asOf: now,
      ageHours: age,
      path,
      pathFromOpen: fromOpen,
      change: { m5: p.change.m5, h1: p.change.h1, h6: p.change.h6, h24: p.change.h24 },
      buys1h: p.txns.h1.buys,
      sells1h: p.txns.h1.sells,
      buyers1h: p.txns.h1.buyers,
      sellers1h: p.txns.h1.sellers,
      buys24h: p.txns.h24.buys,
      sells24h: p.txns.h24.sells,
      buyers24h: p.txns.h24.buyers,
      sellers24h: p.txns.h24.sellers,
      volume1h: p.volume.h1,
      sentiment: null,
      // The listing itself carries no votes; withSentiment sets the real status.
      votesStatus: "not-requested",
    });
  }
  return out;
}

/**
 * Extras with community votes merged in by pool address (only sentiment and
 * votesStatus change). Each pool says why its sentiment is what it is:
 *   ok             the pool is in the votes snapshot (sentiment as GeckoTerminal sent it)
 *   missing        the votes call loaded but this pool isn't in it: the votes snapshot is cached
 *                  longer than the list, so a pool that just joined isn't there yet. Not "no votes".
 *   unavailable    the votes call failed
 *   not-requested  votes weren't asked for (`votes` undefined)
 */
export function withSentiment(extras: Map<string, TrendingExtras>, votes: Record<string, Sentiment | null> | null | undefined): Map<string, TrendingExtras> {
  const out = new Map<string, TrendingExtras>();
  for (const [pool, ex] of extras) {
    if (votes === undefined) out.set(pool, { ...ex, sentiment: null, votesStatus: "not-requested" });
    else if (votes === null) out.set(pool, { ...ex, sentiment: null, votesStatus: "unavailable" });
    else if (Object.prototype.hasOwnProperty.call(votes, pool)) out.set(pool, { ...ex, sentiment: votes[pool] ?? null, votesStatus: "ok" });
    else out.set(pool, { ...ex, sentiment: null, votesStatus: "missing" });
  }
  return out;
}

/* ---------- New launches ---------- */

/**
 * The bar a young pool must clear to be listed, tuned against live Solana
 * data (Dec 2026). Pools are read from a sample of Solana's most-traded pools
 * by 24h transaction count (or the megafilter with an Analyst key), then:
 *
 *   maxAgeHours      pool created within the last 48 hours
 *   minLiquidityUsd  at least $25K of liquidity in the pool
 *   minBuyers24h     at least 100 unique buyers in the last 24 hours
 *   maxDrawdownPct   not down 90% or more in 24 hours (a collapse, not a launch)
 *   oneSided         not ≥20 buyers per seller with ≥200 buyers: one-way bot flow
 *                    (live data shows wash pools with 2,000 buyers and 25 sellers)
 *   established      not a token CoinGecko already lists with a market cap, unless it
 *                    is a Pump.fun or LetsBonk mint: a new pool for an existing asset
 *                    (a tokenized stock such as BRK.Bx, a bridged coin) is not a launch
 *
 * Score: log10(liquidity) + log10(buyers), minus 2 x log10(sellers / buyers)
 * when sellers outnumber buyers. One row per token, best-scoring pool kept.
 */
export const NEW_LAUNCH_RULES = {
  maxAgeHours: 48,
  minLiquidityUsd: 25_000,
  minBuyers24h: 100,
  maxDrawdownPct: -90,
  oneSided: { ratio: 20, minBuyers: 200 },
  max: 8,
} as const;

/** Under this pool age the 24h counts and change cover the pool's whole life. */
const WHOLE_LIFE_HOURS = 24;

function isEstablished(p: HubPool): boolean {
  return p.token.coingeckoId != null && (p.marketCapUsd ?? 0) > 0 && !/(pump|bonk)$/.test(p.token.address);
}

export function launchScore(liquidityUsd: number, buyers: number, sellers: number | null): number {
  const base = Math.log10(Math.max(1, liquidityUsd)) + Math.log10(Math.max(1, buyers));
  const penalty = sellers != null && sellers > buyers ? 2 * Math.log10(sellers / Math.max(1, buyers)) : 0;
  return base - penalty;
}

function launchNote(liquidityUsd: number, buyers: number | null, sellers: number | null, age: number): string {
  // The 24h counts are the pool's whole life only while it is younger than a day.
  const span = age <= WHOLE_LIFE_HOURS ? `since the pool opened ${duration(age * 3_600_000)} ago` : "in the last 24 hours";
  if (buyers == null) return `${fmtUsd(liquidityUsd)} liquidity`;
  const base = `${fmtUsd(liquidityUsd)} liquidity, ${fmtCount(buyers)} ${buyers === 1 ? "buyer" : "buyers"} ${span}`;
  return sellers != null && sellers > buyers ? `${base}; more sellers than buyers` : base;
}

/**
 * Launches that cleared the bar, from one scan. `launches` is the top
 * NEW_LAUNCH_RULES.max by score; `newest` is the youngest of ALL qualifiers
 * (chosen before that cut, so a newer pool is never skipped); `qualified`
 * counts them.
 */
export function buildNewLaunches(pools: HubPool[], now: number): { launches: NewLaunch[]; newest: NewLaunch | null; qualified: number } {
  const R = NEW_LAUNCH_RULES;
  const scored: { launch: NewLaunch; score: number }[] = [];
  for (const p of pools) {
    const t = p.token;
    if (!t.address || isExcludedToken(t, p.priceUsd, p.change.h24) || isEstablished(p)) continue;
    const age = ageHours(p.createdAt, now);
    if (age == null || age > R.maxAgeHours) continue;
    const liq = p.reserveUsd;
    if (liq == null || liq < R.minLiquidityUsd) continue;
    const { buyers, sellers } = p.txns.h24;
    // Unique wallets only: a count of transactions is not a count of people.
    if (buyers == null || buyers < R.minBuyers24h) continue;
    if (p.change.h24 != null && p.change.h24 <= R.maxDrawdownPct) continue;
    if (sellers != null && buyers >= R.oneSided.minBuyers && sellers * R.oneSided.ratio < buyers) continue;
    const { cap, kind } = valuation(p);
    scored.push({
      score: launchScore(liq, buyers, sellers),
      launch: {
        mint: t.address,
        pool: p.address,
        name: t.name || t.symbol || "Unknown token",
        symbol: t.symbol,
        image: t.image,
        dex: p.dex,
        launchpad: launchpadOf(t.address),
        ageHours: age,
        poolOpenedAt: p.createdAt,
        liquidityUsd: liq,
        volume24h: p.volume.h24,
        marketCap: cap,
        capKind: kind,
        // The 24h change covers the pool's whole life only while it is under a day old.
        change: age <= WHOLE_LIFE_HOURS ? p.change.h24 : null,
        buyers,
        sellers,
        buyersWindow: age <= WHOLE_LIFE_HOURS ? "since open" : "24h",
        figuresFrom: "pools",
        figuresAsOf: now,
        note: launchNote(liq, buyers, sellers, age),
      },
    });
  }
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const all: NewLaunch[] = [];
  for (const { launch } of scored) {
    if (seen.has(launch.mint)) continue;
    seen.add(launch.mint);
    all.push(launch);
  }
  const newest = all.reduce<NewLaunch | null>((a, l) => (a == null || l.ageHours < a.ageHours ? l : a), null);
  return { launches: all.slice(0, R.max), newest, qualified: all.length };
}

/**
 * The same launch with every figure taken from the trending row for the SAME
 * pool (and its extras), so the launches module and the trending table, top
 * gainer and highlight cards quote one snapshot. A different pool of the same
 * token is a different market and keeps the scan's figures.
 */
export function withTrendingFigures(launch: NewLaunch, row: TrendingRow | undefined, ex: TrendingExtras | undefined, asOf: number): NewLaunch {
  if (!row || row.pool !== launch.pool) return launch;
  const age = row.ageHours ?? launch.ageHours;
  const whole = age <= WHOLE_LIFE_HOURS;
  const liquidityUsd = row.liquidity ?? launch.liquidityUsd;
  const buyers = ex ? ex.buyers24h : launch.buyers;
  const sellers = ex ? ex.sellers24h : launch.sellers;
  return {
    ...launch,
    ageHours: age,
    liquidityUsd,
    volume24h: row.volume24h,
    marketCap: row.cap,
    capKind: row.capKind,
    change: whole ? row.change24h : null,
    buyers,
    sellers,
    buyersWindow: whole ? "since open" : "24h",
    figuresFrom: "trending",
    figuresAsOf: asOf,
    note: launchNote(liquidityUsd, buyers, sellers, age),
  };
}

/* ---------- Attention vs price ---------- */

/**
 *   attention-leads  in CoinGecko's top 7 trending searches while CoinGecko's price moved under 5% in 24h
 *   price-leads      a token on the trending table (the first TRENDING_SHOWN rows of GeckoTerminal's
 *                    24h Solana trending list) whose pool moved more than 40% in 24h, that CoinGecko
 *                    lists as a NATIVE Solana coin, and that is not in CoinGecko's trending searches.
 *                    Only listed coins can appear in those searches, so an unlisted token (most new
 *                    launches) is never called "not searched": it is counted in unlistedMovers instead.
 * At most 3 of each: attention-leads by search rank, price-leads by size of move.
 */
export const ATTENTION_RULES = { searchTop: 7, flatPct: 5, movePct: 40, max: 3 } as const;

function coinHref(coingeckoId: string, solanaMint: string | null): string {
  return solanaMint ? `/t/${solanaMint}` : `https://www.coingecko.com/en/coins/${encodeURIComponent(coingeckoId)}`;
}

/**
 * @param rows        the 24h trending report's rows, or null when the list didn't load
 * @param nativeMints mints CoinGecko lists as native Solana coins, or null when its coin list didn't load
 */
export function buildAttentionSignals(search: SearchTrends, rows: TrendingRow[] | null, nativeMints: ReadonlySet<string> | null): AttentionSignals {
  const mintsKnown = !!search.mintsKnown && nativeMints != null;
  // Without the search list neither side can be judged: "not searched" needs the list too.
  if (search.status !== "ok") return { status: search.status, signals: [], mintsKnown };
  const R = ATTENTION_RULES;
  const signals: AttentionSignal[] = [];
  const gtRankOf = new Map((rows ?? []).map((r) => [r.mint, r.gtRank]));

  const attention = search.coins
    .filter((c) => c.rank <= R.searchTop && c.change24h != null && Math.abs(c.change24h) < R.flatPct)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, R.max);
  for (const c of attention) {
    signals.push({
      key: `attention-leads:${c.coingeckoId}`,
      name: c.name,
      symbol: c.symbol,
      image: c.image,
      href: coinHref(c.coingeckoId, c.solanaMint),
      kind: "attention-leads",
      detail: `#${c.rank} most searched on CoinGecko, CoinGecko price ${signedPct(c.change24h!)} in 24h`,
      change24h: c.change24h,
      changeSource: "coingecko",
      searchRank: c.rank,
      trendingRank: c.solanaMint ? (gtRankOf.get(c.solanaMint) ?? null) : null,
    });
  }

  const shown = rows?.slice(0, TRENDING_SHOWN) ?? null;
  const priceSide: AttentionSignals["priceSide"] = shown == null ? "trending-unavailable" : !mintsKnown ? "mints-unavailable" : "checked";
  let unlistedMovers = 0;
  if (shown && mintsKnown) {
    const searched = new Set(search.coins.map((c) => c.solanaMint).filter((m): m is string => !!m));
    const listed = search.coins.length;
    const moving = shown.filter((r) => r.change24h != null && Math.abs(r.change24h) > R.movePct);
    unlistedMovers = moving.filter((r) => !nativeMints!.has(r.mint)).length;
    const movers = moving
      .filter((r) => nativeMints!.has(r.mint) && !searched.has(r.mint))
      .sort((a, b) => Math.abs(b.change24h!) - Math.abs(a.change24h!))
      .slice(0, R.max);
    for (const r of movers) {
      signals.push({
        key: `price-leads:${r.mint}`,
        name: r.name,
        symbol: r.symbol,
        image: r.image,
        href: `/t/${r.mint}`,
        kind: "price-leads",
        detail: `Pool ${signedPct(r.change24h!)} in 24h, #${r.gtRank} trending on GeckoTerminal, not in CoinGecko's top ${listed} searches`,
        change24h: r.change24h,
        changeSource: "geckoterminal-pool",
        searchRank: null,
        trendingRank: r.gtRank,
      });
    }
  }

  return { status: "ok", signals, mintsKnown, priceSide, checkedRows: shown?.length ?? 0, unlistedMovers };
}

/* ---------- Launchpad scoreboard ---------- */

const LAUNCHPADS: { key: LaunchpadScore["key"]; name: LaunchpadScore["name"]; is: (mint: string) => boolean }[] = [
  { key: "pump.fun", name: "Pump.fun", is: (m) => launchpadOf(m) === "Pump.fun" },
  { key: "letsbonk", name: "LetsBonk", is: (m) => launchpadOf(m) === "LetsBonk" },
  { key: "other", name: "Other mints", is: (m) => launchpadOf(m) == null },
];

/**
 * Pump.fun against LetsBonk (and every other mint) on the trending table and
 * among new launches. Launchpad is read from the mint address suffix.
 *
 * @param rows     the 24h trending rows (the first TRENDING_SHOWN are used, the rows the table shows), or null when the list didn't load
 * @param launches the new launches that cleared the bar, or null when they didn't load
 */
export function buildLaunchpadScoreboard(args: { rows: TrendingRow[] | null; asOf: number; launches: NewLaunch[] | null }): LaunchpadScoreboard {
  const rows = args.rows?.slice(0, TRENDING_SHOWN) ?? [];
  const launches = args.launches;
  const status: HubStatus = rows.length ? "ok" : "unavailable";
  const totalVolume = rows.reduce((s, r) => s + (r.volume24h ?? 0), 0);
  const out: LaunchpadScore[] = [];
  for (const lp of LAUNCHPADS) {
    const mine = rows.filter((r) => lp.is(r.mint));
    const launchCount = launches ? launches.filter((l) => lp.is(l.mint)).length : 0;
    if (!mine.length && !launchCount) continue;
    const volume = mine.reduce((s, r) => s + (r.volume24h ?? 0), 0);
    const changes = mine.map((r) => r.change24h).filter((c): c is number => c != null && Number.isFinite(c));
    const best = mine.reduce<TrendingRow | null>((a, r) => ((r.change24h ?? 0) > 0 && (a == null || r.change24h! > a.change24h!) ? r : a), null);
    const venues = new Map<string, number>();
    for (const r of mine) venues.set(dexFamily(r.dex), (venues.get(dexFamily(r.dex)) ?? 0) + 1);
    out.push({
      key: lp.key,
      name: lp.name,
      trending: mine.length,
      volume24h: volume,
      volumeShare: totalVolume > 0 ? (volume / totalVolume) * 100 : null,
      up: changes.filter((c) => c > 0).length,
      down: changes.filter((c) => c < 0).length,
      medianChange24h: median(changes),
      best: best ? { mint: best.mint, pool: best.pool, name: best.name, symbol: best.symbol, image: best.image, change24h: best.change24h! } : null,
      venues: [...venues.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      tokens: mine.slice(0, 4).map((r) => ({ mint: r.mint, symbol: r.symbol, image: r.image })),
      launches: launchCount,
    });
  }
  const launchCount = launches ? launches.length : null;
  const sources = [
    rows.length ? `the top ${rows.length} tokens of GeckoTerminal's 24h Solana trending list` : null,
    launchCount != null ? `${launchCount} new ${launchCount === 1 ? "launch" : "launches"} that cleared the bar` : null,
  ].filter(Boolean);
  return {
    status,
    asOf: args.asOf,
    window: "24h",
    trendingCount: rows.length,
    launchCount,
    rows: out,
    basis: `Launchpad read from the mint address suffix (…pump, …bonk)${sources.length ? `, across ${sources.join(" and ")}` : ""}.`,
  };
}
