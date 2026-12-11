import { duration, fmtUsd } from "@/lib/format";

/**
 * What the catalyst feed actually checked, so an empty feed (or a feed with
 * gaps) never claims a negative it didn't look for. Mirrors
 * TokenReport["coverage"].
 */
export type FeedCoverage = {
  candleCount: number;
  whaleFrom: number | null;
  whaleTo: number | null;
  /** "all" pools or only the "main" pool, when known */
  whaleScope?: "all" | "main" | null;
  liquidityChecked: boolean;
  degraded: string[];
};

export type FeedWindow = {
  /** unix seconds of the first loaded candle, or null when there are none */
  candleStart: number | null;
  /** unix seconds where the last loaded candle closes */
  candleEnd: number | null;
  whaleMinUsd: number;
  /** report generation time, unix seconds */
  now: number;
};

/** "in the last 24 hours" or "between Dec 1, 3:00 PM and 9:00 PM UTC": the span large trades were checked over. */
export function tradeWindow(cov: Pick<FeedCoverage, "whaleFrom" | "whaleTo">, now: number): string | null {
  if (cov.whaleFrom == null || cov.whaleTo == null) return null;
  const from = Math.min(cov.whaleFrom, cov.whaleTo);
  // A window that runs up to the report time reads as "the last N hours".
  if (now - cov.whaleTo <= 15 * 60) return `in the last ${duration(Math.max(60, now - from) * 1000)}`;
  const fmt = (t: number) =>
    new Date(t * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return `between ${fmt(from)} and ${fmt(cov.whaleTo)} UTC`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Candles the move detector needs before it looks for sharp moves or volume spikes (detectMoves in catalysts.ts). */
export const MIN_MOVE_CANDLES = 12;

/** What wasn't checked, as clauses ("large trades didn't load"). */
function unchecked(cov: FeedCoverage): string[] {
  const failed = new Set(cov.degraded);
  const out: string[] = [];
  if (failed.has("candles")) out.push("price history didn't load, so sharp moves weren't checked");
  else if (cov.candleCount === 0) out.push("there's no price history yet, so sharp moves weren't checked");
  else if (cov.candleCount < MIN_MOVE_CANDLES) out.push("price history is still too short to check for sharp moves or volume spikes");
  if (cov.whaleFrom == null || cov.whaleTo == null) out.push(failed.has("whales") ? "large trades didn't load" : "large trades weren't checked");
  if (failed.has("pools")) out.push("the pool list didn't load, so new pools weren't checked");
  if (!cov.liquidityChecked) out.push(failed.has("liquidity") ? "liquidity adds and removals didn't load" : "liquidity adds and removals weren't checked");
  return out;
}

/** The empty-feed message: each negative only for what was checked, and over the span it covered. */
export function emptyFeedMessage(cov: FeedCoverage, w: FeedWindow): string {
  const failed = new Set(cov.degraded);
  const checked: string[] = [];
  const hasCandles = !failed.has("candles") && cov.candleCount > 0 && w.candleStart != null && w.candleEnd != null;
  // Sharp moves are only looked for once there are enough candles; new pools are looked for from the first candle.
  if (hasCandles && cov.candleCount >= MIN_MOVE_CANDLES) checked.push(`no sharp moves or volume spikes in ${duration((w.candleEnd! - w.candleStart!) * 1000)} of price data`);
  const tw = tradeWindow(cov, w.now);
  if (tw) checked.push(`no trades over ${fmtUsd(w.whaleMinUsd)}${cov.whaleScope === "main" ? " in the main pool" : ""} ${tw}`);
  if (!failed.has("pools")) {
    // New pools are looked for from the first candle on, or over 7 days without candles.
    const since = hasCandles ? w.now - w.candleStart! : 7 * 86_400;
    checked.push(`no sizable new pools in the last ${duration(since * 1000)}`);
  }
  if (cov.liquidityChecked) checked.push("no large liquidity adds or removals");

  const missing = unchecked(cov);
  const parts: string[] = [];
  parts.push(checked.length ? `Nothing notable found: ${list(checked)}.` : "Nothing to show.");
  for (const m of missing) parts.push(`${cap(m)}.`);
  return parts.join(" ");
}

/** A short note under a non-empty feed when some sources weren't checked. Null when everything was. */
export function feedGapNote(cov: FeedCoverage): string | null {
  const missing = unchecked(cov);
  return missing.length ? missing.map((m) => `${cap(m)}.`).join(" ") : null;
}
