/**
 * Market movers across all of crypto (home hub band 01): the biggest 24h
 * gainers and losers among CoinGecko's top coins by market cap, plus BTC, ETH
 * and SOL, each with one plain-words reason picked from evidence Scope can
 * show (see src/lib/analysis/movers.ts for the rules).
 *
 * Every figure is CoinGecko's, over the 24 hours before `asOf`. A field that
 * didn't load is null, never a guess, and the reason says what was checked.
 */

/** One coin's figures from /coins/markets, normalized. */
export type MoverCoin = {
  id: string;
  symbol: string; // upper case
  name: string;
  image: string | null;
  rank: number | null; // CoinGecko market cap rank
  price: number | null;
  change1h: number | null; // percent
  change24h: number | null; // percent, price
  change7d: number | null; // percent, price
  change30d?: number | null; // percent, price
  change1y?: number | null; // percent, price
  marketCap: number | null;
  marketCapChange24h: number | null; // percent, market cap
  volume24h: number | null;
  ath: number | null;
  athDate: number | null; // ms
  /** 7-day hourly closes, oldest first, ending at `price` */
  spark7d: number[];
  /** Scope's page for a coin with a native Solana mint, else its CoinGecko page */
  href: string;
  external: boolean;
  /** Native Solana mint (wrapped SOL for SOL); null when it has none or its details didn't load */
  solanaMint: string | null;
};

/** CoinGecko category 24h market-cap move, from /coins/categories. */
export type CategoryMove = {
  id: string;
  name: string;
  marketCap: number;
  change24h: number; // percent, market cap
  /** 24h trading volume of the category's coins, USD; absent or null when CoinGecko sent none */
  volume24h?: number | null;
  /** Logos of the category's three largest coins, as CoinGecko lists them */
  top3?: string[];
};

/** A CoinGecko insight about one coin (Analyst plan). */
export type MoverInsight = { title: string; postedAt: number /* unix seconds */; relatedCoinIds: string[] };

/** A news headline about one coin (Analyst plan). */
export type MoverHeadline = { title: string; url: string; source: string; postedAt: number /* unix seconds */; relatedCoinIds: string[]; type: string };

/** What a reason rests on, strongest first. "flat" is a move too small to explain. */
export type ReasonSource = "insight" | "headline" | "sector" | "market" | "none" | "flat";

/** Source chips. Market, none and flat get no chip: their words already say where they come from. */
export const REASON_LABEL: Record<ReasonSource, string> = {
  insight: "CoinGecko insight",
  headline: "In the news",
  sector: "Sector",
  market: "Market",
  none: "None found",
  flat: "Steady",
};

/**
 * An insight or headline about the coin that is shown on its own labelled
 * line, never as the reason: one whose words don't describe the move ("In
 * CoinGecko insights"), or the best headline beside an insight reason ("Also
 * in the news").
 */
export type MoverMention = {
  kind: "insight" | "headline";
  /** "In CoinGecko insights", "In the news" or "Also in the news" */
  label: string;
  text: string;
  /** Posting time, with the outlet for a headline: "CoinGape 16:18 UTC" */
  meta: string;
  href: string | null;
};

/** One plain-words reason with its source, plus up to two checkable facts. */
export type MoverReason = {
  source: ReasonSource;
  /** The reason in plain words, numbers labelled with their window */
  text: string;
  /**
   * The same reason for the smaller tiles and rows: "Moved with the market" (the
   * lane head carries BTC's move), "No catalyst found; rose while BTC fell 8.7%
   * (24h)" (the first notable fact rides along). Equal to `text` otherwise.
   */
  brief: string;
  /** Where it comes from: an insight's or headline's posting time ("CoinDesk 14:02 UTC"), "CoinGecko category, 24h", or what didn't load */
  meta: string;
  /** A headline's link (opens in a new tab) */
  href: string | null;
  /** One or two supporting facts, each a short sentence with its window */
  facts: string[];
  /** An insight or headline shown beside the reason, labelled, never as the cause */
  also: MoverMention | null;
};

/** Which evidence was checked for a coin, so "no catalyst" never claims more than was looked at. */
export type Checked = {
  /** Headlines and insights were read for this coin (Analyst key, and the calls succeeded) */
  news: boolean;
  /** The coin's categories and the category moves both loaded */
  sector: boolean;
  /** A market benchmark (BTC, or total market cap for BTC) loaded */
  market: boolean;
};

export type MoverRow = MoverCoin & {
  reason: MoverReason;
  /** CoinGecko category names from /coins/{id}; null when they didn't load */
  categories: string[] | null;
};

/**
 * Something two or more shown movers have in common: a CoinGecko category, or
 * a word in their CoinGecko insight or headline titles (credited also to a
 * mover whose category is named for it). A count of what's shown, never a cause.
 */
export type MoverTheme = {
  /** "Quantum", or a category name such as "Privacy Coins" */
  label: string;
  basis: "keyword" | "category";
  count: number;
  total: number;
  /** Members, in list order */
  ids: string[];
  /** One plain sentence saying exactly what was counted */
  detail: string;
};

/**
 * Why the band has no list: CoinGecko refused the request (a permanent 4xx,
 * such as a bad key), didn't answer (429, 5xx, a timeout), or answered with
 * nothing that passed the filters.
 */
export type MoversProblem = { kind: "refused" | "busy" | "empty"; status: number | null };

export type MoversData = {
  status: "ok" | "unavailable";
  /** Set when status is "unavailable" */
  problem: MoversProblem | null;
  /** When CoinGecko last updated the snapshot (the newest last_updated in /coins/markets, ms); 0 when it didn't load */
  asOf: number;
  majors: MoverRow[];
  gainers: MoverRow[];
  losers: MoverRow[];
  /** Coins ranked after exclusions (of the top `scanned` by market cap) */
  ranked: number;
  scanned: number;
  /** An Analyst key is set, so headlines and insights are checked */
  keyed: boolean;
  /** Recorded failures in plain words, for the method note; never shown as facts */
  failures: string[];
  /** What 2+ gainers (or losers) shown have in common; null when nothing is shared */
  themes: { gainers: MoverTheme | null; losers: MoverTheme | null };
  /** Market benchmarks used by the reasons */
  market: { btc24h: number | null; total24h: number | null };
};
