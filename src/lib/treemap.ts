/**
 * Squarified treemap layout (Bruls, Huizing, van Wijk), shared by the Markets
 * heat map, the Solana trenches heat map and the wallet bag board. Pure and
 * server-safe. v5: lifted from wallet/derive.ts so every heat map uses one
 * implementation; the wallet keeps its own copy until it migrates.
 */
export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Squarified treemap (Bruls, Huizing and van Wijk; the ratio variant d3 uses).
 * `values` should be sorted largest first and positive. Returns one rect per
 * value, in the same order, in a W by H space. Rows keep adding items while
 * the worst aspect ratio in the row improves against `ratio` (1.2 keeps tiles
 * close to square). Spacing between tiles is drawn by the caller.
 */
export function squarify(values: number[], W: number, H: number, ratio = 1.2): Rect[] {
  const out: Rect[] = values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  let remaining = values.reduce((a, v) => a + (v > 0 ? v : 0), 0);
  if (remaining <= 0 || W <= 0 || H <= 0) return out;
  let x0 = 0;
  let y0 = 0;
  let i0 = 0;
  const n = values.length;
  while (i0 < n) {
    const dx = W - x0;
    const dy = H - y0;
    let i1 = i0;
    let sum = Math.max(0, values[i1++]);
    let min = sum;
    let max = sum;
    const alpha = Math.max(dy / dx, dx / dy) / (remaining * ratio);
    let beta = sum * sum * alpha;
    let worst = Math.max(max / beta, beta / min);
    for (; i1 < n; i1++) {
      const v = Math.max(0, values[i1]);
      const s2 = sum + v;
      const mn = Math.min(min, v);
      const mx = Math.max(max, v);
      beta = s2 * s2 * alpha;
      const r = Math.max(mx / beta, beta / mn);
      if (r > worst) break;
      sum = s2;
      min = mn;
      max = mx;
      worst = r;
    }
    if (dx < dy) {
      // Taller than wide: lay the row across the top.
      const h = remaining > 0 ? (dy * sum) / remaining : dy;
      let x = x0;
      for (let i = i0; i < i1; i++) {
        const w = sum > 0 ? (dx * Math.max(0, values[i])) / sum : 0;
        out[i] = { x, y: y0, w, h };
        x += w;
      }
      y0 += h;
    } else {
      // Wider than tall: lay the row down the left side.
      const w = remaining > 0 ? (dx * sum) / remaining : dx;
      let y = y0;
      for (let i = i0; i < i1; i++) {
        const h = sum > 0 ? (dy * Math.max(0, values[i])) / sum : 0;
        out[i] = { x: x0, y, w, h };
        y += h;
      }
      x0 += w;
    }
    remaining -= sum;
    i0 = i1;
  }
  return out;
}

/** Groups laid out first (by total value), then items squarified inside each group rect. */
export function squarifyGrouped<T extends { value: number; group: string }>(
  items: T[],
  W: number,
  H: number,
  opts: { header?: number; pad?: number } = {},
): { groups: { name: string; rect: Rect; inner: Rect; count: number; total: number }[]; tiles: { item: T; rect: Rect }[] } {
  const header = opts.header ?? 0;
  const pad = opts.pad ?? 0;
  const byGroup = new Map<string, T[]>();
  for (const it of items) {
    if (!(it.value > 0)) continue;
    const arr = byGroup.get(it.group) ?? [];
    arr.push(it);
    byGroup.set(it.group, arr);
  }
  const groups = [...byGroup.entries()]
    .map(([name, arr]) => ({ name, arr: arr.sort((a, b) => b.value - a.value), total: arr.reduce((s, x) => s + x.value, 0) }))
    .sort((a, b) => b.total - a.total);
  const outer = squarify(groups.map((g) => g.total), W, H);
  const outGroups: { name: string; rect: Rect; inner: Rect; count: number; total: number }[] = [];
  const tiles: { item: T; rect: Rect }[] = [];
  groups.forEach((g, gi) => {
    const r = outer[gi];
    if (!r) return;
    const inner: Rect = { x: r.x + pad, y: r.y + pad + header, w: Math.max(0, r.w - pad * 2), h: Math.max(0, r.h - pad * 2 - header) };
    outGroups.push({ name: g.name, rect: r, inner, count: g.arr.length, total: g.total });
    const rects = squarify(g.arr.map((x) => x.value), inner.w, inner.h);
    g.arr.forEach((item, i) => {
      const t = rects[i];
      if (t) tiles.push({ item, rect: { x: inner.x + t.x, y: inner.y + t.y, w: t.w, h: t.h } });
    });
  });
  return { groups: outGroups, tiles };
}

/** Size compression for heat-map areas. "sqrt" (the default for market cap) keeps small items visible; say so in the caption. */
export function compressSize(v: number, mode: "linear" | "sqrt" | number = "sqrt"): number {
  if (!(v > 0) || !Number.isFinite(v)) return 0;
  if (mode === "linear") return v;
  return Math.pow(v, mode === "sqrt" ? 0.5 : mode);
}

/* ------------------------------------------------------------------ heat scale (shared by server tiles and the client readout)
 * A continuous fill read against a stepped legend. Inside the dead band a tile is the neutral face; from the dead band
 * to the first step the mix ramps from 0 to s1, then piecewise-linear through s2..s5 and clamped there. Up and down mixes
 * are lightness-matched in oklab (research-heatmaps B4), at about half the chroma of the reference maps, so a big move is
 * the brightest thing on the map and a flat tile sits close to the page. `log` scales read ln(1 + r), so -50% is as
 * strong as +100% (the trenches, where moves run to several hundred percent).
 */
export type HeatWindow = "5m" | "1h" | "6h" | "24h" | "7d" | "30d" | "1y";
/** Every window a heat map can colour by, in reading order (the CSS window switch in heatmap.css covers each one). */
export const HEAT_WINDOW_ORDER: readonly HeatWindow[] = ["5m", "1h", "6h", "24h", "7d", "30d", "1y"];
/* ------------------------------------------------------------------ remembered views (shared by the server and the readout)
 * A heat map given `persist` keeps the viewer's window and size in a first-party cookie, "24h|1", so the server can
 * lay out the remembered view on first paint. Pure and server-safe, so a server component can parse what the
 * client island writes.
 */
export const heatPrefCookie = (key: string) => `scope-hm-${key.replace(/[^a-zA-Z0-9_-]/g, "")}`;

/** "7d|1" into a window and a size index, each only when it is one the map offers; nulls otherwise. */
export function parseHeatPref<W extends HeatWindow>(raw: string | null | undefined, wins: readonly W[], sizeCount: number): { w: W | null; s: number | null } {
  let v = raw ?? "";
  try {
    v = decodeURIComponent(v);
  } catch {
    /* already decoded */
  }
  const [a, b] = v.split("|");
  const w = wins.includes(a as W) ? (a as W) : null;
  const n = Number(b);
  const s = b !== undefined && b !== "" && Number.isInteger(n) && n >= 0 && n < sizeCount ? n : null;
  return { w, s };
}

export type HeatScale = {
  id: string;
  /** |change| in percent under which a tile is neutral */
  dead: number;
  /** |change| in percent at which steps s1..s5 are reached (for log scales: the UP side; the down side mirrors in log space) */
  steps: [number, number, number, number, number];
  log?: boolean;
  /** Short caption next to the legend, e.g. "24h change" */
  caption: string;
  /** The scale in one sentence, for the legend tooltip */
  note: string;
};

export const HEAT_SCALES = {
  "market-5m": { id: "market-5m", dead: 0.03, steps: [0.08, 0.2, 0.4, 0.7, 1.2], caption: "5m change", note: "Grey inside ±0.03%; colour deepens with the size of the move and is full at ±1.2% in 5 minutes." },
  "market-1h": { id: "market-1h", dead: 0.1, steps: [0.25, 0.6, 1.2, 2, 3], caption: "1h change", note: "Grey inside ±0.1%; colour deepens with the size of the move and is full at ±3% in 1h." },
  "market-6h": { id: "market-6h", dead: 0.25, steps: [0.6, 1.5, 3, 5, 8], caption: "6h change", note: "Grey inside ±0.25%; colour deepens with the size of the move and is full at ±8% in 6h." },
  "market-24h": { id: "market-24h", dead: 0.5, steps: [1, 2.5, 5, 8, 12], caption: "24h change", note: "Grey inside ±0.5%; colour deepens with the size of the move and is full at ±12% in 24h." },
  "market-7d": { id: "market-7d", dead: 1, steps: [2, 5, 10, 18, 30], caption: "7d change", note: "Grey inside ±1%; colour deepens with the size of the move and is full at ±30% over 7 days." },
  "market-30d": { id: "market-30d", dead: 2, steps: [4, 10, 20, 35, 60], caption: "30d change", note: "Grey inside ±2%; colour deepens with the size of the move and is full at ±60% over 30 days." },
  "market-1y": { id: "market-1y", dead: 5, steps: [10, 25, 50, 100, 200], log: true, caption: "1y change", note: "Colour uses log return, so −50% is as strong as +100%; grey inside ±5%, full at +200% or −67% over one year." },
  "trench-5m": { id: "trench-5m", dead: 0.5, steps: [1.5, 4, 10, 25, 50], log: true, caption: "5m change", note: "Colour uses log return, so −33% is as strong as +50%; grey inside ±0.5%, full at +50% or −33% in 5 minutes." },
  "trench-1h": { id: "trench-1h", dead: 1, steps: [3, 8, 20, 50, 100], log: true, caption: "1h change", note: "Colour uses log return, so −50% is as strong as +100%; grey inside ±1%, full at +100% or −50% in 1h." },
  "trench-6h": { id: "trench-6h", dead: 2, steps: [6, 15, 35, 75, 200], log: true, caption: "6h change", note: "Colour uses log return, so −50% is as strong as +100%; grey inside ±2%, full at +200% or −67% in 6h." },
  "trench-24h": { id: "trench-24h", dead: 3, steps: [10, 25, 50, 100, 300], log: true, caption: "24h change", note: "Colour uses log return, so −50% is as strong as +100%; grey inside ±3%, full at +300% or −75% in 24h." },
} as const satisfies Record<string, HeatScale>;
export type HeatScaleName = keyof typeof HEAT_SCALES;

/** Mix percentages of --color-up / --color-down into the neutral face at s1..s5 (lightness-matched). */
export const HEAT_MIX_UP = [14, 26, 39, 50, 60] as const;
export const HEAT_MIX_DOWN = [16, 30, 45, 57, 68] as const;

export function resolveScale(s: HeatScale | HeatScaleName | undefined, w: HeatWindow = "24h"): HeatScale {
  if (s && typeof s === "object") return s;
  if (s && s in HEAT_SCALES) return HEAT_SCALES[s as HeatScaleName];
  const name = `market-${w}`;
  return name in HEAT_SCALES ? HEAT_SCALES[name as HeatScaleName] : HEAT_SCALES["market-24h"];
}

const lnAbs = (pct: number) => Math.abs(Math.log(Math.max(1e-6, 1 + pct / 100)));

/** Signed step position of a change on a scale: 0 inside the dead band, ±1..±5 at the steps, continuous between, clamped. */
export function heatStep(change: number | null | undefined, scale: HeatScale): number {
  if (change == null || !Number.isFinite(change)) return 0;
  const sign = change > 0 ? 1 : change < 0 ? -1 : 0;
  if (!sign) return 0;
  const m = scale.log ? lnAbs(change) : Math.abs(change);
  const at = (p: number) => (scale.log ? Math.log(1 + p / 100) : p);
  const dead = at(scale.dead);
  if (m <= dead) return 0;
  const anchors = [dead, ...scale.steps.map(at)];
  for (let i = 1; i < anchors.length; i++) {
    if (m <= anchors[i]) return sign * (i - 1 + (m - anchors[i - 1]) / (anchors[i] - anchors[i - 1] || 1));
  }
  return sign * 5;
}

/** The change in percent at a signed step (for legend labels): +3 on trench-24h is +50%, -3 is -33.3%. */
export function heatValueAt(step: number, scale: HeatScale): number {
  if (step === 0) return 0;
  const i = Math.min(5, Math.max(1, Math.round(Math.abs(step))));
  const up = scale.steps[i - 1];
  if (step > 0) return up;
  return scale.log ? (1 / (1 + up / 100) - 1) * 100 : -up;
}

/** Mix percentage (0..68) for a change; 0 means the neutral face. */
export function heatMix(change: number | null | undefined, scale: HeatScale): number {
  const s = heatStep(change, scale);
  if (s === 0) return 0;
  const table = s > 0 ? HEAT_MIX_UP : HEAT_MIX_DOWN;
  const a = Math.abs(s);
  const lo = Math.floor(a);
  const from = lo === 0 ? 0 : table[lo - 1];
  const to = table[Math.min(4, lo)];
  return Math.round((from + (to - from) * (a - lo)) * 10) / 10;
}

/** CSS fill for a change. No data is the well colour (drawn without a change label), never a fake neutral. */
export function heatColor(change: number | null | undefined, scale: HeatScale): string {
  if (change == null || !Number.isFinite(change)) return "var(--heat-none, #0f0f11)";
  const mix = heatMix(change, scale);
  if (mix === 0) return "var(--heat-0, #1b1b1f)";
  return `color-mix(in oklab, var(${change > 0 ? "--color-up" : "--color-down"}) ${mix}%, var(--heat-0, #1b1b1f))`;
}

/** Position 0..1 of a change across an 11-cell legend (cell centres), for the readout's value pointer. */
export function heatLegendPos(change: number | null | undefined, scale: HeatScale): number {
  const s = heatStep(change, scale); // -5..5
  const cell = 24;
  const gap = 2;
  const total = cell * 11 + gap * 10;
  const centre = (i: number) => (i * (cell + gap) + cell / 2) / total;
  const x = s + 5; // 0..10
  const lo = Math.floor(x);
  const hi = Math.min(10, lo + 1);
  return centre(lo) + (centre(hi) - centre(lo)) * (x - lo);
}

/** Signed percent text with a true minus: "+2.1%", "−12%", "+1,230%". Two decimals under 1%, one under 100%, none above. */
export function fmtHeatPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  const a = Math.abs(v);
  const d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 1 : 2;
  const body = a >= 1000 ? Math.round(a).toLocaleString("en-US") : a.toFixed(d);
  const sign = v > 0 && Number(body.replace(/,/g, "")) > 0 ? "+" : v < 0 && Number(body.replace(/,/g, "")) > 0 ? "−" : "";
  return `${sign}${body}%`;
}
