import { HEAT_SCALES, type HeatScale } from "@/lib/treemap";

/**
 * The trenches map's data as sent to its client island (v5.1): one compact
 * record per token, every figure GeckoTerminal's, with the readout's facts
 * already formatted on the server. Shared by the server section and the
 * island, so nothing here may import server code.
 */

export type TrenchWin = "5m" | "1h" | "6h" | "24h";
export type TrenchSize = "volume" | "cap" | "liquidity";

export const TRENCH_WINS: TrenchWin[] = ["5m", "1h", "6h", "24h"];
export const TRENCH_SIZES: { key: TrenchSize; label: string; short: string; noun: string }[] = [
  { key: "volume", label: "24h volume", short: "Volume", noun: "24h volume" },
  { key: "cap", label: "Market cap", short: "Market cap", noun: "market cap (FDV when CoinGecko has no market cap)" },
  { key: "liquidity", label: "Liquidity", short: "Liquidity", noun: "pool liquidity" },
];

export type TrenchLite = {
  mint: string;
  /** Symbol made unique on the map */
  label: string;
  name: string;
  image: string | null;
  group: string;
  /** Price change per window, percent; the pool's whole life for a window longer than the pool */
  c: Record<TrenchWin, number | null>;
  volume: number;
  liquidity: number;
  cap: number | null;
  /** One short line per size view for big tiles, e.g. "$1.2M volume, PumpSwap" */
  sub: Record<TrenchSize, string>;
  /** Readout facts, formatted on the server */
  facts: [string, string][];
  level: "clear" | "caution" | "likely-rug";
  signals: string[];
  /** The strongest signal's detail, with its numbers */
  lead: string | null;
  /** Pool younger than 24h: its 24h change is since launch */
  young: boolean;
};

/**
 * Colour scales per window, on log return like the 1h and 24h trench scales
 * (lib/treemap.ts), so a -50% move is as strong as +100%. The 5m and 6h steps
 * sit between and around them in proportion to how far tokens move in that time.
 */
export const TRENCH_SCALES: Record<TrenchWin, HeatScale> = {
  "5m": {
    id: "trench-5m",
    dead: 0.5,
    steps: [1.5, 4, 10, 25, 50],
    log: true,
    caption: "5m change",
    note: "Colour uses log return, so −50% is as strong as +100%; grey inside ±0.5%, full at +50% or −33% in 5 minutes.",
  },
  "1h": HEAT_SCALES["trench-1h"],
  "6h": {
    id: "trench-6h",
    dead: 2,
    steps: [6, 15, 35, 75, 200],
    log: true,
    caption: "6h change",
    note: "Colour uses log return, so −50% is as strong as +100%; grey inside ±2%, full at +200% or −67% in 6h.",
  },
  "24h": HEAT_SCALES["trench-24h"],
};

export const WIN_WORDS: Record<TrenchWin, string> = { "5m": "5 minutes", "1h": "1 hour", "6h": "6 hours", "24h": "24 hours" };

/**
 * The reader's map choice, kept in a first-party cookie ("24h.volume") so the
 * server lays out the same view the browser will show: no relayout flash after
 * hydration. A view preference only, never personal data.
 */
export const TRENCH_COOKIE = "scope_trenches";
export type TrenchPref = { win: TrenchWin; size: TrenchSize };
export const TRENCH_DEFAULT: TrenchPref = { win: "24h", size: "volume" };

export function parseTrenchPref(raw: string | null | undefined): TrenchPref {
  const [w, s] = (raw ?? "").split(".");
  return {
    win: TRENCH_WINS.includes(w as TrenchWin) ? (w as TrenchWin) : TRENCH_DEFAULT.win,
    size: TRENCH_SIZES.some((x) => x.key === s) ? (s as TrenchSize) : TRENCH_DEFAULT.size,
  };
}

export const trenchPrefValue = (p: TrenchPref) => `${p.win}.${p.size}`;
