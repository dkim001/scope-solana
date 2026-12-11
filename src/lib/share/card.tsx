import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";
import { fmtUsd, shortAddress } from "../format";
import { CHART, COLORS } from "../theme";
import { getLogoDataUri, type ShareData } from "./data";
import type { HeadlinePart, HeadlineTone } from "./headline";

/**
 * The share card, in the v4 "Desk" system: a terminal-style stat card, not a poster.
 * One renderer for the OG image (1200x630) and the download route (landscape,
 * or 1080x1080 square). Sizes are in card pixels at a 2x design scale; the card
 * is shown scaled down in previews, so no text goes below 26px (13px at 1x).
 *
 *   identity (rounded-square logo) + keyline stat strip
 *   the headline insight, colored where the headline marks it
 *   24h price panel (fills the space the headline leaves)
 *   plain "Scope" wordmark, UTC time, data sources
 */

export type CardFormat = "landscape" | "square";

export const CARD_SIZE: Record<CardFormat, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
};

// The card's faces come in two kits that register under the same role names (TEXT, DISPLAY, NUM, MONO),
// so the layout code never knows which one it got:
//
// 1. Switzer (the site's face since v5; Indian Type Foundry, ITF Free Font License), fetched at runtime
//    from Fontshare's CSS API as static TrueType instances (wght 500 and 600; satori reads neither
//    variable axes, woff2 nor OpenType features). Switzer's figures are tabular by default. The fetch
//    runs inside a `use cache` scope (cacheLife "max") and the result is memoized per process, so one
//    instance fetches the files once. Switzer is deliberately not bundled: Fontshare serves it, so the
//    repo never carries (redistributes) the ITF files.
// 2. The bundled fallback, used whenever Fontshare can't be reached (offline build, timeout, a changed
//    CSS format): static TTF instances of the Google Fonts variable releases, SIL OFL 1.1 (fonts/OFL-*.txt):
//      Inter 4.001 opsz 14 wght 500 (labels), Inter Display wght 500 and 600 (headline, name, wordmark),
//      Archivo 2.001 wght 500 wdth 102 and wght 600 wdth 106 (figures; tnum baked into the cmap).
//
// Geist Mono 1.701 wght 400 is bundled in both kits: addresses only.
// Literal paths (no variables) so output file tracing bundles the fallback fonts with the server functions.
const [textMedium, displayMedium, displaySemibold, numMedium, numSemibold, monoRegular] = await Promise.all([
  readFile(join(process.cwd(), "src/lib/share/fonts/Inter-Medium.ttf")),
  readFile(join(process.cwd(), "src/lib/share/fonts/InterDisplay-Medium.ttf")),
  readFile(join(process.cwd(), "src/lib/share/fonts/InterDisplay-SemiBold.ttf")),
  readFile(join(process.cwd(), "src/lib/share/fonts/Archivo-Medium-Wdth102.ttf")),
  readFile(join(process.cwd(), "src/lib/share/fonts/Archivo-SemiBold-Wdth106.ttf")),
  readFile(join(process.cwd(), "src/lib/share/fonts/GeistMono-Regular.ttf")),
]);

/** Role names, not face names: each kit registers its files under these. */
const TEXT = "Scope Text";
const DISPLAY = "Scope Display";
const NUM = "Scope Num";
const MONO = "Scope Mono";

type FontData = Buffer | ArrayBuffer;
type CardFont = { name: string; data: FontData; weight: 400 | 500 | 600; style: "normal" };
const font = (name: string, data: FontData, weight: 400 | 500 | 600): CardFont => ({ name, data, weight, style: "normal" });
const MONO_FONT = font(MONO, monoRegular, 400);

const BUNDLED_FONTS: CardFont[] = [
  font(TEXT, textMedium, 500),
  font(DISPLAY, displayMedium, 500),
  font(DISPLAY, displaySemibold, 600),
  font(NUM, numMedium, 500),
  font(NUM, numSemibold, 600),
  MONO_FONT,
];

const SWITZER_CSS = "https://api.fontshare.com/v2/css?f[]=switzer@500,600&display=swap";

/** Switzer 500 and 600 as TrueType bytes from Fontshare. Throws on any failure, so a failure is never cached. */
async function fetchSwitzer(): Promise<{ medium: Uint8Array; semibold: Uint8Array }> {
  "use cache";
  cacheLife("max");
  const css = await fetch(SWITZER_CSS, { signal: AbortSignal.timeout(4000) }).then((r) => {
    if (!r.ok) throw new Error(`Fontshare CSS HTTP ${r.status}`);
    return r.text();
  });
  const ttf = (weight: number) => {
    const block = css.split("@font-face").find((b) => new RegExp(`font-weight:\\s*${weight}\\b`).test(b));
    const url = block?.match(/url\('(\/\/cdn\.fontshare\.com\/[^']+\.ttf)'\)/)?.[1];
    if (!url) throw new Error(`Fontshare CSS has no TTF for weight ${weight}`);
    return fetch(`https:${url}`, { signal: AbortSignal.timeout(6000) }).then(async (r) => {
      if (!r.ok) throw new Error(`Fontshare TTF HTTP ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      // TrueType files start with 0x00010000 (or "true"); anything else is not a face satori can read.
      const sig = (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
      if (sig !== 0x00010000 && sig !== 0x74727565) throw new Error("Fontshare TTF is not TrueType");
      return bytes;
    });
  };
  const [medium, semibold] = await Promise.all([ttf(500), ttf(600)]);
  return { medium, semibold };
}

type Kit = "switzer" | "bundled";
let switzerFonts: CardFont[] | null = null;
let retryAt = 0;

/** The kit for the next card: Switzer once it has loaded, the bundled faces until then (retried every 5 minutes). */
async function loadKit(): Promise<{ kit: Kit; fonts: CardFont[] }> {
  if (switzerFonts) return { kit: "switzer", fonts: switzerFonts };
  if (Date.now() >= retryAt) {
    try {
      const { medium, semibold } = await fetchSwitzer();
      const m = medium.buffer.slice(medium.byteOffset, medium.byteOffset + medium.byteLength) as ArrayBuffer;
      const sb = semibold.buffer.slice(semibold.byteOffset, semibold.byteOffset + semibold.byteLength) as ArrayBuffer;
      switzerFonts = [font(TEXT, m, 500), font(DISPLAY, m, 500), font(DISPLAY, sb, 600), font(NUM, m, 500), font(NUM, sb, 600), MONO_FONT];
      return { kit: "switzer", fonts: switzerFonts };
    } catch (e) {
      retryAt = Date.now() + 5 * 60_000;
      console.warn("share card: Switzer didn't load from Fontshare, using the bundled faces:", e instanceof Error ? e.message : e);
    }
  }
  return { kit: "bundled", fonts: BUNDLED_FONTS };
}

/**
 * The kit the measuring helpers read. It is set at the start of each render and only ever changes
 * from "bundled" to "switzer" (once per process), so a render that overlaps that switch can at worst
 * fit its text against the other kit's widths, which differ by a few percent.
 */
let KIT: Kit = "bundled";

/** v4 tokens (lib/theme.ts, spec 2.1). No accent colour: colour is only up, down and the warn label. */
const C = {
  canvas: COLORS.bg,
  panel: COLORS.pane,
  raised: COLORS.raised,
  line: "rgba(255,255,255,0.065)",
  lineStrong: "rgba(255,255,255,0.12)",
  frame: "rgba(255,255,255,0.075)", // M3 black-glass ring around the chart
  paneEdge: "rgba(255,255,255,0.035)", // M1 lit inner top edge of a pane
  avatarRing: "rgba(255,255,255,0.08)",
  inkHi: COLORS.inkHi, // the one hero figure
  ink: COLORS.ink,
  ink2: COLORS.ink2,
  ink3: COLORS.ink3,
  up: COLORS.up,
  down: COLORS.down,
  warn: COLORS.warn,
};

const TONE: Record<HeadlineTone, string> = { up: C.up, down: C.down, warn: C.warn, strong: C.inkHi };

const SMALL = 26; // floor for any text on the card
const HAIR = 2; // 1px at the 2x design scale
const SOURCE = "Data: CoinGecko API, GeckoTerminal";

/**
 * Tile surfaces at 2x, after the v4 materials (spec 2.4): M1 pane is a hairline ring plus a lit
 * inner top edge; M3 frame (the chart) is a slightly brighter ring and nothing else.
 */
const surface = (radius: number, material: "pane" | "frame" = "pane") =>
  ({
    background: C.panel,
    border: `${HAIR}px solid ${material === "frame" ? C.frame : C.line}`,
    borderRadius: radius,
    ...(material === "pane" ? { boxShadow: `inset 0 ${HAIR}px 0 ${C.paneEdge}` } : {}),
  }) as const;

type Found = Extract<ShareData, { found: true }>;

/** Per-format sizes. The radius is the v4 tile's 14px at the 2x scale. */
const SPEC = {
  landscape: {
    pad: [52, 64, 44, 64],
    logo: 44,
    name: 34,
    statValue: 36,
    cellPad: 30,
    headSizes: [52, 50, 48, 46, 44, 42, 40],
    headLines: 3,
    gapTop: 40,
    gapMid: 32,
    gapFoot: 28,
    sparkMin: 112,
    radius: 28,
    wordmark: 36,
  },
  square: {
    pad: [72, 72, 60, 72],
    logo: 52,
    name: 40,
    statValue: 40,
    cellPad: 30,
    headSizes: [68, 64, 60, 56, 52, 48],
    headLines: 5,
    gapTop: 64,
    gapMid: 48,
    gapFoot: 40,
    sparkMin: 200,
    radius: 28,
    wordmark: 40,
  },
} as const;

const contentWidth = (format: CardFormat) => CARD_SIZE[format].width - SPEC[format].pad[1] - SPEC[format].pad[3];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function utcStamp(unix: number) {
  const d = new Date(unix * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

/* ---------- Text measuring ---------- */

// Advance widths in em, read from each kit's TTFs (fontTools hmtx / unitsPerEm), for line fitting and clipping.
const CHARS =
  " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~’‘“”…—–−";
const BUNDLED_ADVANCES = {
  // Inter Display Medium: headline, symbol
  display: [
    0.238, 0.229, 0.426, 0.608, 0.627, 0.875, 0.621, 0.26, 0.31, 0.31, 0.491, 0.637, 0.228, 0.434, 0.228, 0.338, 0.625, 0.372,
    0.574, 0.605, 0.631, 0.584, 0.595, 0.527, 0.593, 0.595, 0.228, 0.23, 0.637, 0.637, 0.637, 0.539, 0.985, 0.673, 0.64, 0.724,
    0.693, 0.589, 0.563, 0.732, 0.711, 0.241, 0.544, 0.651, 0.542, 0.87, 0.715, 0.749, 0.618, 0.749, 0.638, 0.627, 0.619, 0.704,
    0.671, 0.965, 0.663, 0.658, 0.62, 0.31, 0.338, 0.31, 0.446, 0.461, 0.259, 0.529, 0.576, 0.534, 0.576, 0.544, 0.328, 0.576,
    0.56, 0.219, 0.219, 0.521, 0.219, 0.854, 0.56, 0.56, 0.576, 0.576, 0.339, 0.49, 0.33, 0.56, 0.526, 0.774, 0.517, 0.526, 0.493,
    0.403, 0.313, 0.403, 0.637, 0.203, 0.203, 0.37, 0.368, 0.684, 1.0, 0.5, 0.637,
  ],
  // Inter Display SemiBold: token name
  displayBold: [
    0.226, 0.238, 0.449, 0.617, 0.64, 0.906, 0.634, 0.266, 0.321, 0.321, 0.513, 0.646, 0.236, 0.439, 0.236, 0.351, 0.638, 0.38,
    0.586, 0.613, 0.644, 0.592, 0.606, 0.539, 0.604, 0.606, 0.236, 0.239, 0.646, 0.646, 0.646, 0.553, 0.996, 0.693, 0.643, 0.725,
    0.697, 0.599, 0.572, 0.734, 0.715, 0.25, 0.553, 0.668, 0.55, 0.882, 0.72, 0.748, 0.625, 0.748, 0.644, 0.64, 0.627, 0.704,
    0.688, 0.981, 0.68, 0.674, 0.627, 0.321, 0.351, 0.321, 0.455, 0.468, 0.277, 0.541, 0.587, 0.544, 0.587, 0.553, 0.349, 0.587,
    0.573, 0.232, 0.233, 0.536, 0.232, 0.869, 0.573, 0.57, 0.587, 0.587, 0.356, 0.505, 0.35, 0.573, 0.54, 0.796, 0.527, 0.54,
    0.508, 0.421, 0.33, 0.421, 0.646, 0.214, 0.214, 0.402, 0.397, 0.709, 1.0, 0.5, 0.646,
  ],
  // Inter Medium (opsz 14): labels
  text: [
    0.267, 0.304, 0.494, 0.639, 0.646, 0.993, 0.653, 0.313, 0.369, 0.369, 0.521, 0.667, 0.303, 0.462, 0.303, 0.37, 0.646, 0.415,
    0.616, 0.627, 0.656, 0.603, 0.63, 0.571, 0.629, 0.63, 0.303, 0.315, 0.667, 0.667, 0.667, 0.527, 0.982, 0.709, 0.657, 0.733,
    0.722, 0.603, 0.589, 0.748, 0.745, 0.272, 0.575, 0.688, 0.565, 0.913, 0.756, 0.767, 0.642, 0.769, 0.648, 0.646, 0.653, 0.74,
    0.709, 1.003, 0.701, 0.696, 0.641, 0.369, 0.37, 0.369, 0.477, 0.463, 0.337, 0.568, 0.618, 0.577, 0.618, 0.587, 0.379, 0.62,
    0.602, 0.252, 0.252, 0.559, 0.252, 0.888, 0.602, 0.604, 0.618, 0.618, 0.387, 0.539, 0.34, 0.602, 0.575, 0.829, 0.557, 0.575,
    0.559, 0.44, 0.346, 0.44, 0.667, 0.277, 0.277, 0.474, 0.471, 0.91, 1.0, 0.5, 0.667,
  ],
} as const;
// Switzer (Fontshare static instances): Medium for the headline, symbol and labels, Semibold for the name.
const SWITZER_500 = [
    0.196, 0.322, 0.406, 0.719, 0.576, 0.796, 0.75, 0.228, 0.333, 0.333, 0.363, 0.576, 0.236, 0.396, 0.236, 0.35, 0.576, 0.576,
    0.576, 0.576, 0.576, 0.576, 0.576, 0.576, 0.576, 0.576, 0.236, 0.236, 0.576, 0.576, 0.576, 0.528, 0.983, 0.688, 0.635, 0.686,
    0.701, 0.584, 0.576, 0.706, 0.7, 0.258, 0.54, 0.638, 0.544, 0.872, 0.7, 0.751, 0.61, 0.751, 0.63, 0.611, 0.623, 0.685,
    0.688, 1.052, 0.655, 0.619, 0.618, 0.35, 0.35, 0.35, 0.576, 0.438, 0.576, 0.576, 0.581, 0.554, 0.581, 0.576, 0.286, 0.582,
    0.578, 0.236, 0.236, 0.539, 0.236, 0.873, 0.578, 0.576, 0.582, 0.582, 0.383, 0.523, 0.316, 0.572, 0.531, 0.83, 0.534, 0.54,
    0.508, 0.361, 0.254, 0.361, 0.576, 0.236, 0.236, 0.426, 0.426, 0.742, 1.0, 0.5, 0.576,
] as const;
const SWITZER_600 = [
    0.192, 0.33, 0.43, 0.742, 0.576, 0.812, 0.757, 0.239, 0.348, 0.348, 0.384, 0.576, 0.245, 0.389, 0.245, 0.365, 0.576, 0.576,
    0.576, 0.576, 0.576, 0.576, 0.576, 0.576, 0.576, 0.576, 0.245, 0.245, 0.576, 0.576, 0.576, 0.535, 0.986, 0.695, 0.643, 0.691,
    0.705, 0.586, 0.578, 0.711, 0.705, 0.269, 0.553, 0.657, 0.544, 0.881, 0.705, 0.755, 0.618, 0.755, 0.638, 0.619, 0.627, 0.688,
    0.695, 1.054, 0.666, 0.628, 0.621, 0.366, 0.365, 0.366, 0.576, 0.439, 0.581, 0.581, 0.587, 0.557, 0.587, 0.581, 0.302, 0.588,
    0.585, 0.245, 0.245, 0.555, 0.245, 0.878, 0.585, 0.581, 0.588, 0.588, 0.395, 0.532, 0.333, 0.579, 0.55, 0.853, 0.547, 0.555,
    0.52, 0.381, 0.264, 0.381, 0.576, 0.245, 0.245, 0.452, 0.452, 0.774, 1.0, 0.5, 0.576,
] as const;
const SWITZER_ADVANCES = { display: SWITZER_500, displayBold: SWITZER_600, text: SWITZER_500 } as const;

type Face = keyof typeof BUNDLED_ADVANCES;
const widthMaps = (adv: Record<Face, readonly number[]>) =>
  Object.fromEntries((Object.keys(adv) as Face[]).map((f) => [f, new Map([...CHARS].map((ch, i) => [ch, adv[f][i]]))])) as Record<Face, Map<string, number>>;
const WIDTHS: Record<Kit, Record<Face, Map<string, number>>> = { bundled: widthMaps(BUNDLED_ADVANCES), switzer: widthMaps(SWITZER_ADVANCES) };

/** Unknown glyphs: full-width for CJK and emoji, an average Latin advance otherwise. */
const fallbackEm = (ch: string) => ((ch.codePointAt(0) ?? 0) >= 0x2e80 ? 1 : 0.62);

/** Width in em of `text` in `face` at `tracking` em per character. */
const textEm = (text: string, face: Face, tracking = 0) =>
  [...text].reduce((a, ch) => a + (WIDTHS[KIT][face].get(ch) ?? fallbackEm(ch)) + tracking, 0);

const textPx = (text: string, size: number, face: Face, tracking = 0) => textEm(text, face, tracking) * size;

/* ---------- The number face (spec 2.2), at the card's 2x scale ---------- */

/** Card pixels per design pixel: the 26px text floor is the site's 13px. */
const SCALE = 2;
/** Bundled Archivo: weight 500 below 32px and 600 from 32px (64 card-px). Switzer: 500 throughout (the site sets big figures lighter). */
const numWeight = (size: number): 500 | 600 => (KIT === "bundled" && size / SCALE >= 32 ? 600 : 500);
/** The tracking ladder of the num-13 … num-48 utilities, in em. */
function numTracking(size: number) {
  const d = size / SCALE;
  return d >= 48 ? -0.03 : d >= 40 ? -0.025 : d >= 32 ? -0.02 : d >= 22 ? -0.015 : d >= 17 ? -0.01 : d >= 14 ? -0.005 : 0;
}
/** `.fig-unit`: K M B T on a hero figure at max(13px, 0.62em), in ink-2. */
const unitSize = (size: number) => Math.max(SMALL, Math.round(size * 0.62));

// Advances in em: tabular digits and the few other glyphs figures use, per vendored instance.
type NumAdvance = Record<500 | 600, { digit: number; other: Map<string, number> }>;
const SWITZER_NUM: NumAdvance = {
  // Switzer Medium and Semibold: figures are tabular by default (every digit 0.576em)
  500: { digit: 0.576, other: new Map(Object.entries({ $: 0.576, "%": 0.796, "+": 0.576, "−": 0.576, "-": 0.396, ".": 0.236, ",": 0.236, K: 0.638, M: 0.872, B: 0.635, T: 0.623 })) },
  600: { digit: 0.576, other: new Map(Object.entries({ $: 0.576, "%": 0.812, "+": 0.576, "−": 0.576, "-": 0.389, ".": 0.245, ",": 0.245, K: 0.657, M: 0.881, B: 0.643, T: 0.627 })) },
};
const BUNDLED_NUM: NumAdvance = {
  // Archivo Medium, wdth 102
  500: {
    digit: 0.585,
    other: new Map(Object.entries({ $: 0.534, "%": 0.967, "+": 0.637, "−": 0.637, "-": 0.34, ".": 0.288, ",": 0.288, K: 0.694, M: 0.866, B: 0.717, T: 0.627 })),
  },
  // Archivo SemiBold, wdth 106
  600: {
    digit: 0.618,
    other: new Map(Object.entries({ $: 0.571, "%": 0.996, "+": 0.656, "−": 0.656, "-": 0.353, ".": 0.303, ",": 0.303, K: 0.746, M: 0.908, B: 0.751, T: 0.666 })),
  },
};
const numPx = (text: string, size: number, tracking = numTracking(size), weight = numWeight(size)) => {
  const a = (KIT === "switzer" ? SWITZER_NUM : BUNDLED_NUM)[weight];
  return [...text].reduce((w, ch) => w + (/\d/.test(ch) ? a.digit : (a.other.get(ch) ?? 0.62)) + tracking, 0) * size;
};

/** "$184M" -> "$184" and "M", so the unit can shrink on the hero figure. */
function splitUnit(text: string): { num: string; unit: string } {
  const m = /^(.*\d)([KMBT])$/.exec(text);
  return m ? { num: m[1], unit: m[2] } : { num: text, unit: "" };
}

/** Width of a figure with its optional shrunk unit. */
const figurePx = (num: string, unit: string, size: number) =>
  numPx(num, size) + (unit ? numPx(unit, unitSize(size), 0, numWeight(size)) + Math.round(unitSize(size) * 0.04) : 0);

// Geist Mono: every glyph advances 0.6em.
const MONO_ADVANCE = 0.6;

/** Clip monospaced `text` with an ellipsis so it fits `max` pixels. */
function clipMono(text: string, max: number, size: number): string {
  const n = Math.max(1, Math.floor(max / (MONO_ADVANCE * size)));
  const chars = [...text];
  return chars.length <= n ? text : `${chars.slice(0, n - 1).join("")}…`;
}

/** Clip `text` with an ellipsis so it fits `max` pixels. */
function clipTo(text: string, max: number, size: number, face: Face, tracking = 0): string {
  if (textPx(text, size, face, tracking) <= max) return text;
  const chars = [...text];
  while (chars.length > 1) {
    chars.pop();
    const s = `${chars.join("").trimEnd()}…`;
    if (textPx(s, size, face, tracking) <= max) return s;
  }
  return "…";
}

/* ---------- Headline ---------- */

type Segment = { text: string; tone?: HeadlineTone };

/**
 * Satori lays out flex items, not inline text, so the headline is split into
 * words (each a small flex row of colored segments) inside a wrapping row.
 * Punctuation that touches a colored phrase stays glued to its word.
 */
function toWords(parts: HeadlinePart[]): Segment[][] {
  const words: Segment[][] = [];
  let current: Segment[] = [];
  for (const p of parts) {
    const text = typeof p === "string" ? p : p.t;
    const tone = typeof p === "string" ? undefined : p.tone;
    for (const chunk of text.split(/(\s+)/)) {
      if (!chunk) continue;
      if (/^\s+$/.test(chunk)) {
        if (current.length) words.push(current);
        current = [];
      } else {
        current.push({ text: chunk, tone });
      }
    }
  }
  if (current.length) words.push(current);
  return words;
}

/** Cap very long headlines (multi-sentence risk verdicts) at a word boundary. */
function capWords(words: Segment[][], maxChars: number): Segment[][] {
  let n = 0;
  const out: Segment[][] = [];
  for (const w of words) {
    const len = w.reduce((s, x) => s + x.text.length, 0) + 1;
    if (n + len > maxChars && out.length) {
      const lastWord = out[out.length - 1];
      const tail = lastWord[lastWord.length - 1];
      lastWord[lastWord.length - 1] = { ...tail, text: `${tail.text.replace(/[.,;:]+$/, "")}…` };
      break;
    }
    out.push(w.map((s) => ({ ...s })));
    n += len;
  }
  return out;
}

const HEADLINE_TRACKING = -0.022; // em per character, as the site's --title-track
const HEADLINE_LEADING = 1.14;
const WORD_GAP = 0.22; // em, the margin standing in for a (tracked) space

const wordEm = (w: Segment[]) => w.reduce((s, seg) => s + textEm(seg.text, "display", HEADLINE_TRACKING), 0);

/** Lines the flex-wrapped words take at font size `f` (greedy, like the flex layout). */
function countLines(widths: number[], f: number, width: number) {
  let lines = 1;
  let x = 0;
  for (const em of widths) {
    const w = (em + WORD_GAP) * f;
    if (x > 0 && x + w > width) {
      lines += 1;
      x = 0;
    }
    x += w;
  }
  return lines;
}

/** Largest size from `sizes` at which every word fits the width and the text fits `maxLines` lines. */
function fitHeadline(words: Segment[][], width: number, maxLines: number, sizes: readonly number[]) {
  const widths = words.map(wordEm);
  const longest = Math.max(0, ...widths);
  const usable = width * 0.97; // headroom for kerning and rounding
  for (const f of sizes) {
    if (longest * f <= usable && countLines(widths, f, usable) <= maxLines) return { size: f, lines: countLines(widths, f, usable) };
  }
  // A single unbreakable word wider than the card shrinks the type, but never below the 26px floor.
  const f = Math.max(SMALL, Math.min(sizes[sizes.length - 1], Math.floor(usable / Math.max(1, longest))));
  return { size: f, lines: Math.min(maxLines, countLines(widths, f, usable)) };
}

function HeadlineText({ words, size, width }: { words: Segment[][]; size: number; width: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        width,
        fontFamily: DISPLAY,
        fontWeight: 500,
        fontSize: size,
        lineHeight: HEADLINE_LEADING,
        letterSpacing: size * HEADLINE_TRACKING,
        color: C.ink,
      }}
    >
      {words.map((w, i) => (
        <div key={i} style={{ display: "flex", marginRight: size * WORD_GAP }}>
          {w.map((s, j) => (
            // Tracking doesn't carry across spans, so a later span (the period after a colored phrase) pulls in by one step.
            <span key={j} style={{ color: s.tone ? TONE[s.tone] : C.ink, marginLeft: j ? size * HEADLINE_TRACKING : 0 }}>
              {s.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ---------- Pieces ---------- */

/** A label: the text face (Switzer or Inter) Medium at the 26px floor, ink-3, sentence case. */
function Label({ children, color = C.ink3 }: { children: string; color?: string }) {
  return (
    <div style={{ display: "flex", fontFamily: TEXT, fontWeight: 500, fontSize: SMALL, lineHeight: 1.2, color, whiteSpace: "nowrap" }}>
      {children}
    </div>
  );
}

/**
 * A figure in the number face (Switzer, or bundled Archivo on the v4 width ladder); digits are tabular in both.
 * A hero figure's unit (K M B T) shrinks to `.fig-unit` size in ink-2, as on the site.
 */
function Figure({ children, unit, size, color }: { children: string; unit?: string; size: number; color: string }) {
  const u = unitSize(size);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        fontFamily: NUM,
        fontWeight: numWeight(size),
        fontSize: size,
        lineHeight: 1.1,
        letterSpacing: size * numTracking(size),
        color,
        whiteSpace: "nowrap",
      }}
    >
      <span>{children}</span>
      {unit ? <span style={{ fontSize: u, letterSpacing: 0, marginLeft: Math.round(u * 0.04), color: C.ink2 }}>{unit}</span> : null}
    </div>
  );
}

/** Geist Mono: addresses only, never prices or times. */
function Mono({ children, size, color }: { children: string; size: number; color: string }) {
  return (
    <div style={{ display: "flex", fontFamily: MONO, fontWeight: 400, fontSize: size, lineHeight: 1.1, letterSpacing: 0, color, whiteSpace: "nowrap" }}>
      {children}
    </div>
  );
}

/** The token avatar: a rounded square at radius 24% of its size with a faint inner ring, as on the site (spec 2.3). */
function Logo({ src, symbol, size }: { src: string | null; symbol: string; size: number }) {
  const radius = Math.round(size * 0.24);
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: radius,
        overflow: "hidden",
        background: C.raised,
        color: C.ink2,
        fontFamily: DISPLAY,
        fontWeight: 600,
        fontSize: Math.max(SMALL, Math.round(size * 0.5)),
        lineHeight: 1,
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={size} height={size} alt="" style={{ width: size, height: size, objectFit: "cover" }} />
      ) : (
        (symbol || "?").slice(0, 1).toUpperCase()
      )}
      <div
        style={{
          display: "flex",
          position: "absolute",
          top: 0,
          left: 0,
          width: size,
          height: size,
          borderRadius: radius,
          border: `${HAIR}px solid ${C.avatarRing}`,
        }}
      />
    </div>
  );
}

/** The change stat covers 24 hours, or only the hours since a young main pool opened. */
function changeLabel(hours: number): string {
  if (!(hours < 24)) return "24h";
  return hours < 1 ? "Under 1h" : `Last ${Math.round(hours)}h`;
}

type Cell = { label: string; value: string; unit: string; color: string };

/**
 * A signed change as the site's `Signed` writes it (spec 5.2): one decimal under 100 and none from
 * 100 up, `+` or U+2212 `−`, never a triangle. Zero after rounding is "0.0%" in ink-3, never green.
 */
function signedPct(ch: number): { value: string; color: string } {
  const abs = Math.abs(ch);
  const d = abs >= 100 ? 0 : 1;
  const body = `${abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
  if (Number(abs.toFixed(d)) === 0) return { value: body, color: C.ink3 };
  return ch > 0 ? { value: `+${body}`, color: C.up } : { value: `−${body}`, color: C.down };
}

function statCells(data: Found): Cell[] {
  const cells: Cell[] = [];
  if (data.marketCap != null && Number.isFinite(data.marketCap)) {
    // The card's hero figure: the only one in ink-hi, with its unit shrunk.
    const { num, unit } = splitUnit(fmtUsd(data.marketCap));
    cells.push({ label: data.mcIsFdv ? "FDV" : "Market cap", value: num, unit, color: C.inkHi });
  }
  const ch = data.change24h;
  if (ch != null && Number.isFinite(ch)) {
    cells.push({ label: changeLabel(data.changeWindowHours), unit: "", ...signedPct(ch) });
  }
  return cells;
}

/** Estimated rendered width of the strip, so the identity can be clipped to the room left. */
function stripWidth(cells: Cell[], valueSize: number, cellPad: number) {
  return cells.reduce(
    (w, c, i) =>
      w +
      HAIR +
      cellPad +
      (i < cells.length - 1 ? cellPad : 0) +
      Math.max(textPx(c.label, SMALL, "text"), figurePx(c.value, c.unit, valueSize)),
    0,
  );
}

/** Keyline stats: label-over-value cells divided by hairlines, flush right. */
function StatStrip({ cells, valueSize, cellPad }: { cells: Cell[]; valueSize: number; cellPad: number }) {
  if (!cells.length) return null;
  return (
    <div style={{ display: "flex" }}>
      {cells.map((c, i) => (
        <div
          key={c.label}
          style={{
            display: "flex",
            flexDirection: "column",
            borderLeft: `${HAIR}px solid ${C.line}`,
            paddingLeft: cellPad,
            paddingRight: i < cells.length - 1 ? cellPad : 0,
          }}
        >
          <Label>{c.label}</Label>
          <div style={{ display: "flex", marginTop: 6 }}>
            <Figure size={valueSize} unit={c.unit} color={c.color}>
              {c.value}
            </Figure>
          </div>
        </div>
      ))}
    </div>
  );
}

const NAME_TRACKING = -0.02;

/** Name in the display face at 600, then the symbol at 500 in ink-3: the site's two-tone token name. */
function Identity({ data, logo, size, logoSize, room }: { data: Found; logo: string | null; size: number; logoSize: number; room: number }) {
  const fullName = data.name || data.symbol || "Unknown token";
  const showSymbol = !!data.symbol && data.symbol.toLowerCase() !== fullName.toLowerCase();
  const gap = Math.round(size * 0.36);
  const logoGap = 20;
  const textRoom = Math.max(120, room - logoSize - logoGap);
  const symbol = showSymbol ? clipTo(data.symbol, textRoom * 0.4, size, "display", NAME_TRACKING) : "";
  const symbolW = symbol ? textPx(symbol, size, "display", NAME_TRACKING) + gap : 0;
  const name = clipTo(fullName, textRoom - symbolW, size, "displayBold", NAME_TRACKING);
  const text = { display: "flex", fontFamily: DISPLAY, fontSize: size, lineHeight: 1.1, letterSpacing: size * NAME_TRACKING, whiteSpace: "nowrap" } as const;
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <Logo src={logo} symbol={data.symbol || data.name} size={logoSize} />
      <div style={{ ...text, marginLeft: logoGap, fontWeight: 600, color: C.ink }}>{name}</div>
      {symbol ? <div style={{ ...text, marginLeft: gap, fontWeight: 500, color: C.ink3 }}>{symbol}</div> : null}
    </div>
  );
}

/**
 * The last 24h of prices: a direction-colored line over an area that fades to nothing,
 * with a hairline at the opening price so above/below reads at a glance.
 * The chart runs edge to edge in its panel; the fill meets the panel's bottom edge.
 */
function Sparkline({ points, width, height, color, top, bottom }: { points: [number, number][]; width: number; height: number; color: string; top: number; bottom: number }) {
  const stroke = 3; // 2px thins to under 1px in the ~0.45x social previews; 3px stays a crisp line
  const t0 = points[0][0];
  const t1 = points[points.length - 1][0];
  const vs = points.map((p) => p[1]);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * width;
  const y = (v: number) => (hi === lo ? height / 2 : top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom));
  const line = points.map(([t, v], i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;
  const open = y(points[0][1]).toFixed(1);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.14} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#area)" />
      <path d={`M0 ${open} L${width} ${open}`} stroke={CHART.ref} strokeWidth={HAIR} fill="none" />
      <path d={line} fill="none" stroke={color} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The chart panel. Without enough candles it stays in place, empty, so every card keeps the same frame.
 * The empty state says why: a main pool younger than a day really has too little history. For an older
 * token the usual cause is candles that failed to load (rate limits), and that stays worded as a failure
 * instead of reading as a fact about the token. ShareData carries no candle-failure flag, so pool age decides.
 */
function SparkPanel({ data, width, height, radius }: { data: Found; width: number; height: number; radius: number }) {
  const pts = data.spark;
  const panel = { display: "flex", width, height, overflow: "hidden", ...surface(radius, "frame") } as const;
  if (pts.length < 2) {
    const young = data.changeWindowHours < 24;
    return (
      <div style={{ ...panel, alignItems: "center", justifyContent: "center" }}>
        <Label>{young ? "Not enough price history for a 24h chart" : "The 24h price chart didn’t load"}</Label>
      </div>
    );
  }
  const ch = data.change24h;
  const dir = ch != null && Number.isFinite(ch) ? Math.sign(ch) : Math.sign(pts[pts.length - 1][1] - pts[0][1]);
  const color = dir > 0 ? C.up : dir < 0 ? C.down : C.ink2;
  const inset = Math.round(Math.min(radius, height * 0.14)); // keeps the line off the rounded corners without flattening short panels
  return (
    <div style={panel}>
      <Sparkline points={pts} width={width - HAIR * 2} height={height - HAIR * 2} color={color} top={inset} bottom={inset} />
    </div>
  );
}

const FOOTER_PAD = 22;
const FOOTER_STACK_GAP = 4;

/** The timestamp and the source line don't fit one row at 1080px, so the square stacks them on the right. */
const footerStacked = (format: CardFormat, stamp: string | null): stamp is string => format === "square" && !!stamp;

function footerHeight(format: CardFormat, stamp: string | null) {
  const text = footerStacked(format, stamp) ? SMALL * 1.2 + FOOTER_STACK_GAP + SMALL * 1.2 : 0;
  return HAIR + FOOTER_PAD + Math.max(SPEC[format].wordmark, text);
}

/** The site's wordmark, a plain "Scope" in the display face at 600, on the footer's one neutral hairline. */
function Footer({ format, stamp }: { format: CardFormat; stamp: string | null }) {
  const size = SPEC[format].wordmark;
  const padTop = FOOTER_PAD;
  const stacked = footerStacked(format, stamp);
  return (
    <div style={{ display: "flex", alignItems: "stretch" }}>
      <div style={{ display: "flex", alignItems: "center", borderTop: `${HAIR}px solid ${C.line}`, paddingTop: padTop }}>
        <div style={{ display: "flex", alignItems: "baseline", fontSize: size, lineHeight: 1, whiteSpace: "nowrap" }}>
          <span style={{ fontFamily: DISPLAY, fontWeight: 600, letterSpacing: size * -0.03, color: C.ink }}>Scope</span>
        </div>
      </div>
      {stacked ? (
        <div style={{ display: "flex", flexGrow: 1, flexDirection: "column", alignItems: "flex-end", borderTop: `${HAIR}px solid ${C.line}`, paddingTop: padTop }}>
          <Label>{stamp}</Label>
          <div style={{ display: "flex", marginTop: FOOTER_STACK_GAP }}>
            <Label>{SOURCE}</Label>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexGrow: 1, alignItems: "center", borderTop: `${HAIR}px solid ${C.line}`, paddingTop: padTop }}>
          {stamp ? (
            <div style={{ display: "flex", alignItems: "center" }}>
              <div style={{ display: "flex", width: HAIR, height: 28, background: C.lineStrong, marginLeft: 26, marginRight: 26 }} />
              <Label>{stamp}</Label>
            </div>
          ) : null}
          <div style={{ display: "flex", flexGrow: 1 }} />
          <Label>{SOURCE}</Label>
        </div>
      )}
    </div>
  );
}

function Frame({ format, children }: { format: CardFormat; children: ReactNode }) {
  const { width, height } = CARD_SIZE[format];
  const [t, r, b, l] = SPEC[format].pad;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        height,
        padding: `${t}px ${r}px ${b}px ${l}px`,
        background: C.canvas,
        color: C.ink,
        fontFamily: TEXT,
        fontWeight: 500,
      }}
    >
      {children}
    </div>
  );
}

/* ---------- Cards ---------- */

function TokenCard({ data, logo, format }: { data: Found; logo: string | null; format: CardFormat }) {
  const s = SPEC[format];
  const width = contentWidth(format);
  const cells = statCells(data);
  const strip = cells.length ? stripWidth(cells, s.statValue, s.cellPad) : 0;
  const room = width - strip - (cells.length ? 40 : 0);

  const words = capWords(toWords(data.headline.parts), 200);
  const head = fitHeadline(words, width, s.headLines, s.headSizes);

  // The price panel takes whatever height the headline leaves (the size ladder keeps that above sparkMin).
  const { height } = CARD_SIZE[format];
  const topRow = SMALL * 1.2 + 6 + s.statValue * 1.1;
  const stamp = utcStamp(data.generatedAt);
  const footer = footerHeight(format, stamp);
  const headH = head.lines * head.size * HEADLINE_LEADING;
  const sparkH = Math.floor(height - s.pad[0] - s.pad[2] - topRow - s.gapTop - headH - s.gapMid - s.gapFoot - footer - 4);
  const showSpark = sparkH >= s.sparkMin;

  return (
    <Frame format={format}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: topRow }}>
        <Identity data={data} logo={logo} size={s.name} logoSize={s.logo} room={room} />
        <StatStrip cells={cells} valueSize={s.statValue} cellPad={s.cellPad} />
      </div>
      <div
        style={{
          display: "flex",
          flexGrow: showSpark ? 0 : 1,
          alignItems: showSpark ? "flex-start" : "center",
          marginTop: s.gapTop,
          marginBottom: showSpark ? s.gapMid : s.gapFoot,
        }}
      >
        <HeadlineText words={words} size={head.size} width={width} />
      </div>
      {showSpark ? (
        <div style={{ display: "flex", flexGrow: 1, marginBottom: s.gapFoot }}>
          <SparkPanel data={data} width={width} height={sparkH} radius={s.radius} />
        </div>
      ) : null}
      <Footer format={format} stamp={stamp} />
    </Frame>
  );
}

function FallbackCard({ data, format }: { data: Extract<ShareData, { found: false }>; format: CardFormat }) {
  const s = SPEC[format];
  const width = contentWidth(format);
  const invalid = data.reason === "invalid";
  const unavailable = data.reason === "unavailable";
  const title = invalid
    ? "That isn’t a Solana token address."
    : unavailable
      ? "Scope couldn’t load this token right now."
      : "Scope couldn’t find market data for this token.";
  const sub = invalid
    ? "Paste a token mint address to see what moved it."
    : unavailable
      ? "CoinGecko’s API was busy. Try again in a minute."
      : "It may be too new, not trading on a Solana DEX yet, or not a token.";
  const words = toWords([title]);
  const head = fitHeadline(words, width, s.headLines, s.headSizes);
  const topRow = SMALL * 1.2 + 6 + s.statValue * 1.1;
  const subSize = format === "landscape" ? 30 : 34;
  return (
    <Frame format={format}>
      <div style={{ display: "flex", alignItems: "center", height: topRow }}>
        <Logo src={null} symbol="?" size={s.logo} />
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 20 }}>
          <Label>{invalid ? "Not a token address" : "Token address"}</Label>
          <div style={{ display: "flex", marginTop: 6 }}>
            <Mono size={s.statValue} color={C.ink2}>
              {invalid ? clipMono(data.address || "Empty", width * 0.6, s.statValue) : shortAddress(data.address, 6)}
            </Mono>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", marginTop: s.gapTop, marginBottom: s.gapMid }}>
        <HeadlineText words={words} size={head.size} width={width} />
      </div>
      <div
        style={{
          display: "flex",
          flexGrow: 1,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: s.gapFoot,
          padding: "0 48px",
          ...surface(s.radius),
        }}
      >
        <div
          style={{
            display: "flex",
            textAlign: "center",
            fontFamily: TEXT,
            fontWeight: 500,
            fontSize: subSize,
            lineHeight: 1.35,
            letterSpacing: subSize * -0.01,
            color: C.ink2,
          }}
        >
          {sub}
        </div>
      </div>
      <Footer format={format} stamp={null} />
    </Frame>
  );
}

export async function renderShareCard(
  data: ShareData,
  format: CardFormat,
  init: { status?: number; headers?: Record<string, string> } = {},
): Promise<ImageResponse> {
  const [logo, faces] = await Promise.all([data.found ? getLogoDataUri(data.logoUrl) : null, loadKit()]);
  KIT = faces.kit;
  const element = data.found ? <TokenCard data={data} logo={logo} format={format} /> : <FallbackCard data={data} format={format} />;
  return new ImageResponse(element, { ...CARD_SIZE[format], fonts: faces.fonts, ...init });
}
