import "server-only";
import { cache } from "react";
import type { TimedPoint } from "@/components/ui/viz";
import { PLAN } from "@/lib/cg/client";
import { getSolCandles } from "@/lib/cg/core";
import {
  getAttentionSignals,
  getGlobalMarket,
  getLaunchpadScoreboard,
  getMarketInsights,
  getMarketNews,
  getNewLaunches,
  getPoolPricePath,
  getSearchTrends,
  getTrendingBundle,
} from "@/lib/cg/hub";
import type {
  AttentionSignals,
  GlobalMarket,
  HubStatus,
  Insights,
  LaunchpadScoreboard,
  NewLaunch,
  NewLaunches,
  News,
  PathPoint,
  SearchTrends,
  TrendingBundle,
  TrendingExtras,
} from "@/lib/hub-types";
import { trendingUnavailableText, TRENDING_SHOWN, type TrendingReport, type TrendingRow, type TrendWindow } from "@/lib/market-report";
import type { Candle } from "@/lib/types";

/**
 * Home page loaders. Every hub fetcher is cached and returns a status for
 * expected failures; each loader still catches anything unexpected and hands
 * back an "unavailable" value so one module failing never takes the page down.
 * React's cache() dedupes the calls several modules make during one render.
 */

async function settle<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

/** A trending row with its pool's extras from the same snapshot (null when they don't match it). */
export type JoinedRow = { row: TrendingRow; extras: TrendingExtras | null; path: TimedPoint[] };

export type TrendingView = {
  window: TrendWindow;
  report: TrendingReport | null;
  /** Every row of the report (up to 20), joined */
  all: JoinedRow[];
  /** The rows the table shows (TRENDING_SHOWN); every count on the page is derived from these */
  rows: JoinedRow[];
  /** What to say instead of the list when it has no rows (names the real failure); null when there are rows */
  message: string | null;
  /** At least one shown row has unique buyer and seller counts for the last hour */
  walletCountsKnown: boolean;
  /** Whether GeckoTerminal's community votes loaded */
  sentimentStatus: "ok" | "unavailable";
};

/** Accepts only a true-time path; anything else (an older payload) is treated as no path. */
function timedOnly(path: unknown): TimedPoint[] {
  if (!Array.isArray(path)) return [];
  return path.filter((p): p is PathPoint => !!p && typeof p === "object" && Number.isFinite((p as PathPoint).hoursAgo) && Number.isFinite((p as PathPoint).price));
}

/** Extras belong to a row only when they come from the same snapshot. */
function sameSnapshot(ex: TrendingExtras, row: TrendingRow, asOf: number): boolean {
  if (typeof ex.asOf === "number") return ex.asOf === asOf;
  return ex.change.h24 === row.change24h;
}

const NO_BUNDLE: TrendingBundle = {
  result: { status: "error", report: null, plan: PLAN, message: trendingUnavailableText("error", PLAN) },
  extras: new Map(),
  extrasStatus: "unavailable",
  walletCountsKnown: false,
  sentimentStatus: "unavailable",
};

export const loadTrending = cache(async (window: TrendWindow): Promise<TrendingView> => {
  const bundle = await settle(getTrendingBundle(window), NO_BUNDLE);
  const report = bundle.result.report;
  const all = (report?.rows ?? []).map((row) => {
    const raw = bundle.extras.get(row.pool) ?? null;
    const extras = raw && report && sameSnapshot(raw, row, report.asOf) ? raw : null;
    return { row, extras, path: timedOnly(extras?.path) };
  });
  const rows = all.slice(0, TRENDING_SHOWN);
  return {
    window,
    report,
    all,
    rows,
    message: rows.length ? null : (bundle.result.message ?? trendingUnavailableText("error", PLAN)),
    walletCountsKnown: rows.some((r) => r.extras?.buyers1h != null && r.extras?.sellers1h != null),
    sentimentStatus: bundle.sentimentStatus,
  };
});

/** Real hourly closes for one pool (highlight cards only: one call per pool). */
export const loadPricePath = cache(
  async (pool: string): Promise<TimedPoint[]> => {
    const r = await settle(getPoolPricePath(pool), { status: "unavailable" as const, path: [], asOf: 0 });
    return r.status === "ok" ? timedOnly(r.path) : [];
  },
);

export const loadSearch = cache(
  (): Promise<SearchTrends> => settle(getSearchTrends(), { status: "unavailable" as HubStatus, asOf: 0, coins: [], mintsKnown: false }),
);

export const loadLaunches = cache(
  (): Promise<NewLaunches> =>
    settle(getNewLaunches(), { status: "unavailable" as HubStatus, asOf: 0, launches: [], scanned: 0, qualified: 0, newest: null }),
);

export const loadScoreboard = cache(
  (): Promise<LaunchpadScoreboard> =>
    settle(getLaunchpadScoreboard(), {
      status: "unavailable" as HubStatus,
      asOf: 0,
      window: "24h" as const,
      trendingCount: 0,
      launchCount: null,
      rows: [],
      basis: "",
    }),
);

export const loadGlobal = cache(
  (): Promise<GlobalMarket> =>
    settle(getGlobalMarket(), {
      status: "unavailable" as HubStatus,
      totalMarketCapUsd: null,
      marketCapChange24h: null,
      totalVolumeUsd: null,
      btcDominance: null,
      solDominance: null,
      fearGreed: null,
    }),
);

export const loadSignals = cache((): Promise<AttentionSignals> => settle(getAttentionSignals(), { status: "unavailable" as HubStatus, signals: [] }));

export const loadNews = cache((): Promise<News> => settle(getMarketNews(), { status: "unavailable" as HubStatus, items: [] }));

export const loadInsights = cache((): Promise<Insights> => settle(getMarketInsights(), { status: "unavailable" as HubStatus, items: [] }));

export const loadSol = cache((): Promise<Candle[]> => settle(getSolCandles(2), []));

/* ---------- Derived picks (pure) ---------- */

/** SOL now, its 24h change, and the last day of hourly closes placed by true time. */
export function solSnapshot(candles: Candle[]): { price: number; change: number | null; path: TimedPoint[]; time: number } | null {
  const last = candles.at(-1);
  if (!last) return null;
  const dayAgo = last.time - 24 * 3600;
  const prev = [...candles].reverse().find((c) => c.time <= dayAgo) ?? candles[0];
  const change = prev && prev !== last && prev.close > 0 ? (last.close / prev.close - 1) * 100 : null;
  const path = candles.filter((c) => c.time >= dayAgo).map((c) => ({ hoursAgo: (last.time - c.time) / 3600, price: c.close }));
  return { price: last.close, change, path, time: last.time * 1000 };
}

/**
 * Up and down counts over the rows the table shows, by the 24h pool price
 * change. A row with no change is "unknown", never "flat", and stays out of
 * the total.
 */
export function breadth(rows: JoinedRow[]): { up: number; down: number; flat: number; unknown: number; total: number } {
  let up = 0;
  let down = 0;
  let flat = 0;
  let unknown = 0;
  for (const r of rows) {
    const c = r.row.change24h;
    if (c == null || !Number.isFinite(c)) unknown++;
    else if (c > 0) up++;
    else if (c < 0) down++;
    else flat++;
  }
  return { up, down, flat, unknown, total: up + down + flat };
}

/** Summed 24h pool volume of the rows shown, and the biggest single slice of it. */
export function trendingVolume(rows: JoinedRow[]): { total: number; top: { symbol: string; share: number } | null } | null {
  const vols = rows.map((r) => ({ symbol: r.row.symbol || r.row.name, v: r.row.volume24h ?? 0 }));
  const total = vols.reduce((s, x) => s + x.v, 0);
  if (!(total > 0)) return null;
  const top = vols.reduce((a, x) => (x.v > a.v ? x : a), vols[0]);
  return { total, top: top ? { symbol: top.symbol, share: (top.v / total) * 100 } : null };
}

/** Biggest 24h gain among the rows the table shows. */
export function topGainer(rows: JoinedRow[]): JoinedRow | null {
  let best: JoinedRow | null = null;
  for (const r of rows) {
    const c = r.row.change24h;
    if (c == null || !Number.isFinite(c) || c <= 0) continue;
    if (!best || c > (best.row.change24h ?? -Infinity)) best = r;
  }
  return best;
}

export const MOST_BOUGHT_MIN_BUYERS = 100;

export type MostBought = JoinedRow & { buyers: number; sellers: number; net: number; ratio: number; window: TrendWindow };

/**
 * Most net buyers (unique buyers minus sellers) over the last hour, ties
 * broken by buyer share: the same ranking as the Markets pane's Most bought
 * tab. Only pools with at least 100 buyers and more buyers than sellers count.
 */
export function mostBought(views: TrendingView[]): MostBought | null {
  const seen = new Set<string>();
  let best: MostBought | null = null;
  for (const v of views) {
    for (const r of v.rows) {
      if (seen.has(r.row.mint)) continue;
      seen.add(r.row.mint);
      const buyers = r.extras?.buyers1h;
      const sellers = r.extras?.sellers1h;
      if (buyers == null || sellers == null || buyers < MOST_BOUGHT_MIN_BUYERS || buyers <= sellers) continue;
      const net = buyers - sellers;
      const ratio = sellers > 0 ? buyers / sellers : Infinity;
      if (!best || net > best.net || (net === best.net && buyers / (buyers + sellers) > best.buyers / (best.buyers + best.sellers))) {
        best = { ...r, buyers, sellers, net, ratio, window: v.window };
      }
    }
  }
  return best;
}

/** The youngest qualifying pool, chosen before the list was cut (falls back to the shown launches). */
export function newestLaunch(data: NewLaunches): NewLaunch | null {
  if (data.newest !== undefined) return data.newest;
  return [...data.launches].sort((a, b) => a.ageHours - b.ageHours)[0] ?? null;
}

/**
 * The launch the "Newest launch" card shows: the youngest qualifier whose
 * token isn't already on another highlight card (`taken`: mint to card name).
 *   rank     its place by pool age among every qualifier (1 = newest); null
 *            when the qualifiers were cut and the place can't be known
 *   newest   the youngest qualifier, when it was skipped, and the card it is on
 *   repeat   the card it repeats, when every qualifier is already shown
 */
export function launchForCard(
  data: NewLaunches,
  taken: ReadonlyMap<string, string>,
): { launch: NewLaunch; rank: number | null; newest: { launch: NewLaunch; card: string } | null; repeat: string | null } | null {
  const first = newestLaunch(data);
  const seen = new Set<string>();
  const all = [...(first ? [first] : []), ...data.launches]
    .filter((l) => (seen.has(l.mint) ? false : (seen.add(l.mint), true)))
    .sort((a, b) => a.ageHours - b.ageHours);
  if (!all.length) return null;
  const complete = data.qualified == null || data.qualified <= all.length;
  const k = all.findIndex((l) => !taken.has(l.mint));
  if (k < 0) return { launch: all[0], rank: 1, newest: null, repeat: taken.get(all[0].mint) ?? null };
  return {
    launch: all[k],
    rank: k === 0 || complete ? k + 1 : null,
    newest: k > 0 ? { launch: all[0], card: taken.get(all[0].mint) ?? "" } : null,
    repeat: null,
  };
}

/**
 * Mints whose name or ticker is shared by a different token in the lists
 * given (everything on screen at once), so their rows can carry a venue tag.
 */
export function sharedNames(lists: { mint: string; name: string; symbol: string }[][]): Set<string> {
  const byKey = new Map<string, Set<string>>();
  for (const list of lists) {
    for (const t of list) {
      for (const key of [`n:${t.name.trim().toLowerCase()}`, `s:${t.symbol.trim().toUpperCase()}`]) {
        if (key.length <= 2) continue;
        const set = byKey.get(key) ?? new Set<string>();
        set.add(t.mint);
        byKey.set(key, set);
      }
    }
  }
  const out = new Set<string>();
  for (const set of byKey.values()) if (set.size > 1) for (const m of set) out.add(m);
  return out;
}

/** A trending row as an identity for sharedNames. */
export const ident = (r: JoinedRow) => ({ mint: r.row.mint, name: r.row.name, symbol: r.row.symbol });

/* ---------- Attention board ---------- */

export type Votes = TrendingExtras["sentiment"];

/**
 * A board cell's state when it has no rank. Only "not-searched" and
 * "not-trending" are facts (the list loaded and the token isn't on it);
 * "didnt-load" and "cant-check" are failures and are always worded as such.
 */
export type SearchState = "not-searched" | "didnt-load" | "cant-check";
export type TrendState = "not-trending" | "didnt-load";
export type VotesState = "didnt-load" | "not-loaded" | "not-checked" | null;

/**
 * Only "ok" makes missing votes a fact ("No votes yet"). A pool absent from the
 * votes snapshot (or extras cached before votesStatus existed) is "Not loaded".
 */
function votesStateOf(sentimentStatus: "ok" | "unavailable", extras: { votesStatus?: "ok" | "missing" | "unavailable" | "not-requested" } | null | undefined): VotesState {
  if (sentimentStatus !== "ok" || !extras) return "didnt-load";
  switch (extras.votesStatus) {
    case "ok":
      return null;
    case "unavailable":
      return "didnt-load";
    case "not-requested":
      return "not-checked";
    default:
      return "not-loaded";
  }
}

/** One Solana token on the attention board. */
export type BoardRow = {
  key: string;
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  href: string;
  /** Trending pool's venue and age, when the token is on the trending list */
  dex: string | null;
  ageHours: number | null;
  venue: string | null;
  /** Position in CoinGecko's trending searches; null with searchState saying why */
  searchRank: number | null;
  searchState: SearchState;
  /** GeckoTerminal's own trending position for the token's pool; null with trendState saying why */
  gtRank: number | null;
  trendState: TrendState;
  /** 24h change: the trending pool's price when trending, else CoinGecko's aggregate price */
  change: number | null;
  changeSource: "pool" | "coingecko";
  /** Price from the same source as `change`: the trending pool's, else CoinGecko's aggregate */
  price: number | null;
  /** Trending row's market cap (or FDV, by capKind), else CoinGecko's market cap; null when unknown */
  cap: number | null;
  capKind: "MC" | "FDV" | null;
  /** CoinGecko's 7d price series for a searched coin, when it sent numbers (it usually sends none) */
  spark: number[];
  votes: Votes;
  /** Why votes are missing when they are (null with no votes means nobody has voted) */
  votesState: VotesState;
};

/** A searched coin with no native Solana mint: listed in one compact line, linking out to CoinGecko. */
export type OffBoardCoin = {
  key: string;
  name: string;
  symbol: string;
  image: string | null;
  rank: number;
  href: string;
  /** bridged: native elsewhere with a bridged Solana copy; other: no Solana address; unmatched: CoinGecko's coin list didn't load */
  kind: "bridged" | "other" | "unmatched";
};

export type AttentionBoardData = {
  rows: BoardRow[];
  offBoard: OffBoardCoin[];
  searchOk: boolean;
  /** CoinGecko's coin list loaded, so searches could be matched to Solana mints */
  mintsKnown: boolean;
  /** The 24h trending list loaded with rows, so "not trending" is a fact */
  trendingLoaded: boolean;
  /** Rows that are both a top search and on the trending list */
  both: BoardRow[];
  /** How many coins CoinGecko's searches listed */
  listed: number;
};

/** Reciprocal-rank weight: being high on either list counts, being on both counts most. */
const weight = (rank: number | null) => (rank == null ? 0 : 1 / (4 + rank));

/**
 * One row per Solana token across CoinGecko's trending searches (coins with a
 * native Solana mint) and the trending rows the table shows, sorted by
 * combined attention, so every row has a Solana pool and can carry votes.
 * Searched coins that aren't native to Solana go to `offBoard`.
 */
export function attentionBoard(search: SearchTrends, day: TrendingView, limit = 10): AttentionBoardData {
  const searchOk = search.status === "ok";
  const mintsKnown = searchOk && search.mintsKnown === true;
  const trendingLoaded = day.report != null && day.rows.length > 0;
  const byMint = new Map(day.all.map((r) => [r.row.mint, r]));
  const used = new Set<string>();
  const out: (BoardRow & { score: number })[] = [];
  const offBoard: OffBoardCoin[] = [];
  const unsearched: SearchState = !searchOk ? "didnt-load" : !mintsKnown ? "cant-check" : "not-searched";
  const trendMissing: TrendState = trendingLoaded ? "not-trending" : "didnt-load";

  const fromRow = (r: JoinedRow, searchRank: number | null): BoardRow => ({
    key: `t:${r.row.mint}`,
    mint: r.row.mint,
    name: r.row.name,
    symbol: r.row.symbol,
    image: r.row.image,
    href: `/t/${r.row.mint}`,
    dex: r.row.dex,
    ageHours: r.row.ageHours,
    venue: r.row.venue,
    searchRank,
    searchState: unsearched,
    gtRank: r.row.gtRank,
    trendState: "not-trending",
    change: r.row.change24h,
    changeSource: "pool",
    price: r.row.priceUsd,
    cap: r.row.cap,
    capKind: r.row.cap != null ? r.row.capKind : null,
    spark: [],
    votes: r.extras?.sentiment ?? null,
    votesState: votesStateOf(day.sentimentStatus, r.extras),
  });

  for (const c of searchOk ? search.coins : []) {
    if (!c.solanaMint) {
      offBoard.push({
        key: c.coingeckoId,
        name: c.name,
        symbol: c.symbol,
        image: c.image,
        rank: c.rank,
        href: `https://www.coingecko.com/en/coins/${encodeURIComponent(c.coingeckoId)}`,
        kind: !mintsKnown ? "unmatched" : c.bridgedSolanaMint ? "bridged" : "other",
      });
      continue;
    }
    const joined = byMint.get(c.solanaMint);
    if (joined) {
      used.add(joined.row.mint);
      out.push({ ...fromRow(joined, c.rank), spark: c.sparkline, score: weight(c.rank) + weight(joined.row.gtRank) });
      continue;
    }
    out.push({
      key: `s:${c.coingeckoId}`,
      mint: c.solanaMint,
      name: c.name,
      symbol: c.symbol,
      image: c.image,
      href: `/t/${c.solanaMint}`,
      dex: null,
      ageHours: null,
      venue: null,
      searchRank: c.rank,
      searchState: unsearched,
      gtRank: null,
      trendState: trendMissing,
      change: c.change24h,
      changeSource: "coingecko",
      price: c.priceUsd,
      cap: c.marketCap,
      capKind: c.marketCap != null ? "MC" : null,
      spark: c.sparkline,
      votes: null,
      votesState: trendingLoaded ? "not-checked" : "didnt-load",
      score: weight(c.rank),
    });
  }
  for (const r of day.rows) {
    if (used.has(r.row.mint)) continue;
    out.push({ ...fromRow(r, null), score: weight(r.row.gtRank) });
  }
  const rows = out
    .sort((a, b) => b.score - a.score || (a.searchRank ?? 99) - (b.searchRank ?? 99))
    .slice(0, limit)
    .map((r) => {
      const { score, ...row } = r;
      void score;
      return row;
    });
  return {
    rows,
    offBoard: offBoard.sort((a, b) => a.rank - b.rank),
    searchOk,
    mintsKnown,
    trendingLoaded,
    both: rows.filter((r) => r.searchRank != null && r.gtRank != null),
    listed: search.coins.length,
  };
}

/** Scope's trending row for a token, by mint, for the rank chips beside attention signals. */
export function rowByHref(day: TrendingView, href: string | null): JoinedRow | null {
  const m = href ? /^\/t\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(href) : null;
  return m ? (day.all.find((r) => r.row.mint === m[1]) ?? null) : null;
}
