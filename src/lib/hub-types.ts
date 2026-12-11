import type { TrendingResult } from "./market-report";

/**
 * Contract for the information-hub data (home page and the token page's
 * attention panel). Implemented by src/lib/cg/hub.ts (fetchers, cached),
 * src/lib/cg/market.ts (the trending snapshot) and src/lib/hub-report.ts (pure
 * interpretation). UI code imports only these types and the exported
 * functions named here.
 *
 * Honesty rules:
 *  - every metric is labelled by its real source and window. CoinGecko search
 *    trends are "most searched on CoinGecko", never "most talked about on X";
 *  - a failure is never reported as "nothing happened": every list that can
 *    fail carries a status, and an empty list with status "ok" means the data
 *    loaded and nothing qualified.
 */

export type HubStatus = "ok" | "needs-key" | "unavailable";

/* ---------- Search trends ---------- */

/** Coins trending in CoinGecko search (GET /search/trending). Covers all of crypto, not only Solana. */
export type SearchTrend = {
  rank: number; // 1-based position in CoinGecko's trending searches
  coingeckoId: string;
  name: string;
  symbol: string;
  image: string | null;
  marketCapRank: number | null;
  /** CoinGecko's aggregate price across all markets (not a single Solana pool) */
  priceUsd: number | null;
  /** CoinGecko's aggregate 24h price change, percent */
  change24h: number | null;
  marketCap: number | null;
  volume24h: number | null;
  sparkline: number[]; // price points if CoinGecko provides them, else []
  /**
   * The coin's Solana mint, only when the coin is NATIVE to Solana: CoinGecko
   * lists "solana" first among its platforms (or the mint is a Pump.fun or
   * LetsBonk mint). Null for coins on other chains and for bridged copies.
   */
  solanaMint: string | null;
  /**
   * A Solana address for a coin that is native to another chain (ApeCoin,
   * Chainlink, USDC...). It is a bridged copy with its own, usually tiny,
   * Solana market: never present it as the searched coin's Solana token.
   */
  bridgedSolanaMint: string | null;
};

export type SearchTrends = {
  status: HubStatus;
  asOf: number;
  coins: SearchTrend[];
  /**
   * False when CoinGecko's coin list (id -> Solana mint) didn't load, so no coin
   * could be matched to Solana: every solanaMint is null for that reason, not
   * because none trades on Solana. Skip "no Solana token made the list"
   * wording then. Absent on hand-built fallbacks; treat absent as false.
   */
  mintsKnown?: boolean;
};

/* ---------- Global market ---------- */

/** CoinGecko's own fear and greed keys, as /global sends them. */
export type FearGreedKey = "extreme_fear" | "fear" | "neutral" | "greed" | "extreme_greed";

/** CoinGecko /global plus its fear and greed index. */
export type GlobalMarket = {
  status: HubStatus;
  totalMarketCapUsd: number | null;
  marketCapChange24h: number | null; // percent
  totalVolumeUsd: number | null;
  btcDominance: number | null;
  solDominance: number | null;
  /**
   * CoinGecko's index exactly as sent: value 0..100, `key` its own label key
   * (one of FearGreedKey, or another string if CoinGecko adds one) and `label`
   * that key in words ("Extreme fear"). Colour and word by `key`; CoinGecko
   * publishes no numeric band edges, so never derive the label from the value.
   */
  fearGreed: { value: number; label: string; key: string } | null;
};

/* ---------- Trending: one snapshot ---------- */

/** One point of a price path: the price `hoursAgo` hours before the snapshot. */
export type PathPoint = { hoursAgo: number; price: number };

/**
 * Per-pool extras for trending rows, built from the SAME GeckoTerminal
 * trending payload as the rows (one snapshot, so a row's reason, counts and
 * change always agree). `asOf` equals the TrendingReport's asOf.
 */
export type TrendingExtras = {
  pool: string;
  /** Snapshot time in ms; equals the report's asOf (a cheap same-snapshot check) */
  asOf: number;
  /** Pool age in hours at the snapshot; null when GeckoTerminal has no creation time */
  ageHours: number | null;
  /**
   * Coarse price path rebuilt from GeckoTerminal's change windows, oldest
   * first, with true time: hoursAgo 24, 6, 1, 0.5, 0.25, 1/12 and 0. Windows
   * older than the pool are dropped. For a pool under 24 hours old the first
   * point is its opening price at hoursAgo = ageHours (GeckoTerminal's 24h
   * change covers the pool's whole life then); see pathFromOpen. Place x by
   * hoursAgo, never by index. Fewer than 2 points means no path.
   */
  path: PathPoint[];
  /** True when path[0] is the pool's opening price (pool younger than 24 hours) */
  pathFromOpen: boolean;
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  /** Transactions in the last hour (not people) */
  buys1h: number;
  sells1h: number;
  /** Unique wallets in the last hour; null when GeckoTerminal sent no wallet counts */
  buyers1h: number | null;
  sellers1h: number | null;
  /** Transactions in the last 24 hours (the pool's whole life when younger) */
  buys24h: number;
  sells24h: number;
  /** Unique wallets in the last 24 hours (the pool's whole life when younger); null when not sent */
  buyers24h: number | null;
  sellers24h: number | null;
  volume1h: number | null;
  /**
   * GeckoTerminal community votes for the pool. Read from a separate, slower
   * cached call and merged by pool address (only these fields). Read
   * votesStatus before saying anything: null here means "no community data"
   * only when votesStatus is "ok". bullishPct/bearishPct are null when nobody
   * has voted (votesStatus "ok").
   */
  sentiment: { bullishPct: number | null; bearishPct: number | null; suspiciousReports: number | null } | null;
  /**
   * Why `sentiment` is what it is, for this pool:
   *   ok             the pool is in the votes snapshot; sentiment is GeckoTerminal's
   *                  (null = no community data, bullishPct null = nobody voted: "No votes yet")
   *   missing        the votes call loaded but this pool isn't in it. The votes are cached
   *                  2 minutes and the list 1 minute, so a pool that just joined the list
   *                  may not be in the votes yet. Say "Not loaded", never "No votes yet"
   *   unavailable    the votes call failed (TrendingBundle.sentimentStatus "unavailable")
   *   not-requested  votes are only read for the 24h list; the 1h bundle never asks
   * Absent only on extras cached before this field existed: treat absent as
   * "missing" (never as "no votes").
   */
  votesStatus?: "ok" | "missing" | "unavailable" | "not-requested";
};

/**
 * The trending list and its extras from one GeckoTerminal snapshot.
 *   result           the existing getTrendingResult shape (status, report, plan, message)
 *   extras           keyed by pool address; every report row's pool has an entry
 *   extrasStatus     "ok" when the report has rows (extras come from the same pools, one per row);
 *                    "unavailable" when it has none (result.status and result.message say why:
 *                    a refused or rate-limited call, or a list with nothing left after filters)
 *   walletCountsKnown at least one row carries unique buyer/seller counts for the last
 *                    hour. False with rows present means GeckoTerminal sent transaction
 *                    counts only: say "buyer counts didn't load", not "nobody qualified"
 *   sentimentStatus  whether the community-vote call loaded. Even when "ok", a pool can be
 *                    missing from it: check each extras' votesStatus
 *   sentimentRequested false for the 1h bundle: votes are only read for the 24h list (nothing
 *                    shows 1h votes), so the 1h bundle spends no GeckoTerminal call on them.
 *                    sentimentStatus is "unavailable" then and every votesStatus "not-requested"
 */
export type TrendingBundle = {
  result: TrendingResult;
  extras: Map<string, TrendingExtras>;
  extrasStatus: "ok" | "unavailable";
  walletCountsKnown: boolean;
  sentimentStatus: "ok" | "unavailable";
  sentimentRequested?: boolean;
};

/* ---------- New launches ---------- */

/**
 * Pools opened in the last 48h that pass a liquidity and activity bar. Read
 * from a SAMPLE: Solana's most-traded pools by 24h transactions (GET
 * /onchain/networks/solana/pools, 20 pools keyless, 40 with a demo key) or,
 * with an Analyst key, the megafilter. /new_pools only holds the last minute
 * or so of Solana launches. See NEW_LAUNCH_RULES in src/lib/hub-report.ts.
 *
 * Every time here is the POOL's, not the token's: a Pump.fun token trades on
 * its bonding curve before its PumpSwap pool opens. Say "pool age" and "since
 * pool opened", never "since launch".
 */
export type NewLaunch = {
  mint: string;
  pool: string;
  name: string;
  symbol: string;
  image: string | null;
  dex: string;
  /** Launchpad read from the mint address suffix (…pump, …bonk); null for other mints */
  launchpad: "Pump.fun" | "LetsBonk" | null;
  /** Pool age in hours ("pool age"), not the token's age */
  ageHours: number;
  /** When the pool opened (ISO), from GeckoTerminal */
  poolOpenedAt: string | null;
  liquidityUsd: number;
  volume24h: number | null;
  marketCap: number | null;
  capKind: "MC" | "FDV";
  /** Price change since the pool opened (GeckoTerminal's 24h change while the pool is under 24h old); null for older pools */
  change: number | null;
  /** Unique wallets over buyersWindow */
  buyers: number | null;
  sellers: number | null;
  /** "since open" when the pool is 24 hours old or younger (the 24h counts cover its whole life), else "24h" */
  buyersWindow: "24h" | "since open";
  /**
   * "trending": the same pool is on the 24h trending list, so every figure was
   * taken from that row (same snapshot as the trending table and top gainer);
   * "pools": figures from the launch scan.
   */
  figuresFrom: "trending" | "pools";
  /** Snapshot time (ms) of the figures */
  figuresAsOf: number;
  /** One plain line, e.g. "$84K liquidity, 1,240 buyers since the pool opened 6 hours ago" */
  note: string;
};

export type NewLaunches = {
  status: HubStatus;
  asOf: number;
  /** Best-scoring launches, at most NEW_LAUNCH_RULES.max, one per token */
  launches: NewLaunch[];
  /** Pools read in the sample */
  scanned: number;
  /** What was scanned, in one plain line for the section's source label, e.g. "Pools under 48 hours old among Solana's 20 most-traded pools by 24h transactions" */
  basis?: string;
  /** "most-traded": a page sample of Solana's most-traded pools; "megafilter": a direct search (Analyst key) */
  sample?: "most-traded" | "megafilter";
  /** The sample in a few words for scoped copy, e.g. "Solana's 20 most-traded pools" ("4 among Solana's 20 most-traded pools") */
  sampleLabel?: string;
  /** Tokens that cleared the bar before the cut to `launches` */
  qualified?: number;
  /** The youngest of all qualifying tokens (their best-scoring pool), chosen before the cut so it can't be skipped; null when none qualified */
  newest?: NewLaunch | null;
};

/* ---------- Attention vs price ---------- */

/** "Attention vs price": tokens where CoinGecko search attention and price disagree. */
export type AttentionSignal = {
  key: string;
  name: string;
  symbol: string;
  image: string | null;
  href: string | null; // /t/{mint} for a native Solana mint, else the external CoinGecko URL
  kind: "attention-leads" | "price-leads";
  /** e.g. "#3 most searched on CoinGecko, CoinGecko price +1.2% in 24h" */
  detail: string;
  change24h: number | null;
  /** Where change24h comes from: CoinGecko's aggregate price, or the token's GeckoTerminal trending pool */
  changeSource: "coingecko" | "geckoterminal-pool";
  /** Position in CoinGecko's trending searches; null when not in them */
  searchRank: number | null;
  /**
   * GeckoTerminal's own position for the token's pool in its 24h Solana
   * trending list (the raw rank, before Scope drops SOL and stablecoins). Null
   * when the token isn't on it, or the list didn't load (see priceSide).
   */
  trendingRank: number | null;
};

/**
 * Result of getAttentionSignals.
 *   status      the search side: without CoinGecko searches nothing can be judged
 *   mintsKnown  CoinGecko's coin list loaded, so Solana mints could be matched
 *   priceSide   whether "price-leads" was checked:
 *                 checked               the trending list and the mint map both loaded
 *                 trending-unavailable  the trending list didn't load: only search attention was checked
 *                 mints-unavailable     the coin list didn't load: movers couldn't be matched to searches
 *   checkedRows how many trending rows were checked (the rows the trending table shows)
 *   unlistedMovers trending tokens among those rows that moved more than ATTENTION_RULES.movePct
 *               but aren't listed on CoinGecko, so they can never appear in its searches; they
 *               are left out of "price-leads" rather than called "not searched"
 * The optional fields are absent only on hand-built fallbacks.
 */
export type AttentionSignals = {
  status: HubStatus;
  signals: AttentionSignal[];
  mintsKnown?: boolean;
  priceSide?: "checked" | "trending-unavailable" | "mints-unavailable";
  checkedRows?: number;
  unlistedMovers?: number;
};

/* ---------- Launchpad scoreboard ---------- */

/**
 * One launchpad's showing on the trending list and among new launches.
 * Launchpad is read from the mint address suffix (…pump = Pump.fun, …bonk =
 * LetsBonk); "Other" is every other mint, not a launchpad.
 */
export type LaunchpadScore = {
  key: "pump.fun" | "letsbonk" | "other";
  name: "Pump.fun" | "LetsBonk" | "Other mints";
  /** Tokens from this launchpad among the trending rows checked */
  trending: number;
  /** Summed 24h volume of those tokens' trending pools */
  volume24h: number;
  /** Share of the checked rows' summed 24h volume, percent; null when the total is 0 */
  volumeShare: number | null;
  /** How many are up / down over 24h (pool price change) */
  up: number;
  down: number;
  /** Median 24h change of those tokens' pools; null with no changes */
  medianChange24h: number | null;
  /** The biggest 24h gain among them (pool price change); null when none is up */
  best: { mint: string; pool: string; name: string; symbol: string; image: string | null; change24h: number } | null;
  /** DEX families those tokens trade on, most first (PumpSwap, Raydium...) */
  venues: { name: string; count: number }[];
  /** Up to 4 tokens for an avatar stack, in trending order */
  tokens: { mint: string; symbol: string; image: string | null }[];
  /** Tokens from this launchpad among the new launches that cleared the bar */
  launches: number;
};

export type LaunchpadScoreboard = {
  /** The trending side: "ok" with rows, else why not (rows empty) */
  status: HubStatus;
  /** Snapshot time of the trending rows (ms) */
  asOf: number;
  /** Always the 24h trending list */
  window: "24h";
  /** Trending rows checked (the rows the trending table shows) */
  trendingCount: number;
  /** New launches counted; null when they didn't load (never 0 for a failure) */
  launchCount: number | null;
  /** Rows, launchpads first then "Other mints", only those with a trending token or a launch */
  rows: LaunchpadScore[];
  /** One plain line naming the sources, e.g. "Launchpad read from the mint address suffix (…pump, …bonk), across the top 12 tokens of GeckoTerminal's 24h Solana trending list and 4 new launches that cleared the bar" */
  basis: string;
};

/* ---------- News ---------- */

export type NewsItem = {
  title: string;
  url: string;
  source: string;
  postedAt: number; // unix seconds
  relatedCoinIds: string[];
  type: string; // "news" | "guide" | ...
};

export type News = { status: HubStatus; items: NewsItem[] };

export type Insight = { title: string; description: string; postedAt: number; relatedCoinIds: string[] };
export type Insights = { status: HubStatus; items: Insight[] };

/* ---------- Token page ---------- */

/** Token-page attention panel. */
export type TokenAttention = {
  /** Position in CoinGecko trending searches when THIS address is the coin's native Solana mint; null otherwise (check searchStatus first) */
  searchRank: number | null;
  trendingRank: number | null; // GeckoTerminal trending pools rank (already in the report; repeated for convenience)
  /** Null with sentimentStatus "ok" means GeckoTerminal has no community data for the pool */
  sentiment: { bullishPct: number | null; bearishPct: number | null; suspiciousReports: number | null } | null;
  twitter: string | null; // handle from token info
  telegram: string | null;
  website: string | null;
  news: News;
  insights: Insights;
  /** Whether CoinGecko's search list loaded. Not "ok" means searchRank null is "didn't load", not "not in the top 15" */
  searchStatus?: HubStatus;
  /** Whether the community-vote call loaded. "unavailable" means sentiment null is "didn't load", not "no votes" */
  sentimentStatus?: "ok" | "unavailable";
  /**
   * When this address is a bridged Solana copy of a coin that is in CoinGecko's
   * searches (the searches are for the original on its home chain), that coin's
   * search position; null otherwise. Never show it as this token's rank.
   */
  searchRankNonNative?: number | null;
};

/*
 * Functions the UI may call (all async, cached, never throw for expected
 * failures; they return a status instead):
 *
 *   getTrendingBundle(window: "24h" | "1h"): Promise<TrendingBundle>   // src/lib/cg/hub.ts; rows + extras from ONE snapshot
 *   getTrendingResult(window): Promise<TrendingResult>                 // src/lib/cg/market.ts; same snapshot as the bundle
 *   getTrendingExtras(window): Promise<Map<string, TrendingExtras>>    // kept for compatibility; prefer getTrendingBundle
 *   getPoolPricePath(pool: string): Promise<{ status: "ok" | "unavailable"; path: PathPoint[]; asOf: number }> // real hourly closes, last 24h
 *   getSearchTrends(): Promise<SearchTrends>
 *   getGlobalMarket(): Promise<GlobalMarket>
 *   getNewLaunches(): Promise<NewLaunches>
 *   getLaunchpadScoreboard(): Promise<LaunchpadScoreboard>
 *   getMarketNews(): Promise<News>
 *   getMarketInsights(): Promise<Insights>
 *   getAttentionSignals(): Promise<AttentionSignals>
 *   getTokenAttention(args: { address: string; coingeckoId: string | null; pools: string[]; twitter: string | null; telegram: string | null; website: string | null; trendingRank: number | null }): Promise<TokenAttention>
 *   getTrendingTable(): Promise<TrendingTableData>                    // v5 trending table: 24h p1+p2 and 1h p1 lists, one row per mint
 *   getTrendingTableFull(): Promise<TrendingTableData>                // two pages of each of the 24h, 1h, 6h and 5m lists (key only past 24h p1 and 1h p1), ranks for all four
 *   getTokenSafetyMany(mints: string[]): Promise<Map<string, TokenSafety>> // holders, GT score, authorities (key only, 6h cache)
 *   getPoolCandles24h / getPoolCandlesMany                             // src/lib/cg/pool-candles.ts; real hourly candles
 */

/* ---------- Trending table (v5, the Solana page) ---------- */

/** One window's figures for a table pool. Counts are transactions; buyers/sellers are unique wallets (null when not sent). */
export type TableWindowStats = {
  change: number | null;
  volume: number | null;
  buys: number;
  sells: number;
  buyers: number | null;
  sellers: number | null;
  /** Unique wallets that bought or sold in the window (GeckoTerminal's unique_traders); null when not sent */
  traders: number | null;
};

/** GeckoTerminal's trending windows. 5m and 6h are read only with a key. */
export type TableWindow = "5m" | "1h" | "6h" | "24h";

/** A trending list's state: read and loaded, read and failed, or not read (keyless skips 5m and 6h). */
export type TableListState = "ok" | "unavailable" | "not-read";

/**
 * A pool from GeckoTerminal's Solana trending lists (24h pages 1 and 2, 1h
 * page 1; getTrendingTableFull adds 1h page 2 and the 6h and 5m lists, pages 1
 * and 2), one per token (the first listing wins), stablecoins, SOL and
 * tokenized securities removed. Every figure is the pool's own, from one read.
 */
export type TrendingTablePool = {
  pool: string;
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  coingeckoId: string | null;
  dex: string;
  venue: string;
  launchpad: "Pump.fun" | "LetsBonk" | null;
  priceUsd: number | null;
  /** Market cap, or FDV when CoinGecko has no market cap (capKind says which) */
  cap: number | null;
  capKind: "MC" | "FDV";
  liquidity: number | null;
  ageHours: number | null;
  w: Record<TableWindow, TableWindowStats>;
  /** Unique wallets that traded in 24h */
  traders24h: number | null;
  /** USD bought and sold in 24h (pools/multi volume breakdown); null when that call failed */
  buyVolume24h: number | null;
  sellVolume24h: number | null;
  /** GeckoTerminal community suspicious-report count */
  suspiciousReports: number | null;
  /** 1-based position among the kept tokens of that window's trending list; null when not on it (5m and 6h only in getTrendingTableFull) */
  rank: { "24h": number | null; "1h": number | null; "5m"?: number | null; "6h"?: number | null };
};

export type TrendingTableData = {
  /** "ok" when at least one list loaded */
  status: "ok" | "unavailable";
  asOf: number;
  pools: TrendingTablePool[];
  lists: { "24h": "ok" | "unavailable"; "1h": "ok" | "unavailable"; "5m"?: TableListState; "6h"?: TableListState };
  /** Whether the buy/sell dollar split loaded (wash-trading's balanced-dollars test needs it) */
  volumeBreakdown: "ok" | "partial" | "unavailable";
  /** SOL in USD, read from the SOL-quoted pools of the same lists */
  solPriceUsd: number | null;
  /** What to show instead of the table when nothing loaded */
  message: string | null;
};

/** Token facts screening uses, from GeckoTerminal token info (kept 6 hours). */
export type TokenSafety = {
  status: "ok" | "unavailable";
  holders: number | null;
  gtScore: number | null;
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  /** The token's logo from GeckoTerminal token info, when it has one (fills rows whose list entry had none) */
  image?: string | null;
};
