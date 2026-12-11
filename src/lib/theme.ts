/**
 * Scope v4.1 palette for code that cannot read CSS (canvas, SVG attributes).
 * The same values live as tokens in src/app/globals.css (@theme); this file
 * is the single source for every hex value outside the stylesheet.
 * See docs/design-v4-refined.md 2.1, 5.3 and 7.1.
 */

export const COLORS = {
  bg: "#09090a", well: "#0c0c0e", pane: "#111113", seat: "#141417", raised: "#17171a", lift: "#1d1d21", hover: "#1c1c20",
  inkHi: "#f7f5f1", ink: "#e2ded7", ink2: "#a39e96", ink3: "#85807a", inkQuiet: "#6b6761", ink4: "#5d5953",
  accent: "#efebe4", up: "#3dbf7f", down: "#ec5b56", warn: "#f2873b",
  upMute: "#5fb085", downMute: "#cf6f69",
  cat: { liquidity: "#7ab8f5", flow: "#e88db6", attention: "#ab9ff5", risk: "#ec5b56", market: "#949aa6" },
  /* Monochrome ramp for share bars, brightest first. The faintest step stays at the
     visibility floor (about ink-4 on a raised face, spec 2.3). */
  ramp: ["rgba(226,222,215,0.92)", "rgba(226,222,215,0.60)", "rgba(226,222,215,0.42)", "rgba(226,222,215,0.30)"],
} as const;

export const CHART = {
  up: "#3dbf7f", down: "#ec5b56",
  upArea: "rgba(61,191,127,0.20)", upAreaEnd: "rgba(61,191,127,0.04)",     // fills never reach zero (Mercury)
  downArea: "rgba(236,91,86,0.20)", downAreaEnd: "rgba(236,91,86,0.04)",
  baseUpTop: "rgba(61,191,127,0.18)", baseUpBottom: "rgba(61,191,127,0.035)",
  baseDownTop: "rgba(236,91,86,0.035)", baseDownBottom: "rgba(236,91,86,0.18)",
  inkArea: "rgba(226,222,215,0.10)", inkAreaEnd: "rgba(226,222,215,0.02)",
  areaEnd: "rgba(0,0,0,0)",                                                 // deprecated, kept for callers not yet migrated
  upVol: "rgba(61,191,127,0.30)", downVol: "rgba(236,91,86,0.30)",          // quiet volume (Robinhood Legend)
  text: "#85807a", grid: "rgba(255,255,255,0.045)",
  crossV: "rgba(226,222,215,0.30)", crossH: "rgba(226,222,215,0.16)", labelBg: "#1d1d21",
  ref: "rgba(226,222,215,0.16)", level: "rgba(226,222,215,0.30)", levelText: "#a39e96",
  separator: "rgba(255,255,255,0.065)",
} as const;

/* Board and bag-board heat (spec 5.3): a continuous mix on a fixed cap per window,
   so colours compare honestly across windows and neighbours never share one bin. */
export const HEAT_STEPS = { "1h": [1, 3, 6, 12], "24h": [3, 8, 15, 30] } as const; // kept for compatibility; [0] sets the flat band
export const HEAT_MIX = [6, 11, 16, 22, 28] as const;                               // kept for compatibility
export const HEAT_CAP = { "1h": 12, "24h": 30 } as const;                           // |% change| at which the mix reaches its maximum

/** The scale in one sentence, for the Board readout tooltip. */
export const HEAT_SCALE_NOTE = "Colour strength grows with the size of the move and is full at ±30% (24h) or ±12% (1h).";

export function heatFill(change: number | null, w: "1h" | "24h"): string {
  if (change == null || !Number.isFinite(change)) return "var(--color-pane)";              // no data: neutral, no text
  const a = Math.abs(change);
  if (a < HEAT_STEPS[w][0] / 2) return "color-mix(in oklab, white 3%, var(--color-pane))";   // flat
  const mix = Math.round(6 + 22 * Math.sqrt(Math.min(1, a / HEAT_CAP[w])));                  // 6..28, same ceiling as v4
  const tone = change > 0 ? "var(--color-up)" : "var(--color-down)";
  return `color-mix(in oklab, ${tone} ${mix}%, var(--color-pane))`;
}
