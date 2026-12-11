/**
 * The scanner's wire format: what src/lib/cg/scanner.ts builds and what the
 * /api/scanner route and the board island exchange. Plain data only, so the
 * client imports it without pulling in server code.
 */

export type ScanColumnId = "new" | "stretch" | "graduated";

/** Bonding curves at or past this share of the way to graduation make the "Almost graduated" column. */
export const STRETCH_MIN = 50;

/** Pools younger than this many hours (the page's method text says "an hour") skip the screening checks that need a track record (estimated fees against the cap, buying against selling wallets). */
export const SCREEN_FRESH_HOURS = 1;

/** How often the board asks /api/scanner for a new snapshot. */
export const SCAN_POLL_MS = 15_000;

/** Launchpad families the filter offers. "none" is a pool that never sat on a launchpad curve. */
export type LaunchpadId = "pump" | "bonk" | "bags" | "meteora" | "launchlab" | "none";

export const LAUNCHPAD_LABEL: Record<LaunchpadId, string> = {
  pump: "Pump.fun",
  bonk: "LetsBonk",
  bags: "Bags",
  meteora: "Meteora DBC",
  launchlab: "Raydium LaunchLab",
  none: "No launchpad",
};

export type ScanSignal = { label: string; detail: string; strength: "strong" | "weak" };

export type ScanCard = {
  pool: string;
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  /** GeckoTerminal dex id and its display name */
  dex: string;
  venue: string;
  launchpad: LaunchpadId;
  /** The pool is a launchpad bonding curve (Pump.fun, LetsBonk, Bags, Meteora DBC, Raydium LaunchLab) */
  curvePool: boolean;
  quote: string;
  /** Pool creation, ms since epoch */
  createdAt: number | null;
  /** When the token's launchpad curve completed (CoinGecko launchpad_details), ms since epoch */
  graduatedAt: number | null;
  priceUsd: number | null;
  cap: number | null;
  capKind: "MC" | "FDV";
  liquidity: number | null;
  vol1h: number | null;
  vol24h: number | null;
  change1h: number | null;
  change24h: number | null;
  buys1h: number | null;
  sells1h: number | null;
  buyers1h: number | null;
  sellers1h: number | null;
  /** Graduation percentage while the token is still on its bonding curve, else null */
  bonding: number | null;
  level: "clear" | "caution" | "likely-rug";
  signals: ScanSignal[];
  /** Tracked KOL wallets (kolscan.io list) that bought this token in the last 24h; 0 when none or unknown */
  kols: number;
};

export type ScanColumn = {
  id: ScanColumnId;
  status: "ok" | "needs-key" | "unavailable";
  /** When the figures were read from CoinGecko, ms since epoch (0 when nothing loaded) */
  asOf: number;
  cards: ScanCard[];
  /** What was read and what failed, in words */
  note: string | null;
};

export type ScannerData = {
  columns: Record<ScanColumnId, ScanColumn>;
  kols: { status: "ok" | "needs-key" | "unavailable" | "pending"; asOf: number };
  /** Server time of this snapshot, ms since epoch */
  servedAt: number;
};
