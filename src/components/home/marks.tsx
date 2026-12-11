import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { MINUS } from "@/components/ui/figure";
import type { TimedPoint } from "@/components/ui/viz";
import { COLORS } from "@/lib/theme";

/**
 * v4.1 "Refined" marks for the hub (docs/design-v4-refined.md 3, 4.3, 7.2).
 * Each one renders a foundation class from globals.css (`.legend`, `.ruler`,
 * `.scale`, `.segbar`, `.reg-l`, `.fig-cur`) with the data it is given, so
 * the look stays owned by the stylesheet. Pure functions with no hooks: safe
 * in server components and in the Markets client island alike. A missing
 * value draws nothing; nothing here invents a figure.
 */

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/* ---------------------------------------------------------------- D14 legend */

/** Engraved caps label (M2/M3 faces only). `win` is the mono window ("24h"); pass nodes for lens variants. */
export function Legend({ children, win, className }: { children: ReactNode; win?: ReactNode; className?: string }) {
  return (
    <span className={clsx("legend", className)}>
      {children}
      {typeof win === "string" ? <span className="win">{win}</span> : win}
    </span>
  );
}

/* ---------------------------------------------------------------- D7 ruler */

export type RulerZone = { color?: string; on?: boolean };

/**
 * Graduated meter with a needle (Fear and greed only on the hub). Ticks are an
 * SVG with non-scaling strokes; zones abut, so the strip never reads as dashed.
 * The active zone comes from the source's key, never from the value.
 */
export function Ruler({
  value,
  min = 0,
  max = 100,
  majors = [0, 25, 50, 75, 100],
  minorStep = 5,
  zones,
  ends,
  width = 181,
  cut = "var(--color-raised)",
  ariaLabel,
  className,
  zonesClassName,
  labelsClassName,
}: {
  value: number;
  min?: number;
  max?: number;
  majors?: number[];
  minorStep?: number;
  zones?: RulerZone[];
  /** Labels at the two ends, e.g. ["0", "100"] */
  ends?: [ReactNode, ReactNode];
  width?: number;
  /** The needle's cut-out colour: the surface the ruler sits on */
  cut?: string;
  ariaLabel: string;
  className?: string;
  zonesClassName?: string;
  labelsClassName?: string;
}) {
  const span = max - min || 1;
  const at = (v: number) => clamp01((v - min) / span) * 100;
  const v = at(value);
  const minors: number[] = [];
  for (let x = min; x <= max + 1e-9; x += minorStep) if (!majors.some((m) => Math.abs(m - x) < 1e-9)) minors.push(x);
  return (
    <div className={clsx("ruler", className)} style={{ "--v": v.toFixed(2), "--ruler-w": `${width}px`, "--ruler-cut": cut } as CSSProperties} role="img" aria-label={ariaLabel}>
      <div className="ruler-scale">
        <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden>
          {minors.map((x) => (
            <line key={`n${x}`} className="min" x1={at(x)} x2={at(x)} y1={7} y2={12} />
          ))}
          {majors.map((x) => (
            <line key={`j${x}`} className="maj" x1={at(x)} x2={at(x)} y1={3} y2={12} />
          ))}
          <line className="base" x1={0} x2={100} y1={11.5} y2={11.5} />
        </svg>
        <i className="ruler-needle" aria-hidden />
      </div>
      {zones?.length ? (
        <span className={clsx("ruler-zones", zonesClassName)} aria-hidden>
          {zones.map((z, i) => (
            <i key={i} style={z.color ? ({ "--z": z.color } as CSSProperties) : undefined} data-on={z.on ? "" : undefined} />
          ))}
        </span>
      ) : null}
      {ends ? (
        <div className={clsx("ruler-labels ends", labelsClassName)} aria-hidden>
          <b>{ends[0]}</b>
          <b>{ends[1]}</b>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- D8 scale bar */

/** Row meter with quarter graduations. Widths are 4n + 1 (65, 81, 97, 121) so the ticks land on whole pixels. */
export function ScaleBar({ p, width = 97, fill, ariaLabel, className }: { p: number; width?: 65 | 81 | 97 | 121; fill?: string; ariaLabel?: string; className?: string }) {
  return (
    <span
      className={clsx("scale", className)}
      style={{ "--p": clamp01(p).toFixed(4), "--scale-w": `${width}px`, ...(fill ? { "--fill": fill } : null) } as CSSProperties}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <i />
    </span>
  );
}

/* ---------------------------------------------------------------- D21 segmented share bar */

/** Up to 4 segments of different widths, brightest for the largest share. */
export function SegBar({
  segments,
  height = 8,
  ariaLabel,
  className,
}: {
  segments: { key: string; value: number; color: string }[];
  height?: number;
  ariaLabel: string;
  className?: string;
}) {
  const shown = segments.filter((s) => s.value > 0).slice(0, 4);
  if (!shown.length) return null;
  return (
    <span className={clsx("segbar", className)} style={{ "--seg-h": `${height}px` } as CSSProperties} role="img" aria-label={ariaLabel}>
      {shown.map((s) => (
        <i key={s.key} style={{ "--v": s.value, "--c": s.color } as CSSProperties} />
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- D11 L-corner note */

/** An honest failure or empty state, wording unchanged, inside L-corners. */
export function RegNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx("reg-l", className)}>
      <p>{children}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- 5.2 signed percentages */

/**
 * A signed percentage in one of the three strengths (5.2): `full` up/down,
 * `muted` for ordinary items, `none` to inherit. Zero after rounding is
 * "0.0%" in ink-3, never green. From 10,000% it is compact ("+24.2K%") with
 * the full value in the aria-label (4.3 rule 5).
 */
export function Pct({ value, digits = 1, tone = "full", className }: { value: number | null | undefined; digits?: number; tone?: "full" | "muted" | "none"; className?: string }) {
  if (!finite(value)) return null;
  const abs = Math.abs(value);
  const d = abs >= 100 ? 0 : digits;
  const zero = Number(abs.toFixed(d)) === 0;
  const sign = zero ? "" : value > 0 ? "+" : MINUS;
  const full = `${abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
  const compact = abs >= 10_000;
  const body = compact ? `${(abs / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}K%` : full;
  const color =
    tone === "none" ? undefined : zero ? "text-ink-3" : tone === "muted" ? (value > 0 ? "text-up-mute" : "text-down-mute") : value > 0 ? "text-up" : "text-down";
  return (
    <span className={clsx("num whitespace-nowrap", color, className)} aria-label={compact ? `${sign}${full}` : undefined}>
      {sign}
      {body}
    </span>
  );
}

/* ---------------------------------------------------------------- 4.3 hero dollars */

/** A 32px+ dollar figure with the currency sign and cents raised and smaller, commas dimmed (4.3 rule 1). */
export function HeroUsd({ value, className }: { value: number | null | undefined; className?: string }) {
  if (!finite(value)) return null;
  const abs = Math.abs(value);
  const text = abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dot = text.lastIndexOf(".");
  const whole = text.slice(0, dot).split(",");
  return (
    <span className={clsx("num whitespace-nowrap", className)} role="img" aria-label={`${value < 0 ? MINUS : ""}$${text}`}>
      {value < 0 ? MINUS : ""}
      <span className="fig-cur">$</span>
      {whole.map((g, i) => (
        <span key={i}>
          {i ? <span className="fig-sep">,</span> : null}
          {g}
        </span>
      ))}
      <span className="fig-cents">{text.slice(dot)}</span>
    </span>
  );
}

/* ---------------------------------------------------------------- 7.2 line */

function shapeId(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * A price line in the 7.2 kit: `fade` (the stroke rises from 28% at the old
 * end to full by 35%), `area` "tone" (20% to 4%) or "ink" (10% to 2%) or
 * none, `stroke` width, `color`, and `minPoints` below which nothing is drawn
 * (no crude three-segment lines). Timed points are placed by true time and
 * break across gaps longer than `gapHours`, never bridged or dashed.
 */
export function Line({
  points,
  domainHours,
  gapHours = 2,
  minPoints = 2,
  width = 96,
  height = 28,
  fluid = false,
  fade = true,
  area = "tone",
  stroke = 1.5,
  color,
  className,
}: {
  points: TimedPoint[] | number[];
  domainHours?: number;
  gapHours?: number;
  minPoints?: number;
  width?: number;
  height?: number;
  fluid?: boolean;
  fade?: boolean;
  area?: "tone" | "ink" | false;
  stroke?: number;
  color?: string;
  className?: string;
}) {
  const raw: { t: number | null; v: number }[] =
    points.length && typeof points[0] === "object"
      ? (points as TimedPoint[]).map((p) => ({ t: p?.hoursAgo ?? null, v: p?.price ?? NaN }))
      : (points as number[]).map((v) => ({ t: null, v }));
  const timed = raw.length > 0 && raw.every((p) => p.t != null && Number.isFinite(p.t) && p.t >= 0);
  let clean = raw.filter((p) => Number.isFinite(p.v) && p.v > 0);
  if (timed) {
    const byT = new Map<number, { t: number | null; v: number }>();
    for (const p of [...clean].sort((a, b) => b.t! - a.t!)) byT.set(p.t!, p);
    clean = [...byT.values()];
  }
  if (clean.length < Math.max(2, minPoints)) return null;
  const vals = clean.map((p) => p.v);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || hi * 0.01 || 1;
  const pad = 2;
  const dir = vals[vals.length - 1] - vals[0];
  const c = color ?? (dir > 0 ? COLORS.up : dir < 0 ? COLORS.down : COLORS.ink2);
  const axis = timed ? Math.max(domainHours ?? 0, clean[0].t!, 1e-6) : clean.length - 1;
  const xy = clean.map((p, i) => {
    const x = timed ? (1 - Math.min(p.t!, axis) / axis) * width : (i / axis) * width;
    const y = pad + (1 - (p.v - lo) / span) * (height - pad * 2);
    return [x, y] as const;
  });
  const runs: (typeof xy)[number][][] = [[xy[0]]];
  for (let i = 1; i < xy.length; i++) {
    if (timed && clean[i - 1].t! - clean[i].t! > gapHours) runs.push([xy[i]]);
    else runs[runs.length - 1].push(xy[i]);
  }
  const f = (n: number) => n.toFixed(1);
  const drawable = runs.filter((r) => r.length >= 2);
  const seg = (r: (typeof xy)[number][]) => r.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ");
  const line = drawable.map(seg).join(" ");
  if (!line) return null;
  const withArea = area && clean.length >= 6;
  const areaPath = withArea ? drawable.map((r) => `${seg(r)} L${f(r[r.length - 1][0])},${height} L${f(r[0][0])},${height} Z`).join(" ") : "";
  const id = `ln${shapeId(line + c + width + height + String(area) + String(fade))}`;
  return (
    <svg
      width={fluid ? "100%" : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fluid ? "none" : undefined}
      className={clsx("block overflow-visible", className)}
      style={{ color: c }}
      aria-hidden
    >
      <defs>
        {withArea ? (
          <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>
            <stop offset="0" stopColor="currentColor" stopOpacity={area === "ink" ? 0.1 : 0.2} />
            <stop offset="1" stopColor="currentColor" stopOpacity={area === "ink" ? 0.02 : 0.04} />
          </linearGradient>
        ) : null}
        {fade ? (
          <linearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="0.35" stopColor="currentColor" stopOpacity="1" />
          </linearGradient>
        ) : null}
      </defs>
      {areaPath ? <path d={areaPath} fill={`url(#${id}f)`} /> : null}
      <path
        d={line}
        fill="none"
        stroke={fade ? `url(#${id}s)` : "currentColor"}
        strokeWidth={stroke}
        strokeLinejoin="round"
        strokeLinecap="butt"
        style={{ vectorEffect: "non-scaling-stroke" }}
      />
    </svg>
  );
}

/* ---------------------------------------------------------------- stroke field with a visible baseline */

/**
 * One stroke per item, sorted by change: gainers rise from the centre line in
 * up, losers hang below it in down, longer for more volume (log). The centre
 * baseline is 1px ink-4 (the visibility floor), never a faint alpha line.
 */
export function Strokes({ items, width, height, className }: { items: { change: number | null; volume: number | null }[]; width: number; height: number; className?: string }) {
  const rows = items.filter((it): it is { change: number; volume: number | null } => finite(it.change)).sort((a, b) => b.change - a.change);
  if (!rows.length) return null;
  const maxVol = Math.max(0, ...rows.map((r) => (finite(r.volume) ? r.volume : 0)));
  const pitch = Math.min(5, width / rows.length);
  const sw = Math.max(1, Math.min(3, pitch * 0.6));
  const mid = Math.floor((height - 1) / 2);
  const H = Math.min(mid, height - mid - 1);
  const len = (vol: number | null) => {
    const r = maxVol > 0 && finite(vol) && vol > 0 ? Math.log10(1 + vol) / Math.log10(1 + maxVol) : 0;
    return Math.min(H, 5 + r * Math.max(0, H - 5));
  };
  const ups = rows.filter((r) => r.change > 0).length;
  const downs = rows.filter((r) => r.change < 0).length;
  const used = rows.length * pitch;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={clsx("block", className)} role="img" aria-label={`${ups} up, ${downs} down`}>
      <rect x={0} y={mid} width={Math.min(width, used + 4)} height={1} fill={COLORS.ink4} />
      {rows.map((r, i) => {
        if (r.change === 0) return null;
        const l = len(r.volume);
        const x = i * pitch;
        return r.change > 0 ? (
          <rect key={i} x={x} y={mid - l} width={sw} height={l} fill={COLORS.up} fillOpacity={0.8} />
        ) : (
          <rect key={i} x={x} y={mid + 1} width={sw} height={l} fill={COLORS.down} fillOpacity={0.8} />
        );
      })}
    </svg>
  );
}
