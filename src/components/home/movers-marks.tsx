import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { MINUS } from "@/components/ui/figure";
import { dayTicks, scaleMaxLabel, scalePos, scaleTicks, type LaneScale } from "@/lib/analysis/movers";

/**
 * The movers band's data marks (design-v4-refined D7, D8, D9, D15, D19c, 7.2,
 * 7.3), drawn on the foundation's classes (.ruler, .scale, .days,
 * .idx-plate, .chg-chip, .sparkwell, .end-flag, .fig-pct). Server-safe: no
 * hooks, no client code. Every mark comes from figures the band already
 * loaded; a missing value draws nothing. Marks are never darker than ink-4,
 * no tick is under 5px, nothing is dashed or dotted.
 */

type Tone = "up" | "down" | "neutral";

const TONE_VAR: Record<Tone, string> = { up: "var(--color-up)", down: "var(--color-down)", neutral: "var(--color-ink-2)" };
const MUTE_VAR: Record<Tone, string> = { up: "var(--color-up-mute)", down: "var(--color-down-mute)", neutral: "var(--color-ink-2)" };

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** Rounds like Signed: one decimal under 100, none from 100. */
function pctParts(v: number): { sign: string; body: string; zero: boolean; full: string } {
  const abs = Math.abs(v);
  const d = abs >= 100 ? 0 : 1;
  const zero = Number(abs.toFixed(d)) === 0;
  const sign = zero ? "" : v > 0 ? "+" : MINUS;
  const full = abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  // Compact from 10,000% (spec 4.3 rule 5); the full value stays in the aria-label.
  const body = abs >= 10_000 ? `${(abs / 1000).toFixed(1).replace(/\.0$/, "")}K` : full;
  return { sign, body, zero, full: `${sign}${full}%` };
}

/** Direction of a value, zero after rounding is neutral (never green). */
export function toneOfPct(v: number | null | undefined): Tone {
  if (!finite(v)) return "neutral";
  return pctParts(v).zero ? "neutral" : v > 0 ? "up" : "down";
}

/** Muted direction class for ordinary items (#02 down, majors footer): text-up-mute, text-down-mute, or ink-3 for zero. */
export function muteTone(v: number | null | undefined): string {
  const t = toneOfPct(v);
  return t === "up" ? "text-up-mute" : t === "down" ? "text-down-mute" : "text-ink-3";
}

/* ---------- #01 figure ---------- */

/** The #01 24h figure: full tone, the % at 0.6em (.fig-pct), compact from 10,000%. */
export function MoveFigure({ v, className }: { v: number | null | undefined; className?: string }) {
  if (!finite(v)) return null;
  const p = pctParts(v);
  const tone = p.zero ? "text-ink-3" : v > 0 ? "text-up" : "text-down";
  const compact = Math.abs(v) >= 10_000;
  return (
    <span className={clsx("num whitespace-nowrap", tone, className)} {...(compact ? { role: "img", "aria-label": p.full } : {})}>
      {p.sign}
      {p.body}
      <span className="fig-pct">%</span>
    </span>
  );
}

/* ---------- D15 index plate ---------- */

export function IdxPlate({ n, on = false, className }: { n: number; on?: boolean; className?: string }) {
  return (
    <span className={clsx("idx-plate", className)} data-on={on ? "" : undefined} aria-hidden>
      {String(n).padStart(2, "0")}
    </span>
  );
}

/* ---------- D19c change figure ---------- */

/**
 * "7d +112.3%": the window in plain grey text, then the figure, coloured by its own direction. No fill and no
 * rounded chip (colour sits on the figure only). Renders nothing for null.
 */
export function ChangeChip({ value, label = "7d", words = "over 7 days" }: { value: number | null; label?: string; words?: string }) {
  if (!finite(value)) return null;
  const p = pctParts(value);
  const tone = p.zero ? "text-ink-2" : value > 0 ? "text-up-mute" : "text-down-mute";
  const said = p.zero ? `Little changed ${words}` : `${value > 0 ? "Up" : "Down"} ${p.full.replace(/^[+−]/, "")} ${words}`;
  return (
    <span className="inline-flex items-baseline gap-1.5 text-[13px] leading-[18px] whitespace-nowrap" role="img" aria-label={said}>
      <span className="text-ink-3">{label}</span>
      <span className={clsx("num text-[15px] leading-5", tone)}>
        {p.sign}
        {p.body}%
      </span>
    </span>
  );
}

/* ---------- D7 lane ruler ---------- */

/**
 * The lane scale: a fluid ruler, the needle at #01 and a muted mark at each
 * of #02 to #06, "0%" and the scale's end at the ends, and a visible "log
 * scale" caption when the scale is logarithmic. `dir` signs the end label.
 */
export function LaneRuler({ scale, top, others, dir, label }: { scale: LaneScale; top: number; others: number[]; dir: 1 | -1; label: string }) {
  const { majors, minors } = scaleTicks(scale);
  const tone: Tone = dir > 0 ? "up" : "down";
  return (
    <div className="ruler fluid" style={{ "--v": scalePos(top, scale) } as CSSProperties} role="img" aria-label={label}>
      <div className="ruler-scale">
        <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden>
          {minors.map((x) => (
            <line key={`n${x}`} className="min" x1={x} x2={x} y1={7} y2={12} />
          ))}
          {majors.map((x) => (
            <line key={`j${x}`} className="maj" x1={x} x2={x} y1={3} y2={12} />
          ))}
          <line className="base" x1={0} x2={100} y1={11.5} y2={11.5} />
        </svg>
        {others.map((v, i) => (
          <i key={i} className="ruler-mark" style={{ "--at": scalePos(v, scale), "--mark": MUTE_VAR[tone] } as CSSProperties} aria-hidden />
        ))}
        <i className="ruler-needle" aria-hidden />
      </div>
      <div className="ruler-labels ends" aria-hidden>
        <b>0%</b>
        <span>
          {scale.log ? <span className="ruler-caption">log scale</span> : null}
          <b>
            {dir > 0 ? "+" : MINUS}
            {scaleMaxLabel(scale)}
          </b>
        </span>
      </div>
    </div>
  );
}

/* ---------- D8 scale bar ---------- */

/** A row meter with quarter graduations. Width is 4n + 1 so the ticks land on whole pixels. */
export function ScaleBar({ p, width = 97, tone, label, className }: { p: number; width?: 65 | 81 | 97 | 121; tone: Tone; label: string; className?: string }) {
  const share = Math.min(1, Math.max(0, p));
  return (
    <span
      className={clsx("scale", className)}
      style={{ "--scale-w": `${width}px`, "--p": share, "--fill": MUTE_VAR[tone] } as CSSProperties}
      role="img"
      aria-label={label}
    >
      <i aria-hidden />
    </span>
  );
}

/* ---------- 7.2 / 7.3 seven-day line ---------- */

function shapeId(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * An hourly 7-day line, oldest first (design-v4-refined 7.2): the stroke
 * fades in from the left (`fade`), an area in the line's tone (20% to 4%) or
 * in ink (10% to 2%), day graduations under it from 150 points (D9), and an
 * end flag in its own gutter carrying the last price (7.3). Fewer than
 * `minPoints` points draw nothing but keep the height, so cards never jump.
 */
export function Line7d({
  points,
  height,
  tone = "neutral",
  area = false,
  fade = true,
  days = false,
  flag,
  minPoints = 12,
  stroke = 1.5,
  className,
}: {
  points: number[];
  height: number;
  tone?: Tone;
  area?: "tone" | "ink" | false;
  fade?: boolean;
  days?: boolean;
  flag?: ReactNode;
  minPoints?: number;
  stroke?: number;
  className?: string;
}) {
  const vals = points.filter((v) => Number.isFinite(v) && v > 0);
  const ticks = days ? dayTicks(vals.length) : [];
  if (vals.length < Math.max(2, minPoints)) {
    return <span className={clsx("block", className)} style={{ height: height + (days ? 11 : 0) }} aria-hidden />;
  }
  const W = 300;
  const pad = 2;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || max * 0.01 || 1;
  const n = vals.length;
  const xy = vals.map((v, i) => [(i / (n - 1)) * W, pad + (1 - (v - min) / span) * (height - pad * 2)] as const);
  const f = (v: number) => v.toFixed(1);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ");
  const areaPath = area ? `${line} L${f(W)},${height} L0,${height} Z` : "";
  const id = `mv${shapeId(line + tone + height + String(area))}`;
  const lastY = xy[n - 1][1];
  const svg = (
    <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block overflow-visible" style={{ color: TONE_VAR[tone] }} aria-hidden>
      <defs>
        {area ? (
          // userSpaceOnUse so a flat line (a zero-height box) still renders
          <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>
            <stop offset="0" stopColor="currentColor" stopOpacity={area === "ink" ? 0.1 : 0.2} />
            <stop offset="1" stopColor="currentColor" stopOpacity={area === "ink" ? 0.02 : 0.04} />
          </linearGradient>
        ) : null}
        {fade ? (
          <linearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="0.35" stopColor="currentColor" stopOpacity="1" />
          </linearGradient>
        ) : null}
      </defs>
      {area ? <path d={areaPath} fill={`url(#${id}f)`} /> : null}
      <path
        d={line}
        fill="none"
        stroke={fade ? `url(#${id}s)` : "currentColor"}
        strokeWidth={stroke}
        strokeLinejoin="round"
        strokeLinecap="butt"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
  const plot = (
    <span className="block min-w-0">
      {svg}
      {ticks.length ? (
        <span className="days" aria-hidden>
          {ticks.map((i) => (
            <i key={i} style={{ left: `calc((100% - 1px) * ${(i / (n - 1)).toFixed(4)})` }} />
          ))}
        </span>
      ) : null}
    </span>
  );
  if (!flag) return <span className={clsx("block", className)}>{plot}</span>;
  return (
    <span className={clsx("sparkwell", className)} style={{ "--y": `${lastY.toFixed(1)}px`, "--flag-tone": TONE_VAR[tone] } as CSSProperties}>
      {plot}
      <span className="end-flag">{flag}</span>
    </span>
  );
}
