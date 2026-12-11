import type { Candle } from "../types";
import { duration } from "../format";

/**
 * Volume-at-price ("where did the recent buyers get in?").
 *
 * Every trade has a buyer at the traded price, so the distribution of traded
 * volume across price is a fair proxy for the cost basis of *recent* buyers.
 * It is not a count of holders in profit. Wallet-level cost basis can't be
 * computed honestly from public data for most tokens: transfers carry no price,
 * pool and exchange accounts look like holders, and early buys predate the
 * available trade history. So we report this proxy and label it as one.
 */

export type ProfileBin = { lo: number; hi: number; mid: number; volume: number; share: number };

export type VolumeProfile = {
  bins: ProfileBin[];
  totalVolume: number;
  /** Volume-weighted average price over the window */
  vwap: number;
  /** Price where half the window's volume traded above and half below */
  medianPrice: number;
  /** Most-traded bin */
  poc: ProfileBin;
  /** Share of window volume that traded above the current price (0..1) */
  shareAbove: number;
  /** Price range holding the central 70% of volume */
  valueArea: { lo: number; hi: number };
  /** Largest volume shelf below current price: likely support */
  supportBelow: ProfileBin | null;
  /** Largest volume shelf above current price: likely resistance (bag holders waiting to break even) */
  resistanceAbove: ProfileBin | null;
  /** unix seconds: open of the first candle used */
  windowStart: number;
  /** unix seconds: open of the last candle used (the window runs to windowEnd + intervalSeconds) */
  windowEnd: number;
  /** Seconds per candle the profile was built from, e.g. 14400 for 4-hour candles */
  intervalSeconds: number;
};

/** Median gap between consecutive candles, as a fallback when the caller doesn't say. */
function inferInterval(candles: Candle[]): number {
  const gaps: number[] = [];
  for (let k = 1; k < candles.length; k++) {
    const g = candles[k].time - candles[k - 1].time;
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return 3600;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

export function volumeProfile(candles: Candle[], currentPrice: number, binCount = 36, intervalSeconds?: number): VolumeProfile | null {
  const usable = candles.filter((c) => c.volume > 0 && c.high > 0 && c.low > 0).sort((x, y) => x.time - y.time);
  if (usable.length < 6 || !(currentPrice > 0)) return null;

  const lo = Math.min(...usable.map((c) => c.low), currentPrice);
  const hi = Math.max(...usable.map((c) => c.high), currentPrice);
  if (!(hi > lo)) return null;

  // Log-spaced bins: memecoin ranges often span 10x or more.
  const lLo = Math.log(lo);
  const lHi = Math.log(hi);
  const step = (lHi - lLo) / binCount;
  const bins: ProfileBin[] = Array.from({ length: binCount }, (_, i) => {
    const a = Math.exp(lLo + i * step);
    const b = Math.exp(lLo + (i + 1) * step);
    return { lo: a, hi: b, mid: Math.sqrt(a * b), volume: 0, share: 0 };
  });

  let total = 0;
  let pv = 0;
  for (const c of usable) {
    // Spread each candle's volume across its range, weighted toward the close
    // (a triangular kernel peaking at the typical price).
    const typical = (c.high + c.low + c.close) / 3;
    // Clamp both ends: a candle sitting exactly at the window high computes to
    // index binCount, and its volume must still land in the top bin.
    const a = Math.min(binCount - 1, Math.max(0, Math.floor((Math.log(c.low) - lLo) / step)));
    const b = Math.max(a, Math.min(binCount - 1, Math.floor((Math.log(c.high) - lLo) / step)));
    const span = Math.max(1e-9, Math.log(c.high) - Math.log(c.low));
    let wsum = 0;
    const weights: number[] = [];
    for (let i = a; i <= b; i++) {
      const d = Math.abs(Math.log(bins[i].mid) - Math.log(typical)) / span;
      const w = Math.max(0.15, 1 - d);
      weights.push(w);
      wsum += w;
    }
    for (let i = a; i <= b; i++) {
      bins[i].volume += (c.volume * weights[i - a]) / wsum;
    }
    total += c.volume;
    pv += c.volume * typical;
  }
  for (const bin of bins) bin.share = bin.volume / total;

  // Median price by cumulative volume
  let cum = 0;
  let medianPrice = bins[0].mid;
  for (const bin of bins) {
    cum += bin.volume;
    if (cum >= total / 2) {
      medianPrice = bin.mid;
      break;
    }
  }

  const poc = bins.reduce((m, b) => (b.volume > m.volume ? b : m), bins[0]);

  // Value area: expand from POC until 70% of volume is covered
  const pocIdx = bins.indexOf(poc);
  let l = pocIdx;
  let r = pocIdx;
  let covered = poc.volume;
  while (covered < total * 0.7 && (l > 0 || r < binCount - 1)) {
    const left = l > 0 ? bins[l - 1].volume : -1;
    const right = r < binCount - 1 ? bins[r + 1].volume : -1;
    if (right >= left) covered += bins[++r].volume;
    else covered += bins[--l].volume;
  }

  const above = bins.filter((b) => b.mid > currentPrice);
  const below = bins.filter((b) => b.mid <= currentPrice);
  const shareAbove = above.reduce((s, b) => s + b.volume, 0) / total;
  const shelf = (list: ProfileBin[]) =>
    list.length ? list.reduce((m, b) => (b.volume > m.volume ? b : m), list[0]) : null;

  return {
    bins,
    totalVolume: total,
    vwap: pv / total,
    medianPrice,
    poc,
    shareAbove,
    valueArea: { lo: bins[l].lo, hi: bins[r].hi },
    supportBelow: shelf(below),
    resistanceAbove: shelf(above),
    windowStart: usable[0].time,
    windowEnd: usable[usable.length - 1].time,
    intervalSeconds: intervalSeconds ?? inferInterval(usable),
  };
}

/** How long the profile's window really is, e.g. "30 days" or "7 days" or "40 hours". */
export function profileSpan(p: Pick<VolumeProfile, "windowStart" | "windowEnd" | "intervalSeconds">): string {
  return duration((p.windowEnd + p.intervalSeconds - p.windowStart) * 1000);
}

/** Candle size in words, e.g. "4-hour candles", "hourly candles", "daily candles". */
export function profileCandles(p: Pick<VolumeProfile, "intervalSeconds">): string {
  const h = p.intervalSeconds / 3600;
  if (h === 1) return "hourly candles";
  if (h === 24) return "daily candles";
  if (h >= 1 && Number.isInteger(h)) return `${h}-hour candles`;
  return `${Math.round(p.intervalSeconds / 60)}-minute candles`;
}
