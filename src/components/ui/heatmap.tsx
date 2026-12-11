import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import {
  HEAT_SCALES,
  HEAT_WINDOW_ORDER,
  fmtHeatPct,
  heatColor,
  heatValueAt,
  resolveScale,
  squarify,
  type HeatScale,
  type HeatScaleName,
  type HeatWindow,
  type Rect,
} from "@/lib/treemap";
import { HeatmapReadout } from "./heatmap-readout";
import "./heatmap.css";

/**
 * Heatmap (v5 viz). A squarified treemap computed on the server and drawn as
 * percent-positioned tiles with 2px seams, small radii and a muted,
 * lightness-matched heat ramp with a neutral band near zero (lib/treemap.ts
 * HEAT_SCALES). Labels are tiered by container queries on each tile (heatmap.css):
 * logo, symbol and change on big tiles, symbol and change on medium, symbol on
 * small, a symbol reading upward on tall narrow tiles, nothing on tiny; never
 * under 13px and never an ellipsized symbol. A tile too small for its symbol
 * shows its mark instead (T0: the logo centred and sized to the tile, or the
 * symbol's first two letters). Items whose tile would come out too small for
 * even that at the narrowest width the layout is drawn at are merged, smallest
 * first, into one "+N" tile per group that names them in the readout, so no
 * tile is ever blank. Each tile carries width classes
 * (hm-wN for the symbol, hm-xN for symbol and change) from the label's measured
 * width in Switzer, so a label shows exactly when it fits.
 *
 * Grouped mode squarifies the groups first (thicker 6px gutters, a 24px header
 * with the group's change and count), then the items inside. The header figure
 * is the median tile change on log (trench) scales, where one outlier would set
 * a mean, and the weighted mean on market scales (`groupStat`); its tooltip and
 * the legend's tooltip name the statistic.
 * Under 640px of width the map switches to a flat layout of the largest items, where every tile is a 44px tap
 * target that carries its symbol (smaller ones join the "+N" tile); `phoneOnly` draws that layout alone.
 *
 * Under the map sits a docked bar: the readout (one small client island,
 * heatmap-readout.tsx, filled from each tile's data-* attributes on hover or
 * focus, with arrow-key navigation) on the left, the stop legend on the right.
 * Passing `windows` lets the map switch 5m / 1h / 6h / 24h / 7d / 30d / 1y by
 * CSS alone (each tile carries one fill per window); give each item `changes`
 * for those windows. Passing `sizes` (and each item's `sizeValues`) adds one
 * pre-computed layout per size measure, switched by CSS too (HeatSizeTabs);
 * `persist` remembers the viewer's window and size in a first-party cookie
 * (localStorage as a fallback); the server reads that cookie (heatPrefCookie,
 * parseHeatPref in lib/treemap.ts) and passes `initialWindow` / `initialSize`,
 * so a remembered view is the first paint, not a relayout after hydration.
 *
 * Size is the caller's `value` (compress it with compressSize and say so in the
 * caption); colour is the change on the chosen scale. Flagged tiles are drawn
 * hollow and say "Flagged" where they have room; the caller states how many it
 * hid. A missing change is drawn as a dark "no data" tile, never a neutral one.
 */
export type HeatItem = {
  id: string;
  /** Symbol drawn on the tile (up to 9 characters; longer symbols show their first 8) */
  label: string;
  name: string;
  /** Area (already compressed if wanted) */
  value: number;
  /** Change in percent for the map's `window` */
  change: number | null;
  /** Changes for other windows, used when the map has `windows` */
  changes?: Partial<Record<HeatWindow, number | null>>;
  /** Areas for the map's other size measures, by size key (already compressed); a missing or zero value leaves the tile off that layer */
  sizeValues?: Record<string, number>;
  /** Weight for the group's change (for example raw market cap); defaults to value */
  weight?: number;
  group?: string;
  href: string;
  /** Open this tile's link in a new tab; defaults to the map's `external`, or true for an absolute http(s) href */
  external?: boolean;
  image?: string | null;
  /** One short line for big tiles and the readout, e.g. "$1.07T cap" */
  sub?: string;
  /** The sub-line per size measure, by size key, so a tile names the figure that sizes it ("$12.4B 24h vol" on the volume layer) */
  subs?: Record<string, string>;
  /** Hollow tile: a strong screening signal (the caller decides and states the hidden count) */
  flagged?: boolean;
  /** Warn edge along the top: a weaker signal */
  caution?: boolean;
  /** Signal labels for flagged or caution tiles, strongest first, worded as signals */
  signals?: string[];
  /** Label and value pairs for the readout, e.g. [["Price", "$1.23"], ["Market cap", "$2.1B"]] */
  facts?: [string, string][];
  /** One catalyst line for the readout, with its source ("CoinGecko insight, 2h ago") */
  why?: string;
  whySource?: string;
  /** Accessible name override */
  aria?: string;
  /** Extra data-* attributes for callers' own islands */
  data?: Record<string, string>;
};

export type HeatmapProps = {
  items: HeatItem[];
  window?: HeatWindow;
  aspect?: number;
  grouped?: boolean;
  className?: string;
  /** Open tile links in a new tab (off-site coin pages) */
  external?: boolean;
  ariaLabel?: string;
  /** Colour scale; defaults to the market scale for `window`. "trench-24h" etc. use log return. */
  scale?: HeatScale | HeatScaleName;
  /** Windows the map can switch between (each item needs `changes` for them). Shows a switch in the bar. */
  windows?: HeatWindow[];
  /** Where the window switch goes: in the bar (default) or nowhere (place <HeatWindowTabs target={id}> yourself) */
  windowControl?: "bar" | "none";
  /** Stable id for the root (needed to place HeatWindowTabs elsewhere) */
  id?: string;
  /** Docked readout bar under the map (default true) */
  readout?: boolean;
  /** Readout content while nothing is hovered; defaults to an up/down count, the median and the extremes */
  idle?: ReactNode;
  /** Legend in the bar (default true) */
  legend?: boolean;
  /** Narrow-width layout (under 640px of map width); false keeps one layout */
  mobile?: { aspect?: number; limit?: number } | false;
  /**
   * Draw only the narrow layout, at every width (capped at 560px wide from 640px of map width up). For a server
   * caller that knows the reader is on a phone (its user agent), so the page doesn't carry every desktop tile hidden.
   */
  phoneOnly?: boolean;
  /** Groups whose header is hidden (a lone item like Bitcoin speaks for itself; single-item groups hide by default) */
  hideHeaders?: string[];
  /** Plural noun after a group's count in wide headers, e.g. "coins" or "pools" (default "items") */
  groupNoun?: string;
  /**
   * The group header's figure: "median" of the tiles' changes (default on log scales such as trench-24h, where
   * a single +1,000% copycat would set a mean) or "weighted" mean by each item's `weight` (default on market scales).
   * Flagged tiles and items with `weight: 0` are left out of both.
   */
  groupStat?: "weighted" | "median";
  /** What `weight` is, for the weighted header's tooltip (default "market cap" when items carry `weight`, else "tile area") */
  groupWeightLabel?: string;
  /**
   * Size measures, each laid out ahead of time and switched by CSS (place <HeatSizeTabs target={id}> beside the map).
   * The first measure is each item's `value`, unless its `sizeValues` names the key; the others read `sizeValues[key]`.
   */
  sizes?: { key: string; label: string }[];
  /** Remember the viewer's window and size under this key (a first-party cookie, localStorage as fallback; per viewer) */
  persist?: string;
  /** The window shown on first paint (a remembered view read from the cookie on the server); `window` stays the items' primary window */
  initialWindow?: HeatWindow;
  /** The size layer shown on first paint (index into `sizes`) */
  initialSize?: number;
};

const DESK_W = 1280; // design width of the desktop layout in CSS px (tiers are by container query, this sets radii and gutters)
const MOB_W = 343;
const SEAM = 1; // px each side, so 2px between tiles
const GUTTER = 3; // px each side, so 6px between groups
const HEADER = 24;

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(4)}%`;

function symText(label: string): string {
  const s = (label || "?").trim();
  return s.length > 9 ? s.slice(0, 8) : s;
}

/*
 * Advance widths in CSS px of printable ASCII (32..126) in Switzer Semibold 13px, measured in the browser, and of the
 * numeral face at 13px with tabular figures. The tile's label classes come from these, so the label shows exactly when
 * it fits. Unknown glyphs count wide (CJK is about 13.3px), so an estimate errs toward hiding, never toward clipping.
 */
const SYM_W = [
  2.5, 4.29, 5.59, 9.64, 7.49, 10.56, 9.84, 3.11, 4.52, 4.52, 4.99, 7.49, 3.19, 5.05, 3.19, 4.21, 7.49, 7.49, 7.49, 7.49, 7.49, 7.49, 7.49, 7.49,
  7.49, 7.49, 3.19, 3.19, 7.49, 7.49, 7.49, 6.95, 12.82, 9.04, 8.36, 8.98, 9.17, 7.61, 7.52, 9.24, 9.16, 3.5, 6.94, 8.54, 7.08, 11.46, 9.16, 9.81,
  8.04, 9.81, 8.3, 8.05, 8.15, 8.94, 9.04, 13.7, 8.65, 8.17, 8.07, 4.75, 4.74, 4.75, 7.49, 5.71, 7.55, 7.55, 7.64, 7.25, 7.64, 7.55, 3.92, 7.64, 7.6,
  3.19, 3.19, 7.22, 3.19, 11.41, 7.6, 7.55, 7.64, 7.64, 5.13, 6.92, 4.33, 7.53, 7.16, 11.09, 7.11, 7.21, 6.76, 4.96, 3.43, 4.96, 7.49,
];
const NUM_W: Record<string, number> = { "%": 10.03, ",": 2.83, ".": 2.83 };
function symWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    w += c >= 32 && c < 127 ? SYM_W[c - 32] : c > 0x2e80 ? 13.4 : 10;
  }
  return w;
}
const numWidth = (s: string) => [...s].reduce((w, ch) => w + (NUM_W[ch] ?? 7.35), 0);
const LAB_PAD_X = 3; // small-tile label padding each side (heatmap.css .hm-lab)
/** Tile width a label needs, in 2px buckets from 16 to 100 (101 = never on a small tile) */
const fitClass = (w: number) => {
  const need = Math.ceil((w + LAB_PAD_X * 2) / 2) * 2;
  return need > 100 ? 101 : Math.max(16, need);
};

/** Unsigned magnitude for spoken labels: "3.7%", never "+3.7%" after "down". */
const fmtMag = (c: number) => fmtHeatPct(Math.abs(c)).replace(/^[+\u2212]/, "");

function scaleFor(w: HeatWindow, base: HeatScale | HeatScaleName | undefined, fallbackW: HeatWindow): HeatScale {
  if (base && typeof base === "object") return base;
  if (typeof base === "string") {
    const family = base.split("-")[0];
    const name = `${family}-${w}` as HeatScaleName;
    if (name in HEAT_SCALES) return HEAT_SCALES[name];
    return resolveScale(base, fallbackW);
  }
  return resolveScale(undefined, w);
}

function changeOf(item: HeatItem, w: HeatWindow, primary: HeatWindow): number | null {
  if (w === primary) return item.change ?? item.changes?.[w] ?? null;
  return item.changes?.[w] ?? null;
}

/** The spoken move for one window: "up 3.7% in 24h", "flat in 1h", "no 7d change". */
function moveOf(item: HeatItem, w: HeatWindow, primary: HeatWindow): string {
  const c = changeOf(item, w, primary);
  if (c == null || !Number.isFinite(c)) return `no ${w} change`;
  const mag = fmtMag(c);
  if (c === 0 || mag === "0.00%") return `flat in ${w}`;
  return `${c > 0 ? "up" : "down"} ${mag} in ${w}`;
}

function ariaOf(item: HeatItem, w: HeatWindow, primary: HeatWindow): string {
  if (item.aria) return item.aria;
  const parts = [item.name !== item.label ? `${item.name}, ${item.label}` : item.name, moveOf(item, w, primary)];
  if (item.sub) parts.push(item.sub);
  if (item.group) parts.push(item.group);
  if (item.flagged) parts.push(`flagged${item.signals?.length ? `: ${item.signals.join(", ")}` : ""}`);
  else if (item.caution && item.signals?.length) parts.push(`caution: ${item.signals.join(", ")}`);
  return parts.join(", ");
}

function hashId(items: HeatItem[]): string {
  let h = 2166136261;
  for (const it of items.slice(0, 40)) for (let i = 0; i < it.id.length; i++) h = Math.imul(h ^ it.id.charCodeAt(i), 16777619);
  return `hm-${(h >>> 0).toString(36)}`;
}

type Placed = { item: HeatItem; rect: Rect; i: number; side: number };
type Group = {
  name: string;
  rect: Rect;
  items: Placed[];
  count: number;
  change: Partial<Record<HeatWindow, number | null>>;
  /** Items behind the figure, per window */
  basis: Partial<Record<HeatWindow, number>>;
  header: boolean;
};
type GroupStat = "weighted" | "median";

/** A group's figure for one window: the median change or the weighted mean, over unflagged items with a change and a non-zero weight. */
function groupChange(arr: HeatItem[], w: HeatWindow, primary: HeatWindow, stat: GroupStat): { c: number | null; n: number } {
  const rows: { c: number; k: number }[] = [];
  for (const it of arr) {
    if (it.flagged) continue;
    const c = changeOf(it, w, primary);
    const k = it.weight ?? it.value;
    if (c != null && Number.isFinite(c) && k > 0) rows.push({ c, k });
  }
  if (!rows.length) return { c: null, n: 0 };
  if (stat === "median") return { c: median(rows.map((r) => r.c)), n: rows.length };
  const wt = rows.reduce((a, r) => a + r.k, 0);
  return { c: wt > 0 ? rows.reduce((a, r) => a + r.c * r.k, 0) / wt : null, n: rows.length };
}

/*
 * Smallest tile each layout may draw, in its design px. The desktop layout (1280 wide) is drawn from 640px of map
 * width, so at worst at about half size: 16 keeps a logo tile at 8px or more, where its mark still shows (heatmap.css
 * T0). A tile without a logo needs room for two letters at 13px, and the "+N" tile for its count. The phone layout
 * (343 wide) is drawn at 0.84x or more.
 */
type MinTile = {
  side: number;
  bare: { w: number; h: number };
  more: { w: number; h: number };
  /**
   * Touch layouts: every tile, drawn at `scale` of its design size or larger, must be a `px` x `px` tap target and
   * wide enough for its symbol (so no phone tile is a bare logo). `scale` is the narrowest phone the layout should
   * hold for: 0.92 of 343 is a 316px map, a 360px phone with 16px gutters and a 6px frame.
   */
  touch?: { scale: number; px: number };
};
const MIN_DESK: MinTile = { side: 16, bare: { w: 32, h: 26 }, more: { w: 36, h: 26 } };
const MIN_MOB: MinTile = { side: 10, bare: { w: 24, h: 18 }, more: { w: 24, h: 18 }, touch: { scale: 0.92, px: 44 } };

/** The "+N" tile: the items too small to draw at this size, named in its readout and its accessible name. */
type More = { key: string; items: HeatItem[]; rect: Rect; i: number; group: string | null };

function tooSmall(r: Rect, it: HeatItem | null, min: MinTile): boolean {
  if (min.touch) {
    const { scale, px } = min.touch;
    const w = r.w * scale - SEAM * 2;
    const h = r.h * scale - SEAM * 2;
    if (w < px || h < px) return true;
    if (!it) return false;
    // The symbol must fit beside the tap size: hm-wN on a short tile, or the T3 tier (96 x 72) for a symbol too wide for any small tile.
    const fit = fitClass(symWidth(symText(it.label)));
    return fit > 100 ? w < 96 || h < 72 : w < fit;
  }
  if (!it) return r.w < min.more.w || r.h < min.more.h;
  if (it.image) return Math.min(r.w, r.h) < min.side;
  return r.w < min.bare.w || r.h < min.bare.h;
}

/**
 * Squarifies `arr` (largest first) in bw x bh so that every tile can show a mark. While an item's tile comes out too
 * small, the smallest item moves into a "+N" tile sized by their combined value (at least two items; at least one
 * item stays its own tile). When only the "+N" tile is too small for its count, it is drawn larger first (up to
 * MORE_CAP of the group's total, before any more items are merged), so fewer coins are hidden; the readout says it
 * isn't to scale. On touch layouts it starts at the size of the smallest tile still drawn instead of their sum. Returns the items still drawn with their rects, and the merged items with theirs.
 */
const MORE_CAP = 0.35;
type Packed = { kept: HeatItem[]; rects: Rect[]; more: HeatItem[]; moreRect: Rect | null };
/** Squarify target ratios tried on touch layouts, where the tile floor is large and the best ratio keeps the most coins drawn. */
const TOUCH_RATIOS = [1, 1.1, 1.2, 1.5];
function pack(arr: HeatItem[], bw: number, bh: number, min: MinTile): Packed {
  if (!min.touch) return packAt(arr, bw, bh, min, 1.2);
  let best: Packed | null = null;
  for (const r of TOUCH_RATIOS) {
    const p = packAt(arr, bw, bh, min, r);
    if (!best || p.kept.length > best.kept.length) best = p;
  }
  return best as Packed;
}
function packAt(arr: HeatItem[], bw: number, bh: number, min: MinTile, ratio: number): Packed {
  const kept = [...arr];
  const more: HeatItem[] = [];
  const total = arr.reduce((a, x) => a + x.value, 0);
  let boost = 1;
  for (;;) {
    const sumMore = more.reduce((a, x) => a + x.value, 0);
    // Touch layouts start the "+N" tile at the size of the smallest coin still drawn (grown below only if it can't hold
    // a tap target), so the merged tail doesn't take a quarter of a phone map from the coins that are drawn.
    const base = min.touch && more.length && kept.length ? Math.min(sumMore, kept[kept.length - 1].value) : sumMore;
    const moreVal = base * boost;
    const entries: { v: number; it: HeatItem | null }[] = kept.map((it) => ({ v: it.value, it }));
    if (more.length) entries.push({ v: moreVal, it: null });
    entries.sort((a, b) => b.v - a.v);
    const rects = squarify(
      entries.map((e) => e.v),
      bw,
      bh,
      ratio,
    );
    const badKept = entries.some((e, k) => e.it && tooSmall(rects[k], e.it, min));
    const badMore = entries.some((e, k) => !e.it && tooSmall(rects[k], null, min));
    const canMerge = more.length ? kept.length >= 2 : kept.length >= 3;
    const canGrow = more.length > 0 && moreVal * 1.5 <= MORE_CAP * (total - sumMore + moreVal);
    if (!badKept && badMore && canGrow) {
      boost *= 1.5;
      continue;
    }
    if ((badKept || badMore) && canMerge) {
      more.push(kept.pop() as HeatItem);
      if (more.length === 1) more.push(kept.pop() as HeatItem);
      boost = 1;
      continue;
    }
    if (badMore && canGrow) {
      boost *= 1.5;
      continue;
    }
    const outKept: HeatItem[] = [];
    const outRects: Rect[] = [];
    let moreRect: Rect | null = null;
    for (let k = 0; k < entries.length; k++) {
      const it = entries[k].it;
      if (it) {
        outKept.push(it);
        outRects.push(rects[k]);
      } else moreRect = rects[k];
    }
    return { kept: outKept, rects: outRects, more, moreRect };
  }
}

/** Lay out items flat or by group in a W x H design space. Tile rects are relative to their group body (or the map). */
function layout(
  items: HeatItem[],
  W: number,
  H: number,
  grouped: boolean,
  wins: HeatWindow[],
  primary: HeatWindow,
  hide: string[],
  stat: GroupStat,
  min: MinTile,
) {
  const flat: Placed[] = [];
  const groups: Group[] = [];
  const mores: More[] = [];
  if (grouped && items.some((i) => i.group)) {
    const by = new Map<string, HeatItem[]>();
    for (const it of items) {
      const g = it.group ?? "Other";
      const arr = by.get(g) ?? [];
      arr.push(it);
      by.set(g, arr);
    }
    const list = [...by.entries()]
      .map(([name, arr]) => ({ name, arr, total: arr.reduce((s, x) => s + x.value, 0) }))
      .sort((a, b) => b.total - a.total);
    const outer = squarify(
      list.map((g) => g.total),
      W,
      H,
    );
    let n = 0;
    list.forEach((g, gi) => {
      const r = outer[gi];
      const header = g.arr.length > 1 && !hide.includes(g.name) && r.w >= 40 && r.h >= HEADER + 24;
      const bw = Math.max(1, r.w - GUTTER * 2);
      const bh = Math.max(1, r.h - GUTTER * 2 - (header ? HEADER : 0));
      const packed = pack(g.arr, bw, bh, min);
      const rects = packed.rects;
      const change: Partial<Record<HeatWindow, number | null>> = {};
      const basis: Partial<Record<HeatWindow, number>> = {};
      for (const w of wins) {
        const { c, n } = groupChange(g.arr, w, primary, stat);
        change[w] = c;
        basis[w] = n;
      }
      groups.push({
        name: g.name,
        rect: r,
        header,
        count: g.arr.length,
        change,
        basis,
        items: packed.kept.map((item, i) => ({
          item,
          rect: { x: rects[i].x / bw, y: rects[i].y / bh, w: rects[i].w / bw, h: rects[i].h / bh },
          i: n++,
          side: Math.min(rects[i].w, rects[i].h),
        })),
      });
      const mr = packed.moreRect;
      if (mr && packed.more.length) {
        mores.push({
          key: `more:${g.name}`,
          items: packed.more,
          rect: { x: mr.x / bw, y: mr.y / bh, w: mr.w / bw, h: mr.h / bh },
          i: n++,
          group: g.name,
        });
      }
    });
  } else {
    const packed = pack(items, W, H, min);
    const rects = packed.rects;
    packed.kept.forEach((item, i) =>
      flat.push({
        item,
        rect: { x: rects[i].x / W, y: rects[i].y / H, w: rects[i].w / W, h: rects[i].h / H },
        i,
        side: Math.min(rects[i].w, rects[i].h),
      }),
    );
    const mr = packed.moreRect;
    if (mr && packed.more.length)
      mores.push({
        key: "more",
        items: packed.more,
        rect: { x: mr.x / W, y: mr.y / H, w: mr.w / W, h: mr.h / H },
        i: packed.kept.length,
        group: null,
      });
  }
  return { flat, groups, mores };
}

/**
 * The "+N" tile: the items too small to draw at this size, merged. A neutral face (their changes differ, so it
 * carries no colour), the count as its mark, and the names in its readout and accessible name. Not a link; arrow
 * keys still reach it, so the names are never mouse-only.
 */
function MoreTile({ m, wins, noun }: { m: More; wins: HeatWindow[]; noun: string }) {
  const n = m.items.length;
  const syms = m.items.map((x) => x.label || x.name);
  const style: Record<string, string | number> = {
    left: `calc(${pct(m.rect.x, 1)} + ${SEAM}px)`,
    top: `calc(${pct(m.rect.y, 1)} + ${SEAM}px)`,
    width: `calc(${pct(m.rect.w, 1)} - ${SEAM * 2}px)`,
    height: `calc(${pct(m.rect.h, 1)} - ${SEAM * 2}px)`,
    "--r": "3px",
    "--i": m.i,
  };
  for (const w of wins) style[`--f-${w}`] = "var(--heat-0)";
  const mark = `+${n}`;
  const fit = fitClass(symWidth(mark));
  const what = `${n} more ${noun}`;
  const flagged = m.items.filter((x) => x.flagged).length;
  const names = `${syms.join(", ")}${flagged ? ` (${flagged} flagged)` : ""}`;
  return (
    <div
      className={`hm-t hm-more hm-m${Math.min(40, fit)}`}
      style={style as CSSProperties}
      tabIndex={-1}
      role="img"
      aria-label={`${what}${m.group ? ` in ${m.group}` : ""}, too small to draw at this size: ${names}`}
      data-hm=""
      data-key={m.key}
      data-name={what}
      data-sym={mark}
      data-more={names}
      {...(m.group ? { "data-group": m.group } : {})}
    >
      <span className="hm-ic" aria-hidden>
        <b className="hm-ab">{mark}</b>
      </span>
    </div>
  );
}

function Tile({
  p,
  wins,
  primary,
  scales,
  external,
}: {
  p: Placed;
  wins: HeatWindow[];
  primary: HeatWindow;
  scales: Record<HeatWindow, HeatScale>;
  external: boolean;
}) {
  const { item, rect } = p;
  const sym = symText(item.label);
  const ext = item.external ?? (external || /^https?:\/\//i.test(item.href));
  const chg: Partial<Record<HeatWindow, string>> = {};
  const style: Record<string, string | number> = {
    left: `calc(${pct(rect.x, 1)} + ${SEAM}px)`,
    top: `calc(${pct(rect.y, 1)} + ${SEAM}px)`,
    width: `calc(${pct(rect.w, 1)} - ${SEAM * 2}px)`,
    height: `calc(${pct(rect.h, 1)} - ${SEAM * 2}px)`,
    "--r": `${p.side < 28 ? 2 : p.side < 90 ? 3 : 4}px`,
    "--i": p.i,
  };
  let cMax = 0;
  for (const w of wins) {
    const c = changeOf(item, w, primary);
    style[`--f-${w}`] = heatColor(c, scales[w]);
    const t = fmtHeatPct(c);
    chg[w] = t;
    cMax = Math.max(cMax, numWidth(t));
  }
  const sW = symWidth(sym);
  const wFit = fitClass(sW);
  const abbr = [...sym.replace(/[^\p{L}\p{N}]/gu, "")].slice(0, 2).join("") || [...sym].slice(0, 2).join("");
  const aFit = Math.min(34, fitClass(symWidth(abbr)));
  const xFit = fitClass(Math.max(sW, cMax));
  const dataAttrs: Record<string, string> = { "data-hm": "", "data-name": item.name, "data-sym": item.label };
  if (item.image) dataAttrs["data-img"] = item.image;
  for (const w of wins) {
    const c = changeOf(item, w, primary);
    if (c != null && Number.isFinite(c)) dataAttrs[`data-c${w}`] = String(c);
  }
  if (item.sub) dataAttrs["data-sub"] = item.sub;
  if (item.group) dataAttrs["data-group"] = item.group;
  if (item.facts?.length) dataAttrs["data-facts"] = JSON.stringify(item.facts);
  if (item.why) dataAttrs["data-why"] = item.why;
  if (item.whySource) dataAttrs["data-whysrc"] = item.whySource;
  if (item.signals?.length) dataAttrs["data-sig"] = JSON.stringify(item.signals);
  if (item.flagged) dataAttrs["data-flag"] = "flagged";
  else if (item.caution) dataAttrs["data-flag"] = "caution";
  // The spoken move per window, so the readout can keep each tile's accessible name on the window being shown.
  if (wins.length > 1 && !item.aria) for (const w of wins) dataAttrs[`data-am${w}`] = moveOf(item, w, primary);
  for (const [k, v] of Object.entries(item.data ?? {})) dataAttrs[`data-${k}`] = v;
  const cls = [
    "hm-t",
    `hm-w${wFit}`,
    `hm-x${xFit}`,
    item.image ? "" : `hm-a${aFit}`,
    sW > 46 ? "hm-long" : "",
    sW > 60 ? "hm-xlong" : "",
    p.side >= 72 ? "hm-lift" : "",
    item.flagged ? "hm-flag" : item.caution ? "hm-caution" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Link
      href={item.href}
      target={ext ? "_blank" : undefined}
      rel={ext ? "noreferrer" : undefined}
      prefetch={false}
      tabIndex={p.i === 0 ? 0 : -1}
      aria-label={ariaOf(item, primary, primary)}
      className={cls}
      style={style as CSSProperties}
      {...dataAttrs}
    >
      <span className="hm-ic" aria-hidden>
        {item.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- token logos from CoinGecko / GeckoTerminal
          <img src={item.image} alt="" width={24} height={24} loading="lazy" decoding="async" />
        ) : (
          <b className="hm-ab">{abbr}</b>
        )}
      </span>
      <span className="hm-lab" aria-hidden>
        <span className="hm-top">
          <span className="hm-id">
            {item.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- token logos from CoinGecko / GeckoTerminal
              <img className="hm-av" src={item.image} alt="" width={24} height={24} loading="lazy" decoding="async" />
            ) : null}
            <span className="hm-sym">{sym}</span>
          </span>
          {item.name && item.name.toUpperCase() !== item.label.toUpperCase() ? <span className="hm-name">{item.name}</span> : null}
          {item.flagged ? <span className="hm-note">Flagged</span> : null}
          {item.flagged && item.signals?.[0] ? <span className="hm-sig">{item.signals[0]}</span> : null}
        </span>
        <span className="hm-bot">
          {item.flagged ? null : (
            <span className="hm-chgs">
              {wins.map((w) => (
                <span key={w} className="hm-chg" data-win={w}>
                  {chg[w]}
                </span>
              ))}
            </span>
          )}
          {item.sub && !item.flagged ? <span className="hm-sub">{item.sub}</span> : null}
        </span>
      </span>
    </Link>
  );
}

function MapLayer({
  items,
  W,
  aspect,
  grouped,
  wins,
  primary,
  scales,
  external,
  hide,
  noun,
  stat,
  weightLabel,
  className,
  min,
}: {
  items: HeatItem[];
  W: number;
  aspect: number;
  grouped: boolean;
  wins: HeatWindow[];
  primary: HeatWindow;
  scales: Record<HeatWindow, HeatScale>;
  external: boolean;
  hide: string[];
  noun: string;
  stat: GroupStat;
  weightLabel: string;
  className?: string;
  min: MinTile;
}) {
  const H = W / aspect;
  const { flat, groups, mores } = layout(items, W, H, grouped, wins, primary, hide, stat, min);
  const moreOf = new Map(mores.map((m) => [m.group, m]));
  return (
    <div className={`hm-map ${className ?? ""}`}>
      <div className="hm-box" style={{ aspectRatio: String(aspect) }}>
        {groups.map((g) => (
          <div
            key={g.name}
            className="hm-g"
            style={{
              left: `calc(${pct(g.rect.x, W)} + ${GUTTER}px)`,
              top: `calc(${pct(g.rect.y, H)} + ${GUTTER}px)`,
              width: `calc(${pct(g.rect.w, W)} - ${GUTTER * 2}px)`,
              height: `calc(${pct(g.rect.h, H)} - ${GUTTER * 2}px)`,
            }}
          >
            {g.header ? (
              <div className="hm-gh">
                <b>{g.name}</b>
                {wins.map((w) => {
                  const c = g.change[w];
                  if (c == null) return null;
                  const tone = Math.abs(c) < scales[w].dead ? "flat" : c > 0 ? "up" : "down";
                  const n = g.basis[w] ?? 0;
                  const left = g.count - n;
                  const tip = `${stat === "median" ? `Median ${w} change of the ${n} ${noun} in this group` : `Average ${w} change of the ${n} ${noun} in this group, weighted by ${weightLabel}`}${left > 0 ? `; ${left} flagged or without a ${w} change left out` : ""}`;
                  return (
                    <span key={w} className={`hm-gc ${tone}`} data-win={w} title={tip}>
                      {stat === "median" ? <span className="hm-gs">median </span> : null}
                      {fmtHeatPct(c)}
                    </span>
                  );
                })}
                <span className="hm-gn">
                  {g.count} {noun}
                </span>
              </div>
            ) : null}
            <div className="hm-gb" style={g.header ? undefined : { top: 0 }}>
              {g.items.map((p) => (
                <Tile key={p.item.id} p={p} wins={wins} primary={primary} scales={scales} external={external} />
              ))}
              {moreOf.get(g.name) ? <MoreTile m={moreOf.get(g.name) as More} wins={wins} noun={noun} /> : null}
            </div>
          </div>
        ))}
        {flat.map((p) => (
          <Tile key={p.item.id} p={p} wins={wins} primary={primary} scales={scales} external={external} />
        ))}
        {moreOf.get(null) ? <MoreTile m={moreOf.get(null) as More} wins={wins} noun={noun} /> : null}
      </div>
    </div>
  );
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Default idle readout: up/down count, median, best and worst for one window. */
function IdleSummary({ items, w, primary, scale }: { items: HeatItem[]; w: HeatWindow; primary: HeatWindow; scale: HeatScale }) {
  const rows = items
    .filter((i) => !i.flagged)
    .map((i) => ({ i, c: changeOf(i, w, primary) }))
    .filter((r): r is { i: HeatItem; c: number } => r.c != null && Number.isFinite(r.c));
  if (!rows.length) return <span>No {w} changes in this set.</span>;
  const up = rows.filter((r) => r.c > 0).length;
  const down = rows.filter((r) => r.c < 0).length;
  const med = median(rows.map((r) => r.c));
  const best = rows.reduce((a, b) => (b.c > a.c ? b : a));
  const worst = rows.reduce((a, b) => (b.c < a.c ? b : a));
  const tone = (c: number) => (Math.abs(c) < scale.dead ? "text-ink-2" : c > 0 ? "text-up-mute" : "text-down-mute");
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-6 gap-y-1">
      <span className="whitespace-nowrap">
        <span className="num text-[15px] text-up-mute">{up}</span> up <span className="num ml-2 text-[15px] text-down-mute">{down}</span> down
      </span>
      {med != null ? (
        <span className="whitespace-nowrap">
          Median {w} <span className={`num text-[15px] ${tone(med)}`}>{fmtHeatPct(med)}</span>
        </span>
      ) : null}
      <span className="whitespace-nowrap">
        Best <span className="text-ink-2">{best.i.label}</span> <span className={`num text-[15px] ${tone(best.c)}`}>{fmtHeatPct(best.c)}</span>
      </span>
      <span className="whitespace-nowrap">
        Worst <span className="text-ink-2">{worst.i.label}</span> <span className={`num text-[15px] ${tone(worst.c)}`}>{fmtHeatPct(worst.c)}</span>
      </span>
    </span>
  );
}

/**
 * HeatLegend: 11 stop cells (s5..s1 down, neutral, s1..s5 up) with labels under
 * the outer and middle stops, a caption, and the scale's sentence as a tooltip.
 * Server-safe; inside a Heatmap the readout adds a value pointer for the hovered tile.
 */
export function HeatLegend({
  scale,
  window = "24h",
  caption,
  className,
  win,
  extra,
}: {
  scale?: HeatScale | HeatScaleName;
  window?: HeatWindow;
  caption?: string | null;
  className?: string;
  /** Internal: tag for CSS window switching */
  win?: HeatWindow;
  /** A sentence appended to the tooltip, e.g. what the group headers show */
  extra?: string;
}) {
  const s = resolveScale(scale, window);
  const note = extra ? `${s.note} ${extra}` : s.note;
  const steps = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
  const centre = (i: number) => ((i * 26 + 12) / 284) * 100;
  const labelled = [0, 2, 5, 8, 10];
  const lab = (v: number) => {
    if (v === 0) return "0";
    const a = Math.abs(v);
    const r = a >= 10 ? Math.round(a) : Math.round(a * 10) / 10;
    return `${v > 0 ? "+" : "−"}${r.toLocaleString("en-US")}%`;
  };
  return (
    <div className={`hm-leg ${className ?? ""}`} data-win={win} title={note} role="img" aria-label={`Colour scale for ${s.caption}: ${note}`}>
      {caption === null ? null : <span className="hm-leg-cap">{caption ?? s.caption}</span>}
      <span className="hm-leg-scale">
        <span className="hm-cells">
          {steps.map((st) => (
            <i key={st} style={{ "--c": heatColor(st === 0 ? 0 : heatValueAt(st, s) * 1.0001, s) } as CSSProperties} />
          ))}
        </span>
        <span className="hm-ticks">
          {labelled.map((i) => (
            <span key={i} style={{ left: `${centre(i)}%` }}>
              {lab(heatValueAt(steps[i], s))}
            </span>
          ))}
        </span>
        <span className="hm-ptr" aria-hidden />
      </span>
    </div>
  );
}

/** Static skeleton shaped like a grouped map, for Suspense fallbacks. No data, no colour. */
export function HeatmapSkeleton({ aspect = 16 / 9, grouped = true, className }: { aspect?: number; grouped?: boolean; className?: string }) {
  const W = 1000;
  const H = W / aspect;
  const shape = grouped ? [42, 18, 12, 12, 6, 5, 3, 2] : [30, 14, 10, 8, 7, 6, 5, 5, 4, 4, 3, 2, 2];
  const outer = squarify(shape, W, H);
  return (
    <div className={className} aria-hidden>
      <div className="hm-skel" style={{ aspectRatio: String(aspect) }}>
        {outer.map((r, i) => (
          <span key={i}>
            <i
              style={{
                left: `calc(${pct(r.x, W)} + 3px)`,
                top: `calc(${pct(r.y, H)} + ${grouped ? 27 : 3}px)`,
                width: `calc(${pct(r.w, W)} - 6px)`,
                height: `calc(${pct(r.h, H)} - ${grouped ? 30 : 6}px)`,
              }}
            />
            {grouped ? (
              <b
                style={{ left: `calc(${pct(r.x, W)} + 6px)`, top: `calc(${pct(r.y, H)} + 10px)`, width: `min(72px, calc(${pct(r.w, W)} - 12px))` }}
              />
            ) : null}
          </span>
        ))}
      </div>
      <div className="h-16" />
    </div>
  );
}

export function Heatmap({
  items,
  window = "24h",
  aspect = 16 / 9,
  grouped = false,
  className,
  external = false,
  ariaLabel,
  scale,
  windows,
  windowControl = "bar",
  id,
  readout = true,
  idle,
  legend = true,
  mobile = { aspect: 343 / 520, limit: 30 },
  phoneOnly = false,
  hideHeaders = [],
  groupNoun = "items",
  groupStat,
  groupWeightLabel,
  sizes,
  persist,
  initialWindow,
  initialSize,
}: HeatmapProps) {
  const live = items.filter((i) => i.value > 0 && Number.isFinite(i.value)).sort((a, b) => b.value - a.value);
  const wins: HeatWindow[] = windows?.length ? [...new Set([window, ...windows])] : [window];
  const order: HeatWindow[] = HEAT_WINDOW_ORDER.filter((w) => wins.includes(w));
  // One item list per size measure: the first is `value` (or its sizeValues entry), the rest read sizeValues.
  const measures = sizes?.length ? sizes : [{ key: "value", label: "Size" }];
  // Each layer's tiles carry that measure's sub-line when the item gives one (subs[key]), so the figure on a tile is the one that sizes it.
  const layers = measures.map((m, k) =>
    k === 0 && !items.some((i) => i.sizeValues?.[m.key] != null || i.subs?.[m.key] != null)
      ? live
      : items
          .map((i) => ({ ...i, value: i.sizeValues?.[m.key] ?? (k === 0 ? i.value : 0), sub: i.subs?.[m.key] ?? i.sub }))
          .filter((i) => i.value > 0 && Number.isFinite(i.value))
          .sort((a, b) => b.value - a.value),
  );
  const scales = Object.fromEntries(order.map((w) => [w, scaleFor(w, scale, window)])) as Record<HeatWindow, HeatScale>;
  const rootId = id ?? hashId(live);
  const label = ariaLabel ?? "Heat map";
  const mob = mobile === false ? null : { aspect: mobile.aspect ?? 343 / 520, limit: mobile.limit ?? 30 };
  const stat: GroupStat = groupStat ?? (scales[window]?.log ? "median" : "weighted");
  const weightLabel = groupWeightLabel ?? (live.some((i) => i.weight != null) ? "market cap" : "tile area");
  const hasHeaders = grouped && live.some((i) => i.group);
  const groupNote = (w: HeatWindow) =>
    hasHeaders
      ? stat === "median"
        ? `Group headers show the median ${w} change of their tiles.`
        : `Group headers show the ${w} change weighted by ${weightLabel}.`
      : undefined;

  const solo = mob != null && phoneOnly;
  const layerOf = (list: HeatItem[]) => (
    <>
      {solo ? null : (
        <MapLayer
          items={list}
          W={DESK_W}
          aspect={aspect}
          grouped={grouped}
          wins={order}
          primary={window}
          scales={scales}
          external={external}
          hide={hideHeaders}
          noun={groupNoun}
          stat={stat}
          weightLabel={weightLabel}
          className={mob ? "hm-desk" : undefined}
          min={MIN_DESK}
        />
      )}
      {mob ? (
        <MapLayer
          items={list.slice(0, mob.limit)}
          W={MOB_W}
          aspect={mob.aspect}
          grouped={false}
          wins={order}
          primary={window}
          scales={scales}
          external={external}
          hide={hideHeaders}
          noun={groupNoun}
          stat={stat}
          weightLabel={weightLabel}
          className={solo ? "hm-solo" : "hm-mob"}
          min={MIN_MOB}
        />
      ) : null}
    </>
  );
  const maps = layers.map((list, k) => (
    <div key={measures[k].key} className="hm-sl" data-si={k}>
      {layerOf(list)}
    </div>
  ));

  const legends = legend
    ? order.map((w) => <HeatLegend key={w} scale={scales[w]} win={order.length > 1 ? w : undefined} extra={groupNote(w)} />)
    : null;
  const idleNode =
    idle ??
    order.map((w) => (
      <span key={w} className={order.length > 1 ? "hm-idle" : "flex min-w-0"} data-win={order.length > 1 ? w : undefined}>
        <IdleSummary items={live} w={w} primary={window} scale={scales[w]} />
      </span>
    ));

  const firstW = initialWindow && order.includes(initialWindow) ? initialWindow : window;
  const firstS = initialSize != null && Number.isInteger(initialSize) && initialSize >= 0 && initialSize < layers.length ? initialSize : 0;

  if (!readout) {
    return (
      <div
        id={rootId}
        className={`hm ${className ?? ""}`}
        data-w={firstW}
        data-s={layers.length > 1 ? firstS : undefined}
        role="group"
        aria-label={label}
      >
        <div className="hm-maps">{maps}</div>
        {legends ? (
          <div className="hm-bar">
            <div className="hm-read">{idleNode}</div>
            <div className="hm-tools">{legends}</div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <HeatmapReadout
      id={rootId}
      className={className}
      ariaLabel={label}
      window={window}
      windows={order.length > 1 && windowControl === "bar" ? order : undefined}
      available={order}
      sizeCount={layers.length}
      persist={persist}
      initialWindow={firstW}
      initialSize={firstS}
      scales={scales}
      idle={idleNode}
      legend={legends}
    >
      {maps}
    </HeatmapReadout>
  );
}

export type { HeatScale, HeatScaleName, HeatWindow };
export { HEAT_SCALES };
