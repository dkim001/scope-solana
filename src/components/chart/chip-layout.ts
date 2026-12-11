import type { Catalyst } from "@/lib/types";

/**
 * Pure placement for the catalyst lane under the chart (docs/design-v4.md 7.1),
 * kept apart so it can be tested without a canvas.
 */

export type Snapped = Catalyst & { bar: number };

/**
 * Put each catalyst on the candle whose bucket holds it. Pool OHLCV skips
 * buckets with no trades, so an event can fall in a gap with no candle:
 *  - it goes on the first candle after it when that opens within one interval,
 *    so a marker in a gap never sits on a bar (or a crosshair time) from before
 *    the event;
 *  - otherwise it stays off the chart and is returned in `hidden`, for a note.
 * The one exception is the right edge: an event up to one interval past the
 * last bucket goes on the last candle, because the newest bucket may not be in
 * the series yet. Events outside the series' span are neither placed nor
 * hidden; they belong to another range.
 */
export function placeOnCandles(catalysts: Catalyst[], times: number[], interval: number): { placed: Snapped[]; hidden: Catalyst[] } {
  const placed: Snapped[] = [];
  const hidden: Catalyst[] = [];
  for (const c of catalysts) {
    const bar = snapTime(c.time, times, interval);
    if (bar === undefined) continue;
    if (bar === null) hidden.push(c);
    else placed.push({ ...c, bar });
  }
  return { placed, hidden };
}

/** The catalysts that get a bar on the chart (see placeOnCandles). */
export function snapToCandles(catalysts: Catalyst[], times: number[], interval: number): Snapped[] {
  return placeOnCandles(catalysts, times, interval).placed;
}

/**
 * The open time of the candle an instant belongs on (same rules as
 * placeOnCandles): a bar time, `null` when it falls in a gap with no candle,
 * or `undefined` when it is outside the series' span. `times` ascend.
 */
export function snapTime(t: number, times: number[], interval: number): number | null | undefined {
  if (!times.length) return undefined;
  const lastIdx = times.length - 1;
  if (t < times[0] || t >= times[lastIdx] + 2 * interval) return undefined;
  // Latest candle that opened at or before the instant.
  let lo = 0;
  let hi = lastIdx;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  if (t < times[lo] + interval || lo === lastIdx) return times[lo];
  if (times[lo + 1] - t <= interval) return times[lo + 1];
  return null;
}

/* ------------------------------------------------------------------ lane */

/** Marker slot, px: a bare marker's hit box (its 4px stem is centred in it), and the lane's spacing unit. */
export const LANE_SQ = 26;
/** Closest two marker centres may sit: a slot plus a 4px gap. */
export const LANE_PITCH = 30;
/** Widest a chip label may run before it ellipsizes (spec 6.19). */
export const LANE_LABEL_MAX = 160;
/**
 * A word chip starts on its bar, not centred on it: its 2px family keyline
 * sits at the bar's x (the far edge for a chip that grows left). The layout
 * still reserves from the slot's edge, so a chip's reserved width is this
 * much wider than the chip drawn.
 */
export const CHIP_LEAD = LANE_SQ / 2 - 1;
/** Free space kept between a word chip and the next marker in its row. */
const CHIP_CLEAR = 6;
/** Narrowest useful word chip when the label must be cut (a few words); below this the marker stays a bare stem. */
const CHIP_MIN = 92;
/** Lane geometry, px: a 44px lane holds one row of 26px markers; a second row adds 30px (26 plus a 4px gap). */
export const LANE_ROW_H = 44;
export const LANE_ROW2_H = 74;
export const LANE_PAD = 9;
export const LANE_ROW_STEP = 30;

export type LaneItem = { id: string; x: number; label: string };
export type LaneSlot = {
  id: string;
  /** The bar's own x (the guide line goes here) */
  x: number;
  /** Where the marker is drawn: x, nudged sideways when markers would overlap */
  at: number;
  /** Word chip ("12 volume spikes") instead of a bare stem */
  chip: boolean;
  /** The chip grows to the left of the marker (near the right edge or a neighbour) */
  flip: boolean;
  /** Width reserved for the chip (CHIP_LEAD plus the chip drawn); the label ellipsizes past it */
  maxW: number;
  /** 0 for the lane's first row, 1 when the chip was stacked onto the second row */
  row: 0 | 1;
};

/**
 * Marker geometry: the slot (a bare marker's hit box) and the closest two marker centres may sit. The desk
 * uses 26 and 30; touch screens use TOUCH_LANE, a 44px hit box with 8px between neighbours, whenever the
 * visible markers fit the plot at that pitch.
 */
export type LaneGeometry = { sq: number; pitch: number };
export const DESK_LANE: LaneGeometry = { sq: LANE_SQ, pitch: LANE_PITCH };
export const TOUCH_LANE: LaneGeometry = { sq: 44, pitch: 52 };
/** A word chip's lead for a slot size (see CHIP_LEAD). */
export const chipLead = (sq: number) => sq / 2 - 1;

/** Reserved width of a word chip: the lead, 16px of padding (the keyline inside it) and a 13px label capped at 160px. */
export function chipWidth(label: string, sq: number = LANE_SQ): number {
  return chipLead(sq) + 16 + Math.min(LANE_LABEL_MAX, Math.ceil(label.length * 7.1));
}

/**
 * Spread markers so none overlap: neighbours closer than `pitch` form a group
 * centred on the mean of their true positions, and groups merge until every
 * pair is at least `pitch` apart. Then each group is kept inside [lo, hi].
 */
export function spreadMarkers(xs: number[], pitch: number, lo: number, hi: number): number[] {
  type G = { a: number; b: number; c: number };
  const groups: G[] = [];
  const half = (g: G) => ((g.b - g.a) * pitch) / 2;
  for (let i = 0; i < xs.length; i++) {
    groups.push({ a: i, b: i, c: xs[i] });
    while (groups.length > 1) {
      const g = groups[groups.length - 1];
      const p = groups[groups.length - 2];
      if (g.c - half(g) - (p.c + half(p)) >= pitch) break;
      let s = 0;
      for (let k = p.a; k <= g.b; k++) s += xs[k];
      groups.splice(-2, 2, { a: p.a, b: g.b, c: s / (g.b - p.a + 1) });
    }
  }
  const out = new Array<number>(xs.length);
  for (const g of groups) {
    const h = half(g);
    const c = hi - lo >= 2 * h ? Math.min(hi - h, Math.max(lo + h, g.c)) : (lo + hi) / 2;
    for (let k = g.a; k <= g.b; k++) out[k] = c - h + (k - g.a) * pitch;
  }
  // Clamping can push two groups together at an edge; keep the pitch.
  for (let k = 1; k < out.length; k++) if (out[k] - out[k - 1] < pitch) out[k] = out[k - 1] + pitch;
  return out;
}

/**
 * Lane layout (spec 6.19). Items are markers at their bar's x inside a lane
 * `w` wide. Overlapping markers are nudged apart so markers never touch. Then,
 * left to right, each marker takes the first of:
 *  1. a word chip with its full label, in the first row, else stacked onto
 *     the second row (growing right, or left near the right edge or a
 *     neighbour);
 *  2. a chip whose label ellipsizes, when no row has room for all of it;
 *  3. its bare stem, in whichever row is free (the full title stays in its
 *     aria-label and tooltip).
 * A chip is only allowed when the next marker still has a free row for its
 * stem, so no marker is ever dropped or covered. Only the label ellipsizes,
 * past 160px.
 */
export function layoutLane(items: LaneItem[], w: number, geo: LaneGeometry = DESK_LANE): LaneSlot[] {
  const inView = items.filter((i) => i.x >= 0 && i.x <= w).sort((a, b) => a.x - b.x);
  const { sq, pitch } = geo;
  const half = sq / 2;
  const at = spreadMarkers(
    inView.map((i) => i.x),
    pitch,
    half,
    Math.max(half, w - half),
  );
  /** Next free x in each row: the right edge of its last item plus the gap that item needs. */
  const free: [number, number] = [-Infinity, -Infinity];
  const out: LaneSlot[] = [];
  for (let i = 0; i < inView.length; i++) {
    const it = inView[i];
    const left = at[i] - half;
    const right = at[i] + half;
    const nextLeft = i < inView.length - 1 ? at[i + 1] - half : Infinity;
    const want = chipWidth(it.label, sq);
    const base: LaneSlot = { id: it.id, x: it.x, at: at[i], chip: false, flip: false, maxW: sq, row: 0 };
    /** The chip this row can hold: the full label first, else a cut label of at least CHIP_MIN. */
    const fit = (row: 0 | 1, cut: boolean): LaneSlot | null => {
      if (free[row] > left + 0.5) return null; // not even the bare stem fits in this row
      const other = free[row === 0 ? 1 : 0];
      // Growing right: up to the next marker's slot, or past it when that marker can drop into the other row.
      const clearR = Math.min(w, nextLeft - CHIP_CLEAR) - left;
      const reachR = (other <= nextLeft + 0.5 ? w : Math.min(w, nextLeft - CHIP_CLEAR)) - left;
      // Growing left: back to the row's last item (or the lane's left edge).
      const reachL = right - Math.max(0, free[row]);
      if (!cut) {
        if (clearR >= want) return { ...base, row, chip: true, maxW: want };
        if (reachL >= want) return { ...base, row, chip: true, flip: true, maxW: want };
        if (reachR >= want) return { ...base, row, chip: true, maxW: want };
        return null;
      }
      if (Math.max(reachL, reachR) < CHIP_MIN) return null;
      return reachR >= reachL ? { ...base, row, chip: true, maxW: reachR } : { ...base, row, chip: true, flip: true, maxW: reachL };
    };
    const slot = fit(0, false) ?? fit(1, false) ?? fit(0, true) ?? fit(1, true) ?? { ...base, row: free[0] <= left + 0.5 ? (0 as const) : (1 as const) };

    // A chip growing right needs clear space after it; a bare stem (or a chip that grew left, ending at its slot) keeps the pitch gap.
    const grewRight = slot.chip && !slot.flip;
    free[slot.row] = (grewRight ? left + slot.maxW : right) + (grewRight ? CHIP_CLEAR : pitch - sq);
    out.push(slot);
  }
  return out;
}

/** 1 or 2: how many lane rows the layout uses (the lane is 44px, or 74px with a stacked row). */
export function laneRows(slots: LaneSlot[]): 1 | 2 {
  return slots.some((s) => s.row === 1) ? 2 : 1;
}
