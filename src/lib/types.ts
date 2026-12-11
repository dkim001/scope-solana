export type Candle = {
  time: number; // unix seconds, candle open
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // USD
};

export type CatalystFamily = "liquidity" | "flow" | "attention" | "risk" | "market";

export type CatalystKind =
  | "new_pool"
  | "whale_buy"
  | "whale_sell"
  | "dev_sell"
  | "dev_buy"
  | "top_holder_sell"
  | "top_holder_buy"
  | "volume_spike"
  | "breakout"
  | "breakdown"
  | "trending"
  | "holder_surge"
  | "holder_drop"
  | "sector_move"
  | "sol_move"
  | "launch"
  | "liquidity_add"
  | "liquidity_remove";

export type Evidence = { label: string; href?: string };

export type Catalyst = {
  id: string;
  family: CatalystFamily;
  kind: CatalystKind;
  /** unix seconds */
  time: number;
  /** Short chip text for the chart, e.g. "Whale buy $48K" */
  label: string;
  /** One-line headline for the feed */
  title: string;
  /**
   * The event as a noun phrase, for prose that names it mid-sentence ("lined
   * up with the graduation from its launchpad bonding curve", "lined up with
   * $48K bought by wallet 7xKX…9abc"). Lower-case first letter unless it
   * starts with a name. Use it instead of lower-casing `title`, which is a
   * clause ("Graduated from…") and doesn't read as a noun.
   */
  phrase?: string;
  /** A plain-English sentence explaining what happened and why it matters */
  detail: string;
  /** Price move in the window around the event, percent */
  move?: number;
  /** USD size, where relevant */
  usd?: number;
  /**
   * The event's headline figure, written where the detector computes it (never
   * parsed back out of `label`): { label: "Volume", value: "8.2x" } for a
   * multiple, { label: "Size", value: "$48K" } for a trade or liquidity change.
   */
  measure?: { label: string; value: string };
  confidence: "high" | "medium" | "low";
  evidence: Evidence[];
  /** Higher ranks first in the feed and in the narrative */
  weight: number;
  /** A price move with no onchain event next to it */
  unexplained?: boolean;
  /** Wallet behind a flow event (whale, top holder or developer trades) */
  wallet?: string;
  /** Price moves: unix seconds the move began (open of its first candle) */
  startTime?: number;
  /** Price moves: unix seconds the move finished (close of its last candle) */
  endTime?: number;
};

export type Timeframe = "1D" | "7D" | "30D" | "90D";
