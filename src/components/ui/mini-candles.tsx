/**
 * MiniCandles: up to 48 real candles as a small SVG (v5, user request:
 * "multiple up and downs candlesticks", not a two-segment path). Server-safe.
 *
 * Drawn pixel-snapped: bodies on whole pixels with at least 1px between them,
 * 1px wicks as rects (crisp at 1x and 2x), and one faint solid line at the first
 * open for reference (never dashed). Candles sit on a time axis when their `t`
 * values are regular, so an hour with no trades is an honest gap rather than a
 * squeezed neighbour; `slots` right-aligns them in a fixed window (24 for 24h).
 * A near-flat candle (whole range within 2px) is drawn as a solid segment across
 * its whole slot, so a quiet stretch reads as one continuous line rather than a
 * row of dots: in its up or down colour when it moved, in neutral ink when open
 * and close are equal. A no-trade gap between two unchanged candles at the same
 * level is bridged (the price did not move); any other gap stays open.
 * Renders nothing for fewer than 3 valid candles so callers can show an honest
 * empty state instead.
 */
export type Candle = { t: number; o: number; h: number; l: number; c: number };

const valid = (k: Candle) => [k.o, k.h, k.l, k.c].every((v) => Number.isFinite(v) && v > 0);

/** Percent change from the first candle's open to the last close, or null. */
export function candlesChange(candles: Candle[]): number | null {
  const cs = candles.filter(valid);
  if (cs.length < 2) return null;
  return ((cs[cs.length - 1].c - cs[0].o) / cs[0].o) * 100;
}

function slotIndex(cs: Candle[], slots: number | undefined): { idx: number[]; n: number } {
  const ts = cs.map((k) => k.t);
  const regular = ts.every((t, i) => Number.isFinite(t) && (i === 0 || t > ts[i - 1]));
  if (regular && cs.length >= 2) {
    const diffs = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
    const step = diffs[0] > 0 ? diffs[0] : 0;
    if (step > 0) {
      const raw = ts.map((t) => Math.round((t - ts[0]) / step));
      const span = raw[raw.length - 1] + 1;
      if (span <= Math.max(cs.length, 48)) {
        const n = Math.max(span, slots ?? 0);
        const off = n - span;
        return { idx: raw.map((r) => r + off), n };
      }
    }
  }
  const n = Math.max(cs.length, slots ?? 0);
  const off = n - cs.length;
  return { idx: cs.map((_, i) => i + off), n };
}

export function MiniCandles({
  candles,
  width = 120,
  height = 36,
  className,
  label,
  slots,
  tone = "full",
  baseline = true,
}: {
  candles: Candle[];
  width?: number;
  height?: number;
  className?: string;
  /** Accessible summary; defaults to the change and range over the candles shown */
  label?: string;
  /** Fixed number of slots (e.g. 24 for a 24h hourly window); candles right-align in it */
  slots?: number;
  /** "mute" uses the muted up/down inks for dense lists */
  tone?: "full" | "mute";
  /** Faint solid line at the first open */
  baseline?: boolean;
}) {
  const cs = candles.filter(valid).slice(-48);
  if (cs.length < 3) return null;
  const lo = Math.min(...cs.map((k) => k.l));
  const hi = Math.max(...cs.map((k) => k.h));
  const span = hi - lo || hi * 0.001 || 1;
  const pad = 2;
  const y = (v: number) => pad + (height - pad * 2) * (1 - (v - lo) / span);
  const { idx, n } = slotIndex(cs, slots);
  const slot = width / n;
  let body = Math.max(1, Math.min(7, Math.floor(slot * 0.66)));
  if (slot >= 3) body = Math.min(body, Math.floor(slot) - 1);
  const upC = tone === "mute" ? "var(--color-up-mute)" : "var(--color-up)";
  const downC = tone === "mute" ? "var(--color-down-mute)" : "var(--color-down)";
  const first = cs[0].o;
  const last = cs[cs.length - 1].c;
  const pct = ((last - first) / first) * 100;
  const range = ((hi - lo) / lo) * 100;
  const aria =
    label ??
    `${cs.length} candles, ${pct >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(1)}% from the first open, range ${range.toFixed(1)}%`;
  const baseY = Math.round(y(first));
  const flatC = "var(--color-ink-3)";
  const geo = cs.map((k, i) => {
    const wTop = Math.floor(y(k.h));
    const wBot = Math.ceil(y(k.l));
    const top = Math.floor(y(Math.max(k.o, k.c)));
    const bot = Math.ceil(y(Math.min(k.o, k.c)));
    return { k, i, wTop, wBot, top, bot, flat: Math.max(1, wBot - wTop) <= 2 && Math.max(1, bot - top) <= 2 };
  });
  // Near-flat candles as full-slot segments; touching segments of one colour and level merge into one rect.
  const runs: { x0: number; x1: number; y: number; h: number; fill: string; still: boolean }[] = [];
  for (const g of geo) {
    if (!g.flat) continue;
    const still = g.k.c === g.k.o;
    const fill = still ? flatC : g.k.c > g.k.o ? upC : downC;
    const h = Math.max(1, g.bot - g.top);
    const x0 = Math.floor(slot * idx[g.i]);
    const x1 = Math.ceil(slot * (idx[g.i] + 1));
    const prev = runs[runs.length - 1];
    const prevGeo = g.i > 0 ? geo[g.i - 1] : null;
    const same = prev && prev.fill === fill && prev.y === g.top && prev.h === h;
    const touching = same && x0 <= prev.x1;
    const bridge = same && still && prev.still && prevGeo?.flat && prevGeo.k.c === prevGeo.k.o;
    if (prev && (touching || bridge)) prev.x1 = x1;
    else runs.push({ x0, x1, y: g.top, h, fill, still });
  }
  // One <path> per colour instead of two rects per candle: the same pixels at a
  // fraction of the markup (lists render dozens of these, so payload size matters).
  const rect = (x: number, yy: number, w: number, h: number) => `M${x} ${yy}h${w}v${h}h${-w}Z`;
  const paths = new Map<string, string>();
  const add = (fill: string, d: string) => paths.set(fill, (paths.get(fill) ?? "") + d);
  for (const r of runs) add(r.fill, rect(r.x0, Math.min(height - r.h, r.y), Math.max(2, r.x1 - r.x0), r.h));
  for (const { k, i, wTop, wBot, top, bot, flat } of geo) {
    if (flat) continue;
    const color = k.c >= k.o ? upC : downC;
    const left = Math.round(slot * idx[i] + (slot - body) / 2);
    const wickX = left + Math.floor((body - 1) / 2);
    add(color, rect(wickX, wTop, 1, Math.max(1, wBot - wTop)) + rect(left, top, body, Math.max(1, bot - top)));
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-label={aria} shapeRendering="crispEdges">
      {baseline ? <path d={rect(0, Math.min(height - 1, baseY), width, 1)} fill="var(--color-ink-4)" /> : null}
      {[...paths].map(([fill, d]) => (
        <path key={fill} d={d} fill={fill} />
      ))}
    </svg>
  );
}
