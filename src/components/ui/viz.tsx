import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { COLORS } from "@/lib/theme";
import { Signed } from "./figure";
import { DistBar, type DistSegment } from "./primitives";

/**
 * Small data marks (docs/design-v4.md 5.11). Pure SVG or CSS, safe in server
 * components. Colours come from lib/theme.ts (SVG attributes) or the CSS
 * tokens (HTML styles, which also follow prefers-contrast). No dots, no
 * dashed lines, no endpoint circles, no glow. A missing value draws nothing.
 */

export type Tone = "up" | "down" | "neutral";

export function toneOf(v: number | null | undefined): Tone {
  if (v == null || !Number.isFinite(v) || v === 0) return "neutral";
  return v > 0 ? "up" : "down";
}

/** A price at a true time: `hoursAgo` hours before the snapshot. */
export type TimedPoint = { hoursAgo: number; price: number };

/** Small deterministic hash so each shape gets its own gradient id. */
function shapeId(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/* ------------------------------------------------------------------ Sparkline */

/**
 * Direction-coloured line with a faint area, oldest point first.
 *
 * `points` are evenly spaced prices, or TimedPoint objects placed by real
 * time. Plain numbers can also be timed with `hoursAgo` (same length). With
 * time, `domainHours` fixes the axis, stretches between points more than
 * `gapHours` apart BREAK the path (the price between them is unknown; never
 * dashed), and fewer than `minPoints` points render `empty`. Fewer than 6
 * points draw a line only, at its true x extent. No baseline and no endpoint
 * mark: `baseline` is accepted for compatibility and ignored.
 */
export function Sparkline({
  points,
  hoursAgo,
  domainHours,
  minPoints = 2,
  gapHours = 2,
  tone,
  width = 96,
  height = 28,
  fluid = false,
  className,
  empty,
}: {
  points: number[] | TimedPoint[];
  /** Hours before the snapshot for each entry of a number[] `points` */
  hoursAgo?: number[];
  /** Fixed time axis in hours (timed points only); defaults to the oldest point */
  domainHours?: number;
  /** Fewer usable points than this renders `empty` */
  minPoints?: number;
  /** Timed stretches longer than this many hours break the path */
  gapHours?: number;
  tone?: Tone;
  width?: number;
  height?: number;
  /** Fill the parent's width (the stroke keeps its weight) */
  fluid?: boolean;
  className?: string;
  /** Accepted and ignored (v4 draws no baseline) */
  baseline?: boolean;
  /** Rendered when there are too few points; defaults to an empty slot of the same size */
  empty?: ReactNode;
}) {
  const raw: { t: number | null; v: number }[] =
    points.length && typeof points[0] === "object"
      ? (points as TimedPoint[]).map((p) => ({ t: p?.hoursAgo ?? null, v: p?.price ?? NaN }))
      : (points as number[]).map((v, i) => ({ t: hoursAgo?.[i] ?? null, v }));
  const timed = raw.length > 0 && raw.every((p) => p.t != null && Number.isFinite(p.t) && p.t >= 0);
  let clean = raw.filter((p) => Number.isFinite(p.v) && p.v > 0);
  if (timed) {
    // Oldest first; one point per instant.
    const byT = new Map<number, { t: number | null; v: number }>();
    for (const p of [...clean].sort((a, b) => b.t! - a.t!)) byT.set(p.t!, p);
    clean = [...byT.values()];
  }
  if (clean.length < Math.max(2, minPoints)) {
    return empty !== undefined ? <>{empty}</> : <span className={clsx("inline-block", className)} style={{ width: fluid ? "100%" : width, height }} aria-hidden />;
  }
  const vals = clean.map((p) => p.v);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || max * 0.01 || 1;
  const pad = 2;
  const t = tone ?? toneOf(vals[vals.length - 1] - vals[0]);
  const color = t === "up" ? COLORS.up : t === "down" ? COLORS.down : COLORS.ink2;
  const axis = timed ? Math.max(domainHours ?? 0, clean[0].t!, 1e-6) : clean.length - 1;
  const xy = clean.map((p, i) => {
    const x = timed ? (1 - Math.min(p.t!, axis) / axis) * width : (i / axis) * width;
    const y = pad + (1 - (p.v - min) / span) * (height - pad * 2);
    return [x, y] as const;
  });
  // Split into runs at time gaps; each run is drawn on its own.
  const runs: (typeof xy)[number][][] = [[xy[0]]];
  for (let i = 1; i < xy.length; i++) {
    const gap = timed && clean[i - 1].t! - clean[i].t! > gapHours;
    if (gap) runs.push([xy[i]]);
    else runs[runs.length - 1].push(xy[i]);
  }
  const f = (n: number) => n.toFixed(1);
  const drawable = runs.filter((r) => r.length >= 2);
  const line = drawable.map((r) => r.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ")).join(" ");
  const withArea = clean.length >= 6;
  const area = withArea
    ? drawable
        .map((r) => {
          const d = r.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ");
          return `${d} L${f(r[r.length - 1][0])},${height} L${f(r[0][0])},${height} Z`;
        })
        .join(" ")
    : "";
  const id = `sg${shapeId(line + t + width + height)}`;
  const nss = { vectorEffect: "non-scaling-stroke" } as const;
  return (
    <svg
      width={fluid ? "100%" : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fluid ? "none" : undefined}
      className={clsx("block overflow-visible", className)}
      style={{ color }}
      aria-hidden
    >
      {area ? (
        <>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${id})`} />
        </>
      ) : null}
      {line ? <path d={line} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="butt" style={nss} /> : null}
    </svg>
  );
}

/* ------------------------------------------------------------------ Bars */

/**
 * Two-sided split (buyers against sellers): 2px canvas gap, outer ends radius
 * 3, inner ends square. Both sides 0 shows a faint track only; a null side
 * draws nothing.
 */
export function SplitBar({
  left,
  right,
  height = 6,
  className,
  leftColor = "var(--color-up)",
  rightColor = "var(--color-down)",
}: {
  left: number | null | undefined;
  right: number | null | undefined;
  height?: number;
  className?: string;
  leftColor?: string;
  rightColor?: string;
}) {
  if (left == null || right == null || !Number.isFinite(left) || !Number.isFinite(right)) return null;
  const l = Math.max(0, left);
  const rt = Math.max(0, right);
  const r = Math.min(3, height / 2);
  const total = l + rt;
  if (total <= 0) {
    return <div className={clsx("w-full", className)} style={{ height, borderRadius: r, background: "var(--color-line-faint)" }} role="img" aria-label="Both sides zero" />;
  }
  const share = l / total;
  return (
    <div
      className={clsx("flex w-full gap-[2px]", className)}
      style={{ height }}
      role="img"
      aria-label={`${Math.round(share * 100)}% to ${Math.round((1 - share) * 100)}%`}
    >
      {l > 0 ? <div style={{ flex: `${l} 1 0%`, minWidth: 2, background: leftColor, borderRadius: rt > 0 ? `${r}px 0 0 ${r}px` : r }} /> : null}
      {rt > 0 ? <div style={{ flex: `${rt} 1 0%`, minWidth: 2, background: rightColor, borderRadius: l > 0 ? `0 ${r}px ${r}px 0` : r }} /> : null}
    </div>
  );
}

/** Low-to-high range: a 4px solid ink-4 track, an ink-3 fill from low to the value, and a 2x12 ink tick at the value. */
export function RangeBar({ low, high, value, className }: { low: number; high: number; value: number; className?: string }) {
  if (![low, high, value].every(Number.isFinite)) return null;
  const pos = high > low ? clamp01((value - low) / (high - low)) : 0.5;
  return (
    <div className={clsx("relative h-1 w-full", className)} role="img" aria-label={`${Math.round(pos * 100)}% of the range`}>
      <div className="absolute inset-0 rounded-[2px]" style={{ background: "var(--color-ink-4)" }} />
      <div className="absolute inset-y-0 left-0 rounded-l-[2px]" style={{ width: `${pos * 100}%`, background: "var(--color-ink-3)" }} />
      <div className="absolute top-1/2 h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-[1px] bg-ink" style={{ left: `${pos * 100}%` }} />
    </div>
  );
}

/** Centred bar for signed values (net flow): a 1px ink-4 axis, 6px bars left (down) or right (up). `max` is the half-width scale. */
export function DivergingBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const frac = max > 0 && Number.isFinite(value) ? clamp01(Math.abs(value) / max) : 0;
  return (
    <div className={clsx("relative h-1.5 w-full", className)}>
      <div className="absolute top-[-3px] bottom-[-3px] left-1/2 w-px -translate-x-1/2" style={{ background: "var(--color-ink-4)" }} />
      {frac > 0 ? (
        <div
          className="absolute inset-y-0"
          style={{
            width: `max(2px, ${frac * 50}%)`,
            left: value >= 0 ? "50%" : undefined,
            right: value < 0 ? "50%" : undefined,
            background: value >= 0 ? "var(--color-up)" : "var(--color-down)",
            borderRadius: value >= 0 ? "0 3px 3px 0" : "3px 0 0 3px",
          }}
        />
      ) : null}
    </div>
  );
}

const METER_TONE = {
  up: "var(--color-up)",
  down: "var(--color-down)",
  warn: "var(--color-warn)",
  accent: "var(--color-accent)",
  ink: "var(--color-ink)",
  muted: "var(--color-ink-3)",
} as const;

/**
 * Magnitude on a faint track. The fill is full width with scaleX(--p) from
 * the left (it animates on data or lens change). Values under 2% of the track
 * draw a 2px rectangle instead of a blob; zero draws no fill. `color` (any
 * CSS colour) wins over `tone`; the default fill is ink-2.
 */
export function Meter({
  value,
  max,
  color,
  tone,
  className,
  height = 6,
}: {
  value: number;
  max: number;
  color?: string;
  tone?: keyof typeof METER_TONE;
  className?: string;
  height?: number;
}) {
  const p = max > 0 && Number.isFinite(value) ? clamp01(value / max) : 0;
  const fill = color ?? (tone ? METER_TONE[tone] : undefined);
  return (
    <div className={clsx("meter", className)} style={{ height, borderRadius: Math.min(3, height / 2), "--fill": fill } as CSSProperties} aria-hidden>
      {p > 0 ? p < 0.02 ? <i data-tiny="" /> : <i style={{ "--p": p } as CSSProperties} /> : null}
    </div>
  );
}

/**
 * Distribution bar: 12px, 2px canvas gaps, radius 4 on the outer ends, the
 * monochrome ramp, direct labels under each segment (label over value). Two or
 * more segments under 8% merge into "Other" unless `merge` is false. A
 * segment's `display` replaces its default percentage label.
 */
export function DistributionBar({
  segments,
  height = 12,
  labels = true,
  merge = true,
  className,
  ariaLabel,
}: {
  segments: DistSegment[];
  height?: number;
  labels?: boolean;
  merge?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return <DistBar segments={segments} height={height} labels={labels} merge={merge} className={className} ariaLabel={ariaLabel} />;
}

/**
 * Tick ruler (Zirka): one bar per hour from real volume, standing on a 1px
 * solid baseline that runs the full width. md is 2px bars on a 4px pitch,
 * 14px tall; lg is 3px on 6px, 22px tall. A traded hour starts at twice the
 * bar width (4px md, 6px lg) and grows with its share of the busiest hour, so
 * quiet hours read as ticks on a line and never as a row of square dots. An
 * hour with no volume draws no bar, only the baseline. Past hours ink-4, the
 * latest ink-2. `labels[i]` is that bar's hover title ("Volume 13:00 to 14:00
 * UTC $412K"). Not rendered under 12 hours of data.
 */
export function TickRuler({
  values,
  labels,
  size = "md",
  className,
}: {
  values: (number | null)[];
  labels?: string[];
  size?: "md" | "lg";
  className?: string;
}) {
  const known = values.filter((v) => v != null && Number.isFinite(v)).length;
  if (known < 12) return null;
  const [bar, pitch, H] = size === "lg" ? [3, 6, 22] : [2, 4, 14];
  const minH = bar * 2;
  const vals = values.map((v) => (v != null && Number.isFinite(v) && v > 0 ? v : 0));
  const max = Math.max(...vals);
  const W = vals.length * pitch - (pitch - bar);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={clsx("block shrink-0", className)} role="img" aria-label={`Volume by hour, last ${vals.length} hours`}>
      <rect x={0} y={H - 1} width={W} height={1} fill={COLORS.ink4} />
      {vals.map((v, i) => {
        const h = v > 0 && max > 0 ? Math.round(minH + (v / max) * (H - minH)) : 0;
        const last = i === vals.length - 1;
        return (
          <g key={i}>
            {labels?.[i] ? <title>{labels[i]}</title> : null}
            <rect x={i * pitch} y={0} width={pitch} height={H} fill="transparent" />
            {h > 0 ? <rect x={i * pitch} y={H - h} width={bar} height={h} fill={last ? COLORS.ink2 : COLORS.ink4} /> : null}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Stroke field (DeepBook): one 3px stroke per item on a 5px pitch, sorted by
 * change (descending). Length grows with log volume. Gainers rise from a 1px
 * baseline in up at 75%; losers hang below it in down at 75%. Items without a
 * change are left out; flat items keep an empty slot.
 */
export function StrokeField({
  items,
  width,
  height,
  className,
}: {
  items: { change: number | null; volume: number | null }[];
  width: number;
  height: number;
  className?: string;
}) {
  const rows = items.filter((it): it is { change: number; volume: number | null } => it.change != null && Number.isFinite(it.change)).sort((a, b) => b.change - a.change);
  if (!rows.length) return null;
  const maxVol = Math.max(0, ...rows.map((r) => (r.volume != null && Number.isFinite(r.volume) ? r.volume : 0)));
  const pitch = Math.min(5, width / rows.length);
  const sw = Math.max(1, Math.min(3, pitch * 0.6));
  const mid = Math.floor((height - 1) / 2);
  const H = Math.min(mid, height - mid - 1);
  const len = (vol: number | null) => {
    const r = maxVol > 0 && vol != null && vol > 0 ? Math.log10(1 + vol) / Math.log10(1 + maxVol) : 0;
    return Math.min(H, 6 + r * Math.max(0, H - 6));
  };
  const ups = rows.filter((r) => r.change > 0).length;
  const downs = rows.filter((r) => r.change < 0).length;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={clsx("block", className)} role="img" aria-label={`${ups} up, ${downs} down`}>
      <rect x={0} y={mid} width={width} height={1} style={{ fill: "var(--color-line)" }} />
      {rows.map((r, i) => {
        if (r.change === 0) return null;
        const l = len(r.volume);
        const x = i * pitch;
        return r.change > 0 ? (
          <rect key={i} x={x} y={mid - l} width={sw} height={l} fill={COLORS.up} fillOpacity={0.75} />
        ) : (
          <rect key={i} x={x} y={mid + 1} width={sw} height={l} fill={COLORS.down} fillOpacity={0.75} />
        );
      })}
    </svg>
  );
}

const ZONE_KEYS = ["extreme_fear", "fear", "neutral", "greed", "extreme_greed"] as const;
const ZONE_FILL = [
  "var(--color-down)",
  "var(--color-warn)",
  "var(--color-ink-4)",
  "color-mix(in oklab, var(--color-up) 60%, transparent)",
  "var(--color-up)",
] as const;

/**
 * Fear and greed zone meter: 5 zones at 0.35 alpha; the zone named by
 * CoinGecko's `zoneKey` (never derived from the value) is at full strength.
 * A 2px ink marker taller than the track sits at the value (0..100). Tracks
 * 8px and taller (the deck) keep 2px gaps between zones; thinner tracks (the
 * 48x4 status-bar meter) draw the zones abutting as one continuous bar, so
 * they never read as a dashed line.
 */
export function ZoneMeter({
  value,
  zoneKey,
  width = 180,
  height = 10,
  className,
}: {
  value: number | null | undefined;
  zoneKey?: string | null;
  width?: number | string;
  height?: number;
  className?: string;
}) {
  if (value == null || !Number.isFinite(value)) return null;
  const key = (zoneKey ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const active = ZONE_KEYS.indexOf(key as (typeof ZONE_KEYS)[number]);
  const pos = clamp01(value / 100) * 100;
  const r = Math.min(3, height / 2);
  const gap = height >= 8 ? 2 : 0;
  return (
    <div className={clsx("relative shrink-0", className)} style={{ width, height: height + 6, paddingBlock: 3 }} role="img" aria-label={`Fear and greed ${Math.round(value)} of 100`}>
      <div className="flex h-full overflow-hidden" style={{ gap, borderRadius: r }}>
        {ZONE_FILL.map((fill, i) => (
          <div key={i} className="flex-1" style={{ background: fill, opacity: i === active ? 1 : 0.35 }} />
        ))}
      </div>
      <div className="absolute inset-y-0 w-[2px] -translate-x-1/2 rounded-[1px] bg-ink" style={{ left: `clamp(1px, ${pos}%, calc(100% - 1px))` }} />
    </div>
  );
}

/* ------------------------------------------------------------------ Text marks */

/** Signed percentage, coloured by direction ("+6.1%", "−3.2%"). Null renders nothing. Kept for v3 callers; renders Signed. */
export function Delta({ value, digits = 1, className, suffix }: { value: number | null | undefined; digits?: number; className?: string; suffix?: ReactNode }) {
  return <Signed value={value} digits={digits} className={className} suffix={suffix} />;
}

/**
 * A label with a solid underline that explains itself on hover (after 250ms)
 * or focus (at once), in a glass tooltip. Out of layout while closed, so a
 * hidden tip near an edge never widens the page. Values never carry tips.
 */
export function Term({
  children,
  tip,
  className,
  align = "left",
  side = "bottom",
  underline = true,
}: {
  children: ReactNode;
  tip: ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  /** Open above the label (for rows near the bottom of a pane) */
  side?: "top" | "bottom";
  /** Solid underline on the label; off for chips that already read as interactive */
  underline?: boolean;
}) {
  return (
    <span tabIndex={0} className={clsx("term", className)}>
      <span className={underline ? "term-label" : undefined}>{children}</span>
      <span role="tooltip" className="term-tip glass" data-side={side} data-align={align}>
        {tip}
      </span>
    </span>
  );
}

/**
 * Rebuild a coarse price path from a pool's change windows (no extra API call).
 * Evenly spaced, so it misplaces time: prefer TrendingExtras.path (TimedPoint[])
 * drawn with Sparkline's true-time axis. Kept for existing callers.
 */
export function pathFromChanges(price: number | null, ch: { h24?: number | null; h6?: number | null; h1?: number | null; m30?: number | null; m15?: number | null; m5?: number | null }): number[] {
  if (!price || !(price > 0)) return [];
  const at = (c: number | null | undefined) => (c == null || !Number.isFinite(c) || c <= -100 ? null : price / (1 + c / 100));
  const pts = [at(ch.h24), at(ch.h6), at(ch.h1), at(ch.m30), at(ch.m15), at(ch.m5), price];
  return pts.filter((p): p is number => p != null);
}
