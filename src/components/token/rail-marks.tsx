import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";

/**
 * Data marks the token shell draws with the v4.1 foundation classes (spec
 * D7, D8, D11): the Top 10 ruler, scale bars and the L-cornered note. Server
 * components with no hooks, so the identity pairs, the rail and the tables
 * render them on the server. Every mark meets the visibility floor (ink-4 or
 * brighter) through the foundation CSS; a missing value draws nothing.
 */

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

/**
 * D7 ruler: a graduated 0-to-max scale with a needle, crisp SVG ticks (majors
 * ink-3 1x9, minors ink-4 1x5, ink-4 baseline). Used once on the token page:
 * Top 10 concentration in the identity bar, no zones and no labels, the
 * needle cut out in the instrument's raised face.
 */
export function Ruler({
  value,
  max = 100,
  majors = [0, 25, 50, 75, 100],
  minorStep = 5,
  width = 121,
  cut = "raised",
  ariaLabel,
  className,
}: {
  value: number;
  max?: number;
  majors?: number[];
  minorStep?: number;
  width?: number;
  cut?: "raised" | "pane" | "well";
  ariaLabel: string;
  className?: string;
}) {
  if (!Number.isFinite(value) || !(max > 0)) return null;
  const v = clamp01(value / max) * 100;
  const at = (x: number) => (x / max) * 100;
  const minors: number[] = [];
  for (let x = 0; x <= max + 1e-9; x += minorStep) if (!majors.some((m) => Math.abs(m - x) < 1e-9)) minors.push(x);
  return (
    <div
      className={clsx("ruler", className)}
      style={{ "--v": v, "--ruler-w": `${width}px`, "--ruler-cut": `var(--color-${cut})` } as CSSProperties}
      role="img"
      aria-label={ariaLabel}
    >
      <div className="ruler-scale">
        <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden>
          {minors.map((x) => (
            <line key={`n${x}`} className="min" x1={at(x)} x2={at(x)} y1={7} y2={12} />
          ))}
          {majors.map((x) => (
            <line key={`m${x}`} className="maj" x1={at(x)} x2={at(x)} y1={3} y2={12} />
          ))}
          <line className="base" x1={0} x2={100} y1={11.5} y2={11.5} />
        </svg>
        <i className="ruler-needle" aria-hidden />
      </div>
    </div>
  );
}

/**
 * D8 scale bar: an ink-4 baseline with quarter ticks and a 3px fill scaled by
 * value / max. Widths are 4n + 1 px so the quarter ticks land on whole
 * pixels; pass a CSS length (for example "100%") to fill the parent instead.
 */
export function ScaleBar({
  value,
  max,
  width = 97,
  fill,
  ariaLabel,
  className,
}: {
  value: number;
  max: number;
  width?: number | string;
  /** Any CSS colour; the default fill is ink-2 */
  fill?: string;
  ariaLabel?: string;
  className?: string;
}) {
  if (!Number.isFinite(value) || !(max > 0)) return null;
  const p = clamp01(value / max);
  return (
    <span
      className={clsx("scale", className)}
      style={{ "--scale-w": typeof width === "number" ? `${width}px` : width, "--p": p, "--fill": fill } as CSSProperties}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <i />
    </span>
  );
}

/** D11 L-cornered note for an honest failure or an empty state. The wording is passed in unchanged. */
export function RegNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx("reg-l", className)}>
      <p>{children}</p>
    </div>
  );
}

/** Fill colours for scale bars that carry a risk tone. Ink-3 when nothing is flagged. */
export const SCALE_TONE = {
  down: "var(--color-down)",
  warn: "var(--color-warn)",
  up: "var(--color-up)",
  ink: "var(--color-ink-3)",
} as const;
