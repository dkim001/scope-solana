import clsx from "clsx";
import type { ReactNode } from "react";
import { fmtPrice } from "@/lib/format";

/**
 * Big figures (docs/design-v4.md 5.2). Server-safe: no hooks.
 *
 * Rules: Switzer through `num` (its figures are tabular by default, and
 * font-variant-numeric keeps them so if the face changes), weight
 * --num-wght below 28px and the lighter --num-hero-wght from 28px (the num-*
 * utilities carry this), dimmed fraction and `$0.0` lead on
 * hero figures only, a real <sub> zero count for micro-prices, signs `+` and
 * U+2212. A missing value renders nothing, never a placeholder.
 */

export type FigureSize = 13 | 14 | 15 | 17 | 22 | 28 | 32 | 40 | 48;

/** Literal class names so Tailwind generates every size utility. */
const NUM: Record<FigureSize, string> = {
  13: "num-13",
  14: "num-14",
  15: "num-15",
  17: "num-17",
  22: "num-22",
  28: "num-28",
  32: "num-32",
  40: "num-40",
  48: "num-48",
};

export const MINUS = "−";

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** Splits a compact USD value into sign, number and unit: −, "187.6", "M". */
export function compactParts(v: number): { sign: string; num: string; unit: string } {
  const sign = v < 0 ? MINUS : "";
  let abs = Math.abs(v);
  if (abs < 1000) {
    if (abs >= 1) return { sign, num: String(Math.round(abs)), unit: "" };
    if (abs === 0) return { sign: "", num: "0", unit: "" };
    if (abs >= 0.01) return { sign, num: abs.toFixed(2), unit: "" };
    return { sign, num: abs.toPrecision(2), unit: "" };
  }
  const units = ["K", "M", "B", "T"] as const;
  let i = 0;
  abs /= 1000;
  for (;;) {
    const digits = abs < 10 ? 2 : abs < 100 ? 1 : i === 0 ? 0 : 1;
    let s = abs.toFixed(digits);
    // Rounding can carry into the next unit (999.96K -> 1000.0K -> 1M).
    if (Number(s) >= 1000 && i < units.length - 1) {
      abs /= 1000;
      i += 1;
      continue;
    }
    if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return { sign, num: s, unit: units[i] };
  }
}

/** "$187.6M", "$1.92B", "$412K", "$3.21T". Empty string when not finite. */
export function fmtCompactUsd(v: number | null | undefined): string {
  if (!finite(v)) return "";
  const { sign, num, unit } = compactParts(v);
  return `${sign}$${num}${unit}`;
}

/** Full dollar string for aria-labels: "$187,620,000", "$75,418.32". */
function fullUsd(v: number, cents = false): string {
  const abs = Math.abs(v);
  const s = abs.toLocaleString("en-US", {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : abs < 1 ? 6 : 0,
  });
  return `${v < 0 ? MINUS : ""}$${s}`;
}

/** Chart axis labels. Never uses unicode subscripts: canvas text can't rely on them. */
export function fmtAxisPrice(v: number, unit: "mc" | "price"): string {
  if (!Number.isFinite(v)) return "";
  if (unit === "mc") return fmtCompactUsd(v);                       // "$187.6M", "$1.92B", "$412K"
  if (v >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v >= 0.01) return "$" + v.toFixed(4);
  const decimals = Math.min(12, -Math.floor(Math.log10(v)) + 2);    // 3 significant figures, zeros written out
  return "$" + v.toFixed(decimals);                                  // 2.13e-6 -> "$0.00000213"
}

/**
 * Parts of a micro-price below $0.001: `$0.0` lead, the zero count after
 * "0." and up to `sig` significant digits (rounded, trailing zeros trimmed).
 * 0.000002128 -> { lead: "$0.0", zeros: 5, digits: "2128" }. Null otherwise.
 */
export function priceParts(v: number | null | undefined, sig = 4): { lead: string; zeros: number; digits: string } | null {
  if (!finite(v) || v <= 0 || v >= 0.001) return null;
  const [mantissa, exp] = v.toExponential(Math.max(0, sig - 1)).split("e");
  const zeros = -Number(exp) - 1;
  if (zeros < 2) return null; // rounded up to >= 0.001
  const digits = mantissa.replace(".", "").replace(/0+$/, "") || "0";
  return { lead: "$0.0", zeros, digits };
}

/** Compact USD with a shrunk unit: <Figure value={187_620_000} size={40} hero /> -> $187.6M */
export function Figure({
  value,
  size,
  hero = false,
  className,
}: {
  value: number | null | undefined;
  size: FigureSize;
  hero?: boolean;
  className?: string;
}) {
  if (!finite(value)) return null;
  const { sign, num, unit } = compactParts(value);
  const big = hero || size >= 22;
  return (
    <span className={clsx("num whitespace-nowrap", NUM[size], hero && "text-ink-hi", className)} role="img" aria-label={fullUsd(value)}>
      {sign}${num}
      {unit ? big ? <span className="fig-unit">{unit}</span> : unit : null}
    </span>
  );
}

/** Full USD; the fraction is dimmed on hero figures: $75,418<span class="fig-frac">.32</span> */
export function Money({
  value,
  size,
  hero = false,
  cents = true,
  className,
}: {
  value: number | null | undefined;
  size: FigureSize;
  hero?: boolean;
  /** Show cents (default). Off rounds to whole dollars. */
  cents?: boolean;
  className?: string;
}) {
  if (!finite(value)) return null;
  const abs = Math.abs(value);
  const text = abs.toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  const dot = text.lastIndexOf(".");
  const whole = dot >= 0 ? text.slice(0, dot) : text;
  const frac = dot >= 0 ? text.slice(dot) : "";
  return (
    <span className={clsx("num whitespace-nowrap", NUM[size], hero && "text-ink-hi", className)} role="img" aria-label={fullUsd(value, cents)}>
      {value < 0 ? MINUS : ""}${whole}
      {frac ? hero ? <span className="fig-frac">{frac}</span> : frac : null}
    </span>
  );
}

/**
 * A token price. At $0.001 and up it uses the existing fmtPrice; below that it
 * writes `$0.0<sub>5</sub>2128` with a real <sub> and an aria-label holding
 * the full decimal. The `$0.0` lead is dimmed on hero figures only.
 */
export function Price({
  v,
  sig = 4,
  size = 14,
  hero = false,
  className,
}: {
  v: number | null | undefined;
  sig?: number;
  size?: FigureSize;
  hero?: boolean;
  className?: string;
}) {
  if (!finite(v)) return null;
  const cls = clsx("num whitespace-nowrap", NUM[size], hero && "text-ink-hi", className);
  const parts = priceParts(Math.abs(v), sig);
  if (!parts) return <span className={cls}>{fmtPrice(v)}</span>;
  const full = `${v < 0 ? MINUS : ""}$0.${"0".repeat(parts.zeros)}${parts.digits}`;
  return (
    <span className={cls} role="img" aria-label={full}>
      {v < 0 ? MINUS : ""}
      <span className={hero ? "fig-lead" : undefined}>{parts.lead}</span>
      <sub className="zsub">{parts.zeros}</sub>
      {parts.digits}
    </span>
  );
}

/**
 * A signed change: "+6.1%", "−0.57%" (U+2212), coloured by direction. Zero
 * (after rounding) renders "0.0%" in ink-3 and is never green. Null renders
 * nothing. Percent precision: `digits` decimals under 100, none from 100 up.
 * `kind` "usd" writes signed dollars ("−$1,432"), "compact" writes "+$212K".
 */
export function Signed({
  value,
  digits = 1,
  suffix,
  kind = "pct",
  colored = true,
  className,
}: {
  value: number | null | undefined;
  digits?: number;
  suffix?: ReactNode;
  kind?: "pct" | "usd" | "compact";
  /** Colour by direction (default). Off inherits the parent colour. */
  colored?: boolean;
  className?: string;
}) {
  if (!finite(value)) return null;
  const abs = Math.abs(value);
  let body: string;
  let zero: boolean;
  if (kind === "pct") {
    const d = abs >= 100 ? 0 : digits;
    body = abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
    zero = Number(abs.toFixed(d)) === 0;
    body += "%";
  } else if (kind === "usd") {
    const d = abs >= 100 ? 0 : 2;
    zero = Number(abs.toFixed(d)) === 0;
    body = "$" + abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  } else {
    zero = abs < 0.5;
    const p = compactParts(abs);
    body = zero ? "$0" : `$${p.num}${p.unit}`;
  }
  const sign = zero ? "" : value > 0 ? "+" : MINUS;
  const tone = !colored ? undefined : zero ? "text-ink-3" : value > 0 ? "text-up" : "text-down";
  return (
    <span className={clsx("num whitespace-nowrap", tone, className)}>
      {sign}
      {body}
      {suffix}
    </span>
  );
}
