# Tell v4 design spec: "Desk"

Status: final, ready to build. This replaces "v3, graphite and gold" (docs/design-research.md stays as the research record).
Base: proposal A ("Desk", the judges' winner, 155 points), with grafts from B and C and every judge must-fix applied. Section 0 lists the decisions that settle the conflicts between them.

Every value in this file is literal. When a module has no data, it is **left out**. It is never filled with "n/a", "--", "–", or plan or config text.

---

## 0. Decisions log (conflicts resolved)

| Topic | Decision | Why |
|---|---|---|
| Number face | **Archivo stays** behind one `--font-num` token. Weight 500 below 32px and 600 at 32px and above. The width ladder is capped at **106%** (not 112 or 116). A one-line fallback to SF Pro 600 is documented in 2.2. Before the pages are built, `/lab/numerals` shows both faces side by side for the user to choose. | It avoids a fifth face swap and stops the wide "finance brand" look v3 had at 116%. The user gets a check before anything rolls out. |
| Words face | SF Pro through `-apple-system, BlinkMacSystemFont`. Inter (opsz) is the fallback off Apple devices. | "Modern Apple vibes" at zero bytes. |
| Scramble-decode hover | **Removed.** | It was the most vibecoded-looking detail. |
| Blinking block caret | **Removed.** The palette uses a native gold `caret-color`. | Same reason. |
| Freshness flicker | **Removed.** The status bar already shows "Updated 32s ago". | Fewer flourishes. |
| Digit roll and value flash | Kept, **only when a refetched value differs**. Roll is used on hero figures only and never on first paint. Flash is used in table and card cells. | Honest liveness. |
| Squircle `corner-shape` | **Not used.** | Shapes would differ by browser, and it breaks the concentric-radius math. |
| Catalyst markers | They move to a **44px lane under the plot** (from B), which keeps the plot clean when nothing is hovered. The lane and the feed share an index (01…N). A guide line appears only on hover or pin. A pin is written to `#c=<id>`. | The judges grafted this from B, and it keeps the signature visible at 1024–1399px. |
| Hub market deck | Cut from 7 cells to **5, and each one has a different form**: a SOL well with a sparkline, a fear-and-greed gauge, a dominance share bar, a breadth stroke field, and a launchpad split. | This fixes the "identical cells" problem the audit found. |
| Hub Board | It becomes a **first-class pane in the first viewport** (5 of 12 columns), with 8 columns and tiles that stretch to fill the height. The window switch is a single `data-w` attribute write, with fills precomputed per window. Tile order is fixed by 24h volume. | Judges 2 and 3 (from C). |
| Hub window lens | **1h and 24h only.** It drives the Markets columns, Gainers and Most bought sorting, the Board colours and the breadth strokes. | Trending rows carry trades, buyers and volume only for those two windows. |
| Token rail | Capped at **5 sections**: Flow, Safety, Tokenomics, Holders, Sell size. Attention and Pools move to the bottom tabs. Large-trade flow becomes a Flow row, and links go in a footer row. | De-clutters. |
| Repetition | Each figure has **one home**. SOL sits in the top bar on token and wallet pages and in the deck well on the hub (the top-bar SOL readout is hidden there). Fear and greed, crypto market cap and BTC dominance sit in the deck on the hub and in the status bar elsewhere. The hub status bar shows only provenance stamps. | Judges 1 and 2. |
| Buy/sell volume | **Never shown**, because GeckoTerminal pools carry no buy/sell volume split. Trade-count and wallet-count splits are always labelled as trades or traders. | Data honesty. |
| Depth fills | Every table row is its own grid element. A `::before` behind the row uses `transform: scaleX(var(--p))`, so no `--row-w` is needed. | It works, and nothing animates layout. |
| Segmented thumb | Done in CSS only, with `--i` and `--n` (segments are equal width). | It drops the `useLayoutEffect` measuring step. |
| Gold | At most 3 gold elements per viewport: the wordmark slash, "Trending #N", and the single gold button (Share). Selection and focus rings are gold only while active. | Restraint. |
| Shortcuts sheet, "Watching" popover, lookalikes, hub progress frames, breadth filter | **Cut**, and listed in 11.6 as optional extras. | One-day scope. |

### 0.1 Owner review: inspiration, not copies (overrides anything below)

The user asked that the terminals be used as inspiration and never copied exactly. These overrides win over every later section:

1. **No progress ring around token logos.** The ring that traces the bonding curve around an avatar is Axiom's and GMGN's signature, so Tell doesn't use it. `TokenAvatar` stays a plain rounded square; it may still accept `graduation` and `completed` for compatibility, but it renders nothing extra for them. Bonding progress shows instead as a word chip in the identity line: "Bonding 93%" with an inline 40×4 Meter (gold at 90% and up). Graduated tokens keep the "Graduated Nov 30, 14:02 UTC" chip. 5.3's frame SVG, the avatar-frame row in 8.1, and "rounded-square avatars with real frames" in 10 no longer apply.
2. **New pools cards are not Axiom Pulse cards.** Use a 40px avatar and at most two text rows. There is no row of three stat chips; secondary facts go in one `num-13` line ("Holders 412  Liq $41K"). The right column (cap, volume, trader split) stays.
3. **The numerals check does not block the build.** Foundation builds `/lab/numerals`; page packages proceed with Archivo, and switching `--font-num` later is one line.
4. **Failures stay worded as failures.** "No n/a" bans placeholder dashes and plan/config text. It does not ban the honest failure states that exist today ("Didn't load", "Can't check", "Not loaded", "Not checked", "Large trades didn't load"), wherever a blank would read as a fact. Leaving out a whole module that has no data is fine.

---

## 1. Concept

**Desk.** Tell becomes the information desk that sits next to a trader's terminal. The first viewport of every page is a working surface, laid out the way the Solana terminals lay theirs out:

- framed panes that fill the screen, each with its own tabs and scroll (the pump.fun board, Axiom Pulse, GMGN Trenches);
- a one-line strip of label-over-value facts where risk recolours the number (the pump.fun coin page, GMGN);
- a fixed-order right rail with a 5m/1h/6h/24h window strip that re-scopes the flow beneath it (GMGN, Birdeye, Fomo, DexScreener, Photon);
- checks sorted by severity, with an "Issues only" toggle (Birdeye);
- rounded-square logos whose frame traces the real bonding curve (GMGN, Axiom, Terminal by pump.fun/Padre);
- black-glass hairline frames (Liquid);
- plain-noun flow rows and trades expressed in market cap (Fomo);
- depth fills behind rows and hierarchy carried by one working size (Hyperliquid).

Tell keeps its own graphite and gold, its rounded tiles, and its catalyst layer, and it adds no trading chrome. There are no buy boxes and no presets.

The **Apple** layer supplies the materials and controls:

- glass only on the functional layer, with a scroll-edge fade instead of borders (HIG Liquid Glass);
- keyline stats (iPhone 18 Pro);
- an inverted segmented thumb (MacBook Pro tabnav);
- stepped-surface nesting with concentric radii (Watch Ultra);
- a chart that states its takeaway and rewrites the header as you scrub (Charts HIG, Stocks);
- `.snappy` springs on overlays only;
- SF Pro for words.

The **awwwards** layer is visible craft, applied with restraint:

- **Terminal Industries:** the rounded-tile board, two-tone headings and concentric radii.
- **Shift5:** collapsed hairline grids and the mono slash spliced into a sans name.
- **DeepBook:** the data-mark stroke field.
- **Zirka:** the tick ruler and an honest UTC clock.
- **SharpLink:** Archivo figures and the masked digit rise.
- **Sui:** keycaps and bracket link glyphs.
- **Hut 8:** the first-paint stagger and the clip-path wipe.
- **Avalanche:** grid-rows disclosure.
- **Cerebrium:** benchmark bar rows.
- **Anime.js:** ring borders and inspector rows.
- **Moto:** depth through opacity and lower-glare ink.
- **Awwwards' own site UI:** the tinted sorted column.

Pitch: **pump.fun density, Apple materials, awwwards craft, Tell's own data.**

---

## 2. Tokens

### 2.1 Palette (replace the `@theme` colour block in `src/app/globals.css`)

```css
@theme {
  /* Surfaces: stepped warm graphite, no blue cast */
  --color-bg: #09090a;          /* canvas, gutters between panes */
  --color-pane: #111113;        /* default tile and pane */
  --color-panel: #111113;       /* v3 alias, keep */
  --color-surface: #111113;     /* v3 alias, keep */
  --color-raised: #17171a;      /* instrument tiles, selected cells, chips */
  --color-well: #0c0c0e;        /* recessed wells: chart plot, meters, segmented tracks */
  --color-hover: #1c1c20;       /* row and card hover */
  --color-press: #222226;       /* pressed, segmented thumb */

  /* Lines: always 1px, always solid */
  --color-line-faint: rgb(255 255 255 / 0.04);
  --color-line: rgb(255 255 255 / 0.065);
  --color-line-strong: rgb(255 255 255 / 0.12);
  --color-line-hot: rgb(255 255 255 / 0.22);

  /* Ink: lower glare than v3; ink-hi is reserved for the one hero figure per page */
  --color-ink-hi: #faf8f4;
  --color-ink: #efebe4;
  --color-ink-2: #aaa59d;
  --color-ink-3: #85807a;       /* 4.8:1 on pane, AA at 13px */
  --color-ink-4: #5d5953;       /* never text: ticks, tracks, disabled strokes */

  /* Accent: gold, never semantic */
  --color-accent: #e3ad4b;
  --color-accent-hi: #efc36f;
  --color-accent-soft: #efc36f; /* v3 alias of accent-hi */
  --color-accent-ink: #141109;
  --color-accent-line: rgb(227 173 75 / 0.55);

  /* Semantic: desaturated, not neon */
  --color-up: #3dbf7f;
  --color-down: #ec5b56;
  --color-warn: #f2873b;        /* orange, kept clear of gold's hue */

  /* Catalyst families: rings and text only */
  --color-cat-liquidity: #7ab8f5;
  --color-cat-flow: #e88db6;
  --color-cat-attention: #ab9ff5;
  --color-cat-risk: #ec5b56;
  --color-cat-market: #949aa6;
}

@media (prefers-contrast: more) {
  :root {
    --color-up: #5fd497; --color-down: #ff7a74; --color-ink-3: #9a958e;
    --color-line: rgb(255 255 255 / 0.12); --color-line-strong: rgb(255 255 255 / 0.2);
  }
}
```

**Tint rule.** Semantic fills use only `color-mix(in oklab, var(--color-X) N%, var(--color-pane))`, with N at most 22. They appear only on board tiles, selected markers and depth fills. Board heat may go to 28 (see 7.2). Chips are never tinted, and warn never gets a filled box.

**`src/lib/theme.ts`** (new) holds the same values for canvas and SVG code that can't read CSS. It is the single source for every hex value that is hard-coded today in `viz.tsx`, `home/parts.tsx`, `market-strip.tsx`, `token-header.tsx`, `wallet/fmt.ts` and `price-chart.tsx`.

```ts
export const COLORS = {
  bg: "#09090a", pane: "#111113", raised: "#17171a", well: "#0c0c0e", hover: "#1c1c20",
  inkHi: "#faf8f4", ink: "#efebe4", ink2: "#aaa59d", ink3: "#85807a", ink4: "#5d5953",
  accent: "#e3ad4b", up: "#3dbf7f", down: "#ec5b56", warn: "#f2873b",
  cat: { liquidity: "#7ab8f5", flow: "#e88db6", attention: "#ab9ff5", risk: "#ec5b56", market: "#949aa6" },
  /* Monochrome ramp for share and distribution bars, brightest first */
  ramp: ["rgba(239,235,228,0.92)", "rgba(239,235,228,0.50)", "rgba(239,235,228,0.22)", "rgba(239,235,228,0.12)"],
} as const;

export const CHART = {
  up: "#3dbf7f", down: "#ec5b56",
  upArea: "rgba(61,191,127,0.20)", downArea: "rgba(236,91,86,0.20)", areaEnd: "rgba(0,0,0,0)",
  upVol: "rgba(61,191,127,0.28)", downVol: "rgba(236,91,86,0.28)",
  text: "#85807a", grid: "rgba(255,255,255,0.045)",
  crossV: "rgba(239,235,228,0.28)", crossH: "rgba(239,235,228,0.16)", labelBg: "#1c1c20",
  ref: "rgba(239,235,228,0.16)", level: "rgba(239,235,228,0.30)", levelText: "#aaa59d",
  separator: "rgba(255,255,255,0.065)",
} as const;

/* Board and bag-board heat: fixed thresholds per window, so colours compare honestly across windows */
export const HEAT_STEPS = { "1h": [1, 3, 6, 12], "24h": [3, 8, 15, 30] } as const; // |% change| edges
export const HEAT_MIX = [6, 11, 16, 22, 28] as const;                               // oklab mix % per step
export function heatFill(change: number | null, w: "1h" | "24h"): string {
  if (change == null || !Number.isFinite(change)) return "var(--color-pane)";             // no data: neutral, no text
  const a = Math.abs(change), edges = HEAT_STEPS[w];
  if (a < edges[0] / 2) return "color-mix(in oklab, white 3%, var(--color-pane))";          // flat
  const step = edges.filter((e) => a >= e).length;                                           // 0..4
  const tone = change > 0 ? "var(--color-up)" : "var(--color-down)";
  return `color-mix(in oklab, ${tone} ${HEAT_MIX[step]}%, var(--color-pane))`;
}
```

### 2.2 Type

**Fonts (`src/app/layout.tsx`).** Drop `Mona_Sans`. Keep Archivo (variable, wdth axis) and Geist Mono. Add Inter (opsz).

```ts
import { Archivo, Geist_Mono, Inter } from "next/font/google";
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], axes: ["opsz"], display: "swap", preload: false });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"], display: "swap", preload: true });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap", preload: false });
// <html lang="en" className={`${inter.variable} ${archivo.variable} ${mono.variable}`}>
// themeColor: "#09090a"
```

The next/font variable is renamed from `--font-num` to `--font-archivo`, so `--font-num` can be the `@theme` token.

```css
@theme {
  /* Words: SF Pro on Apple devices (-apple-system for Safari/Firefox, BlinkMacSystemFont for Chrome/Edge/Arc), Inter elsewhere.
     Never lead with system-ui (it gives Segoe UI and Roboto). */
  --font-sans: -apple-system, BlinkMacSystemFont, var(--font-inter), "Segoe UI", Roboto, sans-serif;
  --font-serif: -apple-system, BlinkMacSystemFont, var(--font-inter), sans-serif;   /* guard: no serif exists */
  /* Figures: the ONE place the number face is chosen. */
  --font-num: var(--font-archivo), -apple-system, BlinkMacSystemFont, sans-serif;
  /* Mono: addresses, tx hashes, keycaps, the UTC clock, index numerals, window labels. Never prices. */
  --font-mono: var(--font-geist-mono), "SF Mono", Menlo, Consolas, monospace;

  /* Word scale (13px floor). v3 token names are kept so existing markup keeps working. */
  --text-label: 13px;   --text-label--line-height: 18px;   --text-label--letter-spacing: -0.003em;
  --text-cell: 14px;    --text-cell--line-height: 20px;    --text-cell--letter-spacing: -0.006em;
  --text-body: 15px;    --text-body--line-height: 22px;    --text-body--letter-spacing: -0.009em;
  --text-lead: 17px;    --text-lead--line-height: 24px;    --text-lead--letter-spacing: -0.012em;
  --text-tab: 18px;     --text-tab--line-height: 24px;     --text-tab--letter-spacing: -0.014em;
  --text-title: 22px;   --text-title--line-height: 28px;   --text-title--letter-spacing: -0.018em;
  --text-heading: 28px; --text-heading--line-height: 32px; --text-heading--letter-spacing: -0.02em;
  --text-display: 40px; --text-display--line-height: 44px; --text-display--letter-spacing: -0.025em;
  --text-hero: 48px;    --text-hero--line-height: 52px;    --text-hero--letter-spacing: -0.03em;
}

@layer base {
  body {
    background: var(--color-bg);              /* v3 radial light removed */
    color: var(--color-ink);
    font: 400 15px/22px var(--font-sans);
    letter-spacing: -0.009em;
    font-optical-sizing: auto;
    font-feature-settings: normal;            /* REMOVE v3 "ss01","cv11": on SF they swap the 6 and 9 */
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  @media (min-width: 1024px) { body { padding-bottom: 36px; } }   /* room for the fixed status bar */
}
```

**Word roles**

| Role | Spec |
|---|---|
| Labels, captions, table headers | 13/18, weight 500, ink-3, sentence case. Never uppercase. |
| Table and list text | 14/20; 500 for names, 400 for prose |
| Body prose (summary rows, tooltips) | 15/22, weight 400 |
| Pane titles | 15/20, weight 600, ink, with a second phrase at weight 500 in ink-3 (two-tone) |
| Category tabs (hub Markets) | 18/24, weight 600, ink-3; the active tab is ink |
| Detail tabs (bottom tabs) | 14/20, weight 600 |
| Token name, band headings | 22/28, weight 600, two-tone |
| Wordmark | "Tell" at 20px weight 600 with -0.03em tracking, then "/" in Geist Mono 20px gold |

**Numerals.** The user rejected Mona Sans numerals, Martian Mono numerals, and v3's Archivo at 116% weight 400. v4 keeps Archivo, the face SharpLink uses (an awwwards SOTD and Developer Award winner, and a crypto data product), and fixes how it is used:

- Weight is 500 below 32px and 600 at 32px and above. Nothing is lighter than 500.
- Width grows with size but stops at 106%.
- Tracking tightens with size.
- Figures are always tabular and lining.
- Hero figures dim their fraction and shrink their unit.
- Micro-prices use a real `<sub>` zero count, and their leading `$0.0` is dimmed.
- Signs are `+` and U+2212 `−`. No triangles anywhere.

```css
@utility num {
  font-family: var(--font-num);
  font-weight: 500;
  font-variant-numeric: tabular-nums lining-nums;
  font-feature-settings: "tnum", "lnum";
  font-stretch: 100%;
  letter-spacing: -0.005em;
}
@utility tnum {   /* v3 alias: identical to num */
  font-family: var(--font-num); font-weight: 500;
  font-variant-numeric: tabular-nums lining-nums; font-feature-settings: "tnum", "lnum";
  font-stretch: 100%; letter-spacing: -0.005em;
}
@utility num-13 { font-size: 13px; line-height: 18px; font-stretch: 100%; letter-spacing: 0; }
@utility num-14 { font-size: 14px; line-height: 20px; font-stretch: 100%; letter-spacing: -0.005em; }
@utility num-15 { font-size: 15px; line-height: 20px; font-stretch: 100%; letter-spacing: -0.005em; }
@utility num-17 { font-size: 17px; line-height: 22px; font-stretch: 102%; letter-spacing: -0.01em; }
@utility num-22 { font-size: 22px; line-height: 26px; font-stretch: 104%; letter-spacing: -0.015em; }
@utility num-32 { font-size: 32px; line-height: 36px; font-stretch: 106%; letter-spacing: -0.02em;  font-weight: 600; }
@utility num-40 { font-size: 40px; line-height: 44px; font-stretch: 106%; letter-spacing: -0.025em; font-weight: 600; }
@utility num-48 { font-size: 48px; line-height: 52px; font-stretch: 106%; letter-spacing: -0.03em;  font-weight: 600; }

/* Hero figure parts. Every em-based size is floored at 13px. */
.fig-unit { font-size: max(13px, 0.62em); color: var(--color-ink-2); margin-left: 0.04em; letter-spacing: 0; }  /* K M B T */
.fig-frac { color: var(--color-ink-3); }                                                                       /* .32 */
.fig-lead { color: var(--color-ink-3); }                                                                       /* "$0.0" of a micro-price */
.zsub { font-size: max(13px, 0.72em); vertical-align: -0.28em; line-height: 0; color: var(--color-ink-3); letter-spacing: 0; margin: 0 0.04em; }

/* v3 compatibility until pages migrate: old `tnum text-display` hero markup gets the v4 hero cut */
@layer base {
  .tnum.text-display, .tnum.text-hero, .tnum.text-heading { font-weight: 600; font-stretch: 106%; }
  .tnum.text-title { font-stretch: 104%; }
}
```

Delete the `num-display` utility and the v3 `font-stretch: 116%; font-weight: 400` base rule.

| Class | Used for |
|---|---|
| `num-48` | Wallet total |
| `num-40` | Token market cap hero |
| `num-32` | Hub SOL (deck well), fear-and-greed value, podium figures |
| `num-22` | Deck stats, tokenomics cells, board L-tile change |
| `num-17` | Identity-bar pairs, board M-tile change |
| `num-15` | Rail values, card numbers, window cells |
| `num-14` | Table primary values |
| `num-13` | Table sub-lines, chips, board S and XS tiles |

At most **three figures larger than 22px** may appear in one viewport.

**Numeral fallback (one line).** If the user rejects Archivo at the `/lab/numerals` check, change only this token:

```css
--font-num: -apple-system, BlinkMacSystemFont, var(--font-inter), sans-serif;  /* SF Pro / Inter, tabular; font-stretch is ignored */
```

Also set `num-17` and `num-22` to weight 600. Nothing else changes, because every figure reads `var(--font-num)`.

**Mono roles.** Geist Mono at 13/18 (14/20 in the palette), weight 400 (500 for keycaps, 600 for index numerals), `letter-spacing: 0`, `font-variant-numeric: tabular-nums`. It is used for addresses, tx hashes, the UTC clock, index numerals ("01"), window labels in cells ("5m") and the wordmark slash. It is never used for prices.

### 2.3 Radius scale (concentric)

```css
@theme {
  --radius-xs: 3px;    /* bar ends, meter fills */
  --radius-sm: 6px;    /* chips, keycaps (5), lane markers, board tiles under 64px */
  --radius-md: 8px;    /* inner cells, wells, board tiles 64px and up */
  --radius-ctl: 10px;  /* buttons, inputs, search trigger, segmented track, tooltips */
  --radius-lg: 14px;   /* every tile, pane and frame (the rounded square, kept from v3) */
  --radius-xl: 18px;   /* command palette */
  --radius-pill: 999px;/* v3 alias; v4 uses it nowhere */
}
```

- Inner radius equals outer radius minus padding. A tile (14) with 6px padding holds a well of 8. A segmented track (10) with 3px padding holds a thumb of 7. A lane (14) with a 4px inset hover plate gets 10.
- **Token avatars are rounded squares everywhere**, at radius `round(size × 0.24)`: 20→5, 24→6, 28→7, 32→8, 36→9, 40→10, 48→12, 56→13. No circles anywhere in the UI.

### 2.4 Borders, materials, shadows

Rings are box-shadows, never `border`, so radii stay crisp and state changes never shift layout.

```css
:root {
  /* M1 Pane: the default content surface */
  --mat-pane: 0 0 0 1px var(--color-line), inset 0 1px 0 rgb(255 255 255 / 0.035);
  /* M2 Instrument: hero tiles (identity bar, market deck, podium) */
  --mat-instrument: 0 0 0 1px var(--color-line-strong), inset 0 1px 0 rgb(255 255 255 / 0.06), 0 1px 2px rgb(0 0 0 / 0.4);
  /* M3 Black-glass frame: chart pane, bottom tables, Markets (Liquid) */
  --mat-frame: 0 0 0 1px rgb(255 255 255 / 0.075);
  /* M4 Well: recessed displays inside tiles */
  --mat-well: inset 0 0 0 1px var(--color-line-faint), inset 0 1px 2px rgb(0 0 0 / 0.35);
  /* Floating layers: neutral black, never coloured */
  --shadow-float: 0 12px 32px rgb(0 0 0 / 0.5);
  --shadow-modal: 0 24px 64px rgb(0 0 0 / 0.55);
  /* Selected and focus: solid gold rings, never a glow */
  --ring-selected: 0 0 0 1px var(--color-accent-line);
  --ring-focus: 0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-accent-line);
}
@media (min-resolution: 2dppx) { :root { --mat-frame: 0 0 0 0.5px rgb(255 255 255 / 0.16); } }

/* M5 Glass: the functional layer ONLY (stuck top bar, palette, chart scrub readout, tooltips, popovers) */
.glass {
  background: rgb(17 17 19 / 0.74);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  backdrop-filter: saturate(180%) blur(20px);
  box-shadow: inset 0 0 0 0.5px rgb(232 232 237 / 0.11);
}
@media (prefers-reduced-transparency: reduce) { .glass { background: #17171a; -webkit-backdrop-filter: none; backdrop-filter: none; } }
@supports not (backdrop-filter: blur(1px)) { .glass { background: rgb(17 17 19 / 0.96); } }

@layer base {
  :focus-visible { outline: none; box-shadow: var(--ring-focus); border-radius: 6px; }
  ::selection { background: rgb(227 173 75 / 0.30); }
  button { cursor: pointer; }
}
```

There is no grain, noise or dot texture. Texture comes only from data: strokes, tick rulers, depth fills and board heat.

### 2.5 Motion tokens

```css
@property --p { syntax: "<number>"; inherits: true; initial-value: 0; }   /* bar and fill share, 0..1 */

:root {
  --dur-hover: 100ms;  --dur-fast: 150ms;  --dur-fade: 160ms;  --dur-row: 180ms;
  --dur-state: 240ms;  --dur-move: 320ms;  --dur-roll: 360ms;  --dur-wipe: 520ms;
  --dur-enter: 600ms;  --dur-flash: 900ms;
  --ease-std: cubic-bezier(0.4, 0, 0.6, 1);          /* Apple's most-used curve */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);         /* Axiom expo-out */
  --ease-highlight: cubic-bezier(0.22, 1, 0.36, 1);  /* thumbs, bars, underlines, roll */
  --ease-strong: cubic-bezier(0.86, 0, 0.07, 1);     /* Hut 8: entrance and wipe */
  --ease-nav: cubic-bezier(0.28, 0.11, 0.32, 1);     /* Apple nav material */
  --spring-snappy: linear(0, 0.075, 0.233, 0.410, 0.573, 0.707, 0.809, 0.884, 0.934, 0.967, 0.987, 0.998, 1.004, 1.006, 1.006, 1.005, 1.004, 1.003, 1.002, 1.002, 1);
  --spring-snappy-dur: 490ms;
}
@supports not (animation-timing-function: linear(0, 1)) { :root { --spring-snappy: cubic-bezier(0.16, 1, 0.3, 1); } }
```

**What may animate:** opacity, transform, color, background-color, box-shadow colour, `--p` (only through `transform: scaleX`) and clip-path (the chart wrapper only). Nothing animates width, height, top or left on in-flow elements. The only exception is the category-tab underline, which is absolutely positioned and animates `transform` and `width`.

---

## 3. The tile ("rounded square") recipe

There are five materials, all at a 14px outer radius. Every page uses at least three of them. This ends v3's "one skin" problem. Put this CSS in `@layer components` in `globals.css`. The single-purpose classes are `@utility` so Tailwind variants work.

```css
/* T1 Pane: standard content */
@utility tile {
  position: relative; isolation: isolate;
  background: var(--color-pane); border-radius: 14px; box-shadow: var(--mat-pane);
}
/* T2 Hero or instrument: identity bar, market deck, podium */
@utility tile-hero {
  position: relative; isolation: isolate;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.03), rgb(255 255 255 / 0) 120px), var(--color-raised);
  border-radius: 14px; box-shadow: var(--mat-instrument);
}
/* T3 Flush: a head plus a scrolling body, no padding (lanes, rails, lists) */
@utility tile-flush {
  display: flex; flex-direction: column; min-height: 0;
  background: var(--color-pane); border-radius: 14px; box-shadow: var(--mat-pane); overflow: clip;
}
/* T4 Frame: black-glass hairline frame (chart, bottom tables, Markets) */
@utility tile-frame {
  display: flex; flex-direction: column; min-height: 0;
  background: transparent; border-radius: 14px; box-shadow: var(--mat-frame); overflow: clip;
}
/* T5 Well: recessed inner display, always nested (14 - 6 = 8) */
@utility well {
  background: var(--color-well); border-radius: 8px; box-shadow: var(--mat-well);
}
/* v3 alias so existing `.panel` markup gets T1 */
@utility panel {
  position: relative; background: var(--color-pane); border-radius: 14px; box-shadow: var(--mat-pane);
}

@layer components {
  /* A scrolling body inside T3/T4. Locked desks only (see 6.0); in page flow it never scrolls. */
  .pane-body { flex: 1; min-height: 0; }
  .desk-locked .pane-body {
    overflow-y: auto; overscroll-behavior: contain;
    scrollbar-width: thin; scrollbar-color: rgb(255 255 255 / 0.12) transparent;
  }

  /* Collapsed hairline grid inside one tile (Shift5): no doubled lines */
  .cell-grid { display: grid; overflow: clip; border-radius: inherit; }
  .cell-grid > * { padding: 14px 16px 12px; box-shadow: 1px 0 0 0 var(--color-line), 0 1px 0 0 var(--color-line); min-width: 0; }

  /* Pane header: earns its height by holding controls */
  .pane-head {
    display: flex; align-items: center; gap: 16px; min-height: 48px; padding: 0 12px 0 16px;
    box-shadow: inset 0 -1px 0 var(--color-line);
  }
  .pane-title { font: 600 15px/20px var(--font-sans); letter-spacing: -0.01em; color: var(--color-ink); white-space: nowrap; }
  .pane-title .sub { font-weight: 500; color: var(--color-ink-3); margin-left: 6px; }
  .pane-title .count { font-family: var(--font-num); font-variant-numeric: tabular-nums; font-weight: 500; color: var(--color-ink-3); margin-left: 6px; }
  .pane-head .tools { margin-left: auto; display: flex; align-items: center; gap: 8px; }

  /* Rail: one tall T1 of hairline sections with sticky heads (GMGN, Birdeye) */
  .rail { display: flex; flex-direction: column; min-height: 0; }
  .desk-locked .rail { overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .rail > section { padding: 0 16px 16px; box-shadow: inset 0 -1px 0 var(--color-line); }
  .rail > section > header {
    position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 12px;
    height: 48px; margin: 0 -16px 4px; padding: 0 16px; background: var(--color-pane);
  }
  .rail > section > header h3 { font: 600 15px/20px var(--font-sans); letter-spacing: -0.01em; }
  .rail > section > header h3 span { font-weight: 500; color: var(--color-ink-3); margin-left: 6px; }
  .rail > section > header .tools { margin-left: auto; }

  /* T6 Compact terminal card: a row inside a T3 lane (Padre and Axiom anatomy, within taste rules) */
  .tcard {
    position: relative; display: grid; grid-template-columns: 56px minmax(0, 1fr) auto;
    column-gap: 14px; row-gap: 4px; padding: 14px 16px; min-height: 92px;
    box-shadow: inset 0 -1px 0 var(--color-line);
  }
  .tcard::before { content: ""; position: absolute; inset: 4px; border-radius: 10px; background: var(--color-hover);
    opacity: 0; transition: opacity var(--dur-hover) linear; z-index: -1; }
  .tcard:hover::before, .tcard:focus-visible::before { opacity: 1; }
  .tcard:focus-visible { box-shadow: inset 0 -1px 0 var(--color-line); }
  .tcard:focus-visible::before { box-shadow: inset 0 0 0 1px var(--color-accent-line); }
  .tcard .media { grid-row: 1 / span 3; align-self: start; }
  .tcard .name { font: 600 15px/20px var(--font-sans); letter-spacing: -0.01em; color: var(--color-ink); }
  .tcard .ticker { font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); margin-left: 8px; }
  .tcard .meta { display: flex; gap: 12px; font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }
  .tcard .meta .addr { font-family: var(--font-mono); font-weight: 400; }
  .tcard .facts { display: flex; flex-wrap: wrap; gap: 6px; }
  .tcard .right { grid-column: 3; grid-row: 1 / span 3; display: grid; justify-items: end; align-content: start; gap: 2px; }

  /* Interactive tile states */
  a.tile, a.tile-hero, button.tile, [data-interactive] { transition: box-shadow var(--dur-hover) linear, background-color var(--dur-hover) linear; }
  a.tile:hover, a.tile-hero:hover, [data-interactive]:hover { box-shadow: 0 0 0 1px var(--color-line-strong), inset 0 1px 0 rgb(255 255 255 / 0.05); }
  [aria-selected="true"].tile, [aria-current="true"].tile { box-shadow: var(--ring-selected); }
}
```

**States**

| State | Tile or card | Board tile | Table row |
|---|---|---|---|
| Hover | Ring moves to line-strong over 100ms linear. No lift, no scale. | `inset 0 0 0 1px var(--color-line-hot)` | background `--color-hover`, 100ms |
| Selected | `--ring-selected` | `--ring-selected` | 2px gold left keyline: `box-shadow: inset 2px 0 0 var(--color-accent)` |
| Focus-visible | `--ring-focus` | `--ring-focus` | `--ring-focus` inset (`inset 0 0 0 1px var(--color-accent-line)`) |
| Disabled | opacity .45, no hover | | |

---

## 4. Global chrome

Desktop (1024px and up): a 52px top bar, then the page, then a 36px status bar fixed at the bottom. Mobile: the 52px top bar and the page. On the token page, the existing fixed Watch/Share bar is shown below 1024px only. The status bar and the mobile bar never exist at the same width.

### 4.1 Top bar (`site/topbar.tsx`)

```css
.topbar {
  position: sticky; top: 0; z-index: 40; height: 52px;
  display: grid; grid-template-columns: auto auto 1fr auto; align-items: center; gap: 24px; padding: 0 12px;
  background: var(--color-bg); transition: background-color var(--dur-state) var(--ease-nav);
}
.topbar[data-stuck="true"] { background: rgb(9 9 10 / 0.72); -webkit-backdrop-filter: saturate(180%) blur(20px); backdrop-filter: saturate(180%) blur(20px); }
.topbar[data-stuck="true"]::after {   /* scroll edge instead of a border (HIG) */
  content: ""; position: absolute; inset: 100% 0 auto; height: 16px; pointer-events: none;
  background: linear-gradient(to bottom, rgb(9 9 10 / 0.6), transparent);
}
.wordmark { font: 600 20px/1 var(--font-sans); letter-spacing: -0.03em; color: var(--color-ink); }
.wordmark .slash { font-family: var(--font-mono); font-weight: 400; color: var(--color-accent); margin-left: 1px; }
.navlink { position: relative; height: 52px; display: grid; place-items: center; padding: 0 2px;
  font: 500 14px/20px var(--font-sans); color: var(--color-ink-3); transition: color var(--dur-hover) linear; }
.navlink:hover { color: var(--color-ink-2); }
.navlink[aria-current="page"] { color: var(--color-ink); box-shadow: inset 0 -2px 0 var(--color-ink); }
.search-trigger {
  justify-self: center; width: clamp(240px, 30vw, 440px); height: 36px; border-radius: 10px;
  padding: 0 6px 0 12px; display: flex; align-items: center; justify-content: space-between;
  background: var(--color-well); box-shadow: inset 0 0 0 1px var(--color-line);
  font: 400 14px/1 var(--font-sans); color: var(--color-ink-3); transition: box-shadow var(--dur-hover) linear;
}
.search-trigger:hover { box-shadow: inset 0 0 0 1px var(--color-line-strong); }
```

- `data-stuck` is set by an IntersectionObserver on a 1px sentinel placed directly under the header. On locked desks the page doesn't scroll, so the bar stays solid.
- **Left to right:**
  1. The wordmark `Tell/`, linking to `/`.
  2. Nav links "Markets" (`/`) and "Wallets" (`/w`).
  3. The search trigger, a `<button>` reading "Search tokens, wallets, addresses" with `<kbd>⌘K</kbd>` (`Ctrl K` off Mac) on the right. It has no magnifier icon and is not a pill.
  4. The right cluster: **SOL readout** (token and wallet pages only; the hub hides it because the deck shows SOL). It shows a 20px SOL logo, "SOL" at 13 ink-3, the price in `num-14` ink, and the 24h change in `num-13` coloured. It links to the wrapped SOL token page (`/t/So11111111111111111111111111111111111111112`). Data: `getSolCandles(2)` (already cached "minutes"). Render it inside `<Suspense>` with a fixed 150px-wide empty fallback.
- **Below 640px:** the wordmark, a 36px "Search" text button (radius 10, well background), and "Wallets". The SOL readout is hidden.

### 4.2 Status bar (`site/statusbar.tsx`, new)

```css
.statusbar {
  position: fixed; inset: auto 0 0 0; z-index: 30; height: 36px;
  display: none; align-items: center; gap: 16px; padding: 0 12px;
  background: var(--color-bg); box-shadow: inset 0 1px 0 var(--color-line);
  font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); white-space: nowrap; overflow: hidden;
}
@media (min-width: 1024px) { .statusbar { display: flex; } }
.sb-item { display: inline-flex; align-items: center; gap: 8px; }
.sb-item .v { font-family: var(--font-num); font-variant-numeric: tabular-nums; font-weight: 500; color: var(--color-ink-2); }
.sb-sep { width: 1px; height: 16px; background: var(--color-line); flex: none; }     /* never a dot */
.sb-clock { font-family: var(--font-mono); font-variant-numeric: tabular-nums; color: var(--color-ink-2); min-width: 13ch; }
.sb-push { margin-left: auto; }
/* Drop order when space runs out: keycap hints first, then BTC dominance, then crypto market cap */
@media (max-width: 1439px) { .sb-p3 { display: none; } }
@media (max-width: 1279px) { .sb-p2 { display: none; } }
@media (max-width: 1151px) { .sb-p1 { display: none; } }
```

Every item comes from data Tell already has:

- **Token and wallet pages:**
  - Left: "Fear and greed" with its value and a 48×4 zone meter; "Crypto market cap" (`sb-p1`) with value and change; "BTC dominance" (`sb-p2`) with a %. Source: `getGlobalMarket()`, through `<MarketStatusItems/>`.
  - Right (pushed): "Updated 32s ago", then "UTC 14:02:11", then the keycap hints (`sb-p3`): `<kbd>⌘K</kbd> Search` and `<kbd>1</kbd>–<kbd>4</kbd> Window` (token page only).
- **Hub:**
  - Left: provenance stamps only, so the bar doesn't repeat the deck: "Trending 01:43 UTC GeckoTerminal", "Searches 01:40 UTC CoinGecko" (`sb-p2`), "Launch scan 01:38 UTC GeckoTerminal" (`sb-p1`).
  - Right: the same as above, with the hint reading `1`–`2` Window.
- **"Updated Xs ago"** comes from the page's real timestamp: `r.generatedAt`, `snapshot.generatedAt`, or the trending `asOf`. Its tooltip reads "When Tell built this snapshot from CoinGecko data". It updates every 5s through the shared ticker (8.3). It never flickers.
- The clock is the client's real UTC time, updated every 1s in a leaf component. During SSR it renders an empty 13ch slot, so hydration can't mismatch.
- There is no FPS, latency, viewer count, PnL ticker, "Online" chip or status dot.

### 4.3 Command palette (`site/command.tsx`)

```css
.palette-scrim { position: fixed; inset: 0; z-index: 60; background: rgb(0 0 0 / 0.55); animation: fade 160ms var(--ease-std) both; }
.palette {
  position: fixed; z-index: 61; top: 12vh; left: 50%; translate: -50% 0;
  width: min(760px, calc(100vw - 32px)); max-height: min(560px, 76vh);
  display: grid; grid-template-columns: minmax(0, 1fr) 280px; grid-template-rows: 56px 44px minmax(0, 1fr) 40px;
  border-radius: 18px; overflow: clip; box-shadow: inset 0 0 0 0.5px rgb(232 232 237 / 0.11), var(--shadow-modal);
  animation: pop var(--spring-snappy-dur) var(--spring-snappy) both;
}   /* + .glass, background raised to rgb(17 17 19 / .86) for text-heavy content */
@keyframes pop { from { opacity: 0; transform: translateY(-6px) scale(0.97); } }
@keyframes fade { from { opacity: 0; } }
.palette input { grid-column: 1 / -1; height: 56px; padding: 0 18px; background: transparent;
  box-shadow: inset 0 -1px 0 var(--color-line); font: 400 17px/24px var(--font-sans); letter-spacing: -0.012em;
  color: var(--color-ink); caret-color: var(--color-accent); }
.palette .scopes { grid-column: 1 / -1; display: flex; gap: 20px; padding: 0 18px; box-shadow: inset 0 -1px 0 var(--color-line); }
.palette .list { overflow-y: auto; padding: 6px 0; }
.palette .group { padding: 10px 18px 6px; font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }
.palette .row { height: 52px; margin: 0 8px; padding: 0 10px; border-radius: 10px;
  display: grid; grid-template-columns: 32px minmax(0, 1fr) auto auto; gap: 12px; align-items: center; }
.palette .row[aria-selected="true"] { background: var(--color-hover); box-shadow: inset 2px 0 0 var(--color-accent); }
.palette .preview { grid-row: 2 / 4; grid-column: 2; padding: 16px; box-shadow: inset 1px 0 0 var(--color-line); }
.palette footer { grid-column: 1 / -1; display: flex; gap: 16px; align-items: center; padding: 0 16px;
  box-shadow: inset 0 1px 0 var(--color-line); font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }
@media (max-width: 859px) {
  .palette { top: 0; width: 100vw; max-height: 100dvh; border-radius: 0 0 18px 18px; grid-template-columns: 1fr; }
  .palette .preview { display: none; }
}
```

**Behaviour**

- **Open** with `⌘K`, `Ctrl K` or `/`, ignored while typing in a field. `Esc` closes it.
- **Scope tabs** ("Tokens" and "Wallets") use the detail-tab style. `Tab` switches between them.
- **Empty state:** "Recent" (localStorage key `tell:recent`, at most 6 entries, every access wrapped in try/catch), then "Trending" (the existing `/api/trending`, top 6).
- **Typing:** the existing `/api/search` with its 180ms debounce. Result rows are a 32px rounded-square logo, the name at 14/600 with the symbol at 13 ink-3, MC in `num-14` ink-2, and 24h change in `num-14` coloured.
- **Paste detection:** base58 of 32–44 characters gives two rows, "Open as token" and "Open as wallet", each showing the address in Geist Mono 14 ink-2. If `/api/search?q=<address>` returns a token with that mint, the token row goes first; otherwise the wallet row does. `.sol` names give "Open wallet".
- **Preview pane** (860px and wider): the active result's 48px avatar, name, MC and 24h, plus "Trending #N" if the mint is in the trending list. Below them, `<kbd>↵</kbd> Open` and `<kbd>⌘↵</kbd> New tab`. It only repeats fields the search result already carries.
- **Prefetch:** `router.prefetch('/t/' + mint)` (or `/w/`) runs once a row has been active for 120ms.
- **Footer:** `<kbd>↑</kbd><kbd>↓</kbd> Move`, `<kbd>↵</kbd> Open`, `<kbd>Tab</kbd> Scope`, `<kbd>esc</kbd> Close`.
- `CommandInline` (used on `/w` and on not-found) keeps its API. Restyle it as a 44px input with a 10px radius, a well background, a line ring, and a Geist Mono placeholder.

### 4.4 Pane headers and band heads

- **Pane head:** 48px, a two-tone title ("Trending" in ink, then "on Solana" in ink-3), an optional count, and tools on the right (section 3).
- **Band head** (hub bands 01 and 02, below the desk): a 48px row, sticky at `top: 52px` with background `--color-bg`. It holds a mono index "01" (Geist Mono 13, ink-3), then a 22/28 two-tone heading, with an optional right aside in 13 ink-3.
- **Source stamp** in pane tools: "14:02 UTC", 13px ink-3 mono, with the source in a tooltip. The time and source are separated by a space, never a dot.

### 4.5 Keycaps and shortcuts

```css
kbd {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 22px; height: 22px; padding: 0 6px; border-radius: 5px; background: #18181b;
  box-shadow: inset 0 0 0 1px var(--color-line-strong), inset 0 -1px 0 rgb(255 255 255 / 0.06);
  font: 500 13px/1 var(--font-mono); color: var(--color-ink-2);
}
```

Shortcuts are wired on `keydown` and ignored when the target is an input, textarea, select or contenteditable, or when a modifier other than ⌘/Ctrl is held.

| Key | Action | Where |
|---|---|---|
| `⌘K`, `Ctrl K`, `/` | Open the palette | Everywhere |
| `1` `2` `3` `4` | Window lens 5m, 1h, 6h, 24h | Token page |
| `1` `2` | Window lens 1h, 24h | Hub |
| `D` `W` `M` `Q` | Chart range 1D, 7D, 30D, 90D | Token page |
| `C` `T` `L` | Toggle the Catalysts, Large trades and Levels layers | Token page |
| `J` `K` | Next and previous catalyst | Token page |
| `E` | Expand or collapse the chart/tables split | Token page |
| `Esc` | Unpin the catalyst, close overlays | Everywhere |

Keycaps appear in the status bar, the palette footer and tooltips. They are not permanent chrome beside every control, and they are hidden below 1024px.

### 4.6 Filter and preset bars

- **Category tabs** (GMGN big text tabs) are used in the hub Markets pane.

  ```css
  .tabs-cat { position: relative; display: flex; align-items: stretch; gap: 20px; height: 48px; }
  .tabs-cat button { font: 600 18px/24px var(--font-sans); letter-spacing: -0.014em; color: var(--color-ink-3); transition: color 120ms linear; }
  .tabs-cat button:hover { color: var(--color-ink-2); }
  .tabs-cat button[aria-selected="true"] { color: var(--color-ink); }
  .tabs-detail { position: relative; display: flex; align-items: stretch; gap: 20px; height: 44px; }
  .tabs-detail button { font: 600 14px/20px var(--font-sans); color: var(--color-ink-3); transition: color 120ms linear; }
  .tabs-detail button[aria-selected="true"] { color: var(--color-ink); }
  .tabs-cat .count, .tabs-detail .count { margin-left: 6px; font-family: var(--font-num); font-weight: 500; font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
  .tab-underline { position: absolute; bottom: 0; left: 0; height: 2px; border-radius: 2px 2px 0 0; background: var(--color-ink);
    width: var(--w); transform: translateX(var(--x)); transition: transform var(--dur-state) var(--ease-highlight), width var(--dur-state) var(--ease-highlight); }
  ```

  `--x` and `--w` are measured from the active tab with a ResizeObserver. Counts sit inside the labels ("Large trades 3"). A tab whose count is 0 is not rendered. The default tab is the first one that has data.
- **Preset toggles** (the hub Markets head, and the chart layer toggles):

  ```css
  .preset { height: 32px; padding: 0 12px; border-radius: 8px; font: 500 13px/32px var(--font-sans); color: var(--color-ink-3);
    box-shadow: inset 0 0 0 1px var(--color-line); transition: color var(--dur-hover) linear, box-shadow var(--dur-hover) linear, background-color var(--dur-hover) linear; }
  .preset:hover { color: var(--color-ink-2); }
  .preset[aria-pressed="true"] { color: var(--color-ink); background: var(--color-raised); box-shadow: inset 0 0 0 1px var(--color-accent-line); }
  .preset .count { margin-left: 6px; font-family: var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
  ```

  Hub presets filter fields Tell has: "Liquidity $100K+", "Older than 24h", and "Pump.fun and LetsBonk" (via `launchpadOf`). While one is active, a count shows (for example "14 of 20" in `num-13` ink-3). Presets persist in localStorage (try/catch). There are no P1/P2/P3 presets and no quick-buy amounts.

---

## 5. Components

### 5.1 Stats

**Keyline stat** (from Apple), used in the market deck and in wallet value cells:

```css
.kstat { padding-top: 12px; box-shadow: inset 0 1px 0 var(--color-line-strong); min-width: 0; }
.kstat dt { font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); white-space: nowrap; }
.kstat dd { margin: 4px 0 0; }              /* value: num num-22 (num-32 for a lead stat) */
.kstat .viz { margin-top: 10px; }
.kstat .sub { margin-top: 6px; font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }   /* wraps, never truncates */
```

**Identity-bar pair** (from pump.fun and GMGN):

```css
.pair { display: grid; gap: 2px; min-width: 0; align-content: center; }
.pair dt { font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); white-space: nowrap; }
.pair dd { margin: 0; }                      /* num num-17 ink; tone attr recolours */
.pair dd[data-tone="warn"] { color: var(--color-warn); }
.pair dd[data-tone="down"] { color: var(--color-down); }
.pair .viz { margin-top: 6px; width: 96px; height: 14px; display: flex; align-items: center; }
.pair .line2 { font: 500 13px/18px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
```

Pairs are separated by 24px gaps with no dividers. Micro-visuals are at most 14px tall.

**Tokenomics cell** (from Axiom's Token Info grid): a `cell-grid` with 3 columns inside the rail.

```css
.tk b { display: block; }                    /* num num-22 */
.tk b[data-tone="warn"] { color: var(--color-warn); }
.tk b[data-tone="down"] { color: var(--color-down); }
.tk span { font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }
.tk .bar { height: 3px; margin-top: 10px; border-radius: 2px; background: var(--color-line); overflow: hidden; }
.tk .bar > i { display: block; height: 100%; background: currentColor; transform-origin: left; transform: scaleX(var(--p)); color: var(--color-ink-3); }
```

The bar shows the value against its threshold where one exists. It takes the tone colour only once the value is past the threshold.

### 5.2 Big figures (`ui/figure.tsx`)

```tsx
<Figure value={187_620_000} size={40} hero />   // <span class="num num-40 text-ink-hi">$187.6<span class="fig-unit">M</span></span>
<Money value={75418.32} size={48} hero />        // <span class="num num-48 text-ink-hi">$75,418<span class="fig-frac">.32</span></span>
<Price v={0.0000021288} hero size={40} />        // <span class="num num-40"><span class="fig-lead">$0.0</span><sub class="zsub">5</sub>2128</span>
<Signed value={-0.57} />                         // <span class="num text-down">−0.57%</span>  (U+2212; null renders nothing)
```

- Fractions and the `$0.0` lead are dimmed **only on hero figures**, never in tables.
- **Price rule:** values ≥ $0.001 use the existing `fmtPrice`. Below that, count the zeros after "0.", render `$0.0<sub>{zeros}</sub>{4 significant digits, trailing zeros trimmed}`, and set `aria-label` to the full decimal. This replaces the unicode ₅ glyph.
- **Percent precision:** one decimal under 100 and none from 100 up (`+138%`). Zero renders `0.0%` in ink-3 and is never green.

**Roll** (SharpLink masked rise), from `ui/controls.tsx`, client only. Use it on hero figures only: token MC, wallet total and hub SOL.

```css
.roll { display: inline-flex; overflow: hidden; height: 1lh; vertical-align: bottom; }
.roll > span { display: inline-block; }
.roll > span[data-dir="up"]   { animation: roll-up var(--dur-roll) var(--ease-highlight) both; animation-delay: calc(min(var(--i), 8) * 18ms); }
.roll > span[data-dir="down"] { animation: roll-down var(--dur-roll) var(--ease-highlight) both; animation-delay: calc(min(var(--i), 8) * 18ms); }
@keyframes roll-up   { from { transform: translateY(100%); color: var(--color-up); } }
@keyframes roll-down { from { transform: translateY(-100%); color: var(--color-down); } }
```

It renders plain text on first render. Only when the `text` prop changes after mount (because `router.refresh()` returned a different value) are the changed digit characters re-keyed with `data-dir`. Characters are aligned from the right, so decimals line up. If the length changes, the new text is swapped in with no roll. Under reduced motion it is always a plain swap.

**Flash** (pump.fun and Axiom): `useChangeFlash(value)` returns `"flash-up"`, `"flash-down"` or `""` and re-keys the span when a refetched value differs.

```css
@keyframes flash-up { from { color: var(--color-up); } }
@keyframes flash-down { from { color: var(--color-down); } }
.flash-up { animation: flash-up var(--dur-flash) var(--ease-std); }
.flash-down { animation: flash-down var(--dur-flash) var(--ease-std); }
```

Only the text colour flashes; there is no background flash.

### 5.3 Token avatar (`TokenAvatar` in `primitives.tsx`). Superseded by 0.1: no frame; bonding is a word chip with a Meter

```tsx
export function TokenAvatar({ src, symbol, size = 40, graduation, completed, className }:
  { src?: string | null; symbol: string; size?: number; graduation?: number | null; completed?: boolean; className?: string }) {
  const r = Math.round(size * 0.24);
  const framed = graduation != null && !completed;            // only real launchpad_details
  const inset = framed ? (size <= 36 ? 3 : 4) : 0;
  const inner = size - inset * 2;
  // SVG frame: two <rect x=1 y=1 width=size-2 height=size-2 rx=r-1 fill="none" strokeWidth=2>
  //   track:    stroke="rgb(255 255 255 / .10)"
  //   progress: pathLength=100 strokeDasharray=100 strokeDashoffset={100 - graduation} strokeLinecap="butt"
  //             stroke={graduation >= 90 ? "var(--color-accent)" : "rgb(239 235 228 / .85)"}
  //             style={{ transition: "stroke-dashoffset 600ms var(--ease-out)" }}
  // image: absolute, inset, width/height inner, borderRadius max(r - inset, 4), object-cover,
  //        boxShadow "inset 0 0 0 1px rgb(255 255 255 / .08)", loading="lazy"
  // monogram fallback: same box on --color-raised, 2 letters (1 under 28px), 600, max(13px, size*.34), ink-2
}
```

- The `aria-label` reads "Bonding curve 93%" when framed.
- Graduated tokens get no ring. Their identity line says "Graduated Nov 30, 14:02 UTC" instead.
- Tokens without `launchpad_details` get no ring. The hub never shows frames (its rows carry no launchpad data); hub cards show the launchpad name as text.
- **Butt caps**, so the ends never read as dots.

### 5.4 Terminal token card (hub New pools lane)

```
┌──────┐  Bonkfather  BFAT                              Cap  $412K
│ logo │  14m   7xKX…pump   Pump.fun                     Vol  $88.1K
│ 56px │  [Holders 412] [Liq $41K]                       ▕████▏▕██▏ 61 / 22 traders
└──────┘
```

- **Row 1:** name at 15/600, then the ticker at 13 ink-3.
- **Row 2:** pool age (`num-13` ink-2), the short mint in Geist Mono 13 ink-3, and the launchpad word (ink-3). Gaps are 12px, with no separators.
- **Row 3:** fact chips (5.8) for fields that exist on `NewLaunch` only. There are never snipers, insiders or bundlers chips.
- **Right column:** "Cap" (13 ink-3) with `num-15` ink (labelled "FDV" when the value is an FDV); "Vol" with `num-15` ink-2; then a 64×4 SplitBar of buyers against sellers with "61 / 22 traders" in `num-13`, coloured up and down. If wallet counts are null, use buys against sells labelled "trades".
- The whole card is a link to `/t/[mint]`, with no buy button. Cards absent from the previous render enter with `row-in` (section 8).

### 5.5 Tables (holders, large trades, pools, Markets, wallet holdings)

Each row is its own grid, so the depth fill can span the full row with a transform.

```css
.gtable { --cols: 1fr; position: relative; }
.gtable .gt-head, .gtable .gt-row { display: grid; grid-template-columns: var(--cols); align-items: center; }
.gtable .gt-head { position: sticky; top: 0; z-index: 2; height: 36px; background: var(--color-pane);
  box-shadow: inset 0 -1px 0 var(--color-line); font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }
.tile-frame .gtable .gt-head { background: var(--color-bg); }
.gtable .gt-head > * { padding: 0 12px; text-align: right; white-space: nowrap; }
.gtable .gt-head > [aria-sort] { color: var(--color-ink-2); }
.gtable .gt-head .sort { font-family: var(--font-mono); margin-left: 4px; }        /* "↓" or "↑" text glyph */
.gtable .gt-row { position: relative; isolation: isolate; min-height: var(--row-h, 52px); transition: background-color var(--dur-hover) linear; }
.gtable.compact .gt-row { min-height: 44px; }                                       /* single-line tables */
.gtable .gt-row:hover { background: var(--color-hover); }
.gtable .gt-row[aria-selected="true"] { box-shadow: inset 2px 0 0 var(--color-accent); }
.gtable .gt-row > * { padding: 8px 12px; text-align: right; min-width: 0; }
.gtable .gt-row > :first-child, .gtable .gt-head > :first-child { text-align: left; padding-left: 16px; }
.gtable .gt-row > :last-child, .gtable .gt-head > :last-child { padding-right: 16px; }
.gtable .p { display: block; font: 500 14px/20px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink); }
.gtable .s { display: block; font: 500 13px/18px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
.gtable .dim .p { color: var(--color-ink-2); }                                       /* supporting columns */
.gtable .sorted { background: rgb(255 255 255 / 0.018); }                            /* awwwards tinted summary column */
/* Depth fill (Hyperliquid): the row's share of the column total, as --p 0..1 on the row */
.gtable .gt-row::before { content: ""; position: absolute; inset: 4px auto 4px 0; width: 100%; z-index: -1;
  transform-origin: left; transform: scaleX(var(--p, 0)); background: var(--tone, rgb(255 255 255 / 0.045));
  border-radius: 0 6px 6px 0; pointer-events: none; transition: transform var(--dur-state) var(--ease-highlight); }
```

- Row height is 52px for two-line rows (48px on compact-height desks; see 6.0) and 44px for single-line rows (holders, trades, pools).
- There are no row borders. Hover is the only separator inside a pane, and the header hairline stays.
- Numbers are right-aligned and tabular. Primary columns (cap, change) are ink; supporting columns (volume, liquidity, FDV) are ink-2.
- **Two-line cells** (GMGN, Fomo): cap over change, volume over traders, and trades over buys/sells coloured.
- **Depth tones:**

  | Table | Fill means | `--tone` |
  |---|---|---|
  | Hub Markets | volume share | default (white 4.5%) |
  | Holders | share of supply | default; the selected row uses `rgb(227 173 75 / .10)` |
  | Large trades | size against the largest trade | `color-mix(in oklab, var(--color-up) 12%, transparent)` (or down) |
  | Wallet holdings | share of the wallet | default |

- **Index column:** Geist Mono 13 ink-3, two digits ("01").
- **Empty cell:** the cell renders nothing. A column with no data in any row is not rendered. Never use "n/a", "–" or "--".

### 5.6 Segmented controls, window cells, lens control

**Segmented**: equal-width segments with a CSS-only thumb.

```css
.seg { --n: 2; --i: 0; position: relative; display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr;
  height: 36px; padding: 3px; border-radius: 10px; background: var(--color-well); box-shadow: inset 0 0 0 1px var(--color-line); }
.seg.sm { height: 32px; }
.seg button { position: relative; z-index: 1; min-width: 44px; padding: 0 12px; border-radius: 7px;
  font: 600 13px/1 var(--font-sans); font-variant-numeric: tabular-nums; color: var(--color-ink-3); white-space: nowrap; transition: color 120ms linear; }
.seg button:hover { color: var(--color-ink-2); }
.seg button[aria-pressed="true"] { color: var(--color-ink); }
.seg .thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n)); border-radius: 7px;
  transform: translateX(calc(var(--i) * 100%)); background: var(--color-press);
  box-shadow: 0 0 0 1px var(--color-line-strong), inset 0 1px 0 rgb(255 255 255 / 0.06);
  transition: transform var(--dur-state) var(--ease-highlight); }
/* Primary, inverted (Apple tabnav): at most ONE per screen. It is the hub window lens and the mobile token lens. */
.seg.primary .thumb { background: var(--color-ink); box-shadow: none; }
.seg.primary button[aria-pressed="true"] { color: #0b0b0c; }
```

The component sets `style={{ "--n": options.length, "--i": activeIndex }}`.

**Window cells** (GMGN, Birdeye, Fomo), at the top of the token rail's Flow section. On desktop they *are* the token's lens control:

```css
.win { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 4px; border-radius: 12px; background: var(--color-well); box-shadow: var(--mat-well); }
.win button { height: 56px; border-radius: 8px; display: grid; place-content: center; gap: 2px; transition: background-color var(--dur-hover) linear; }
.win button:hover { background: var(--color-hover); }
.win button[aria-pressed="true"] { background: var(--color-raised); box-shadow: 0 0 0 1px var(--color-line-strong), inset 0 1px 0 rgb(255 255 255 / 0.05); }
.win button:disabled { opacity: 0.45; cursor: default; }
.win .k { font: 500 13px/18px var(--font-mono); color: var(--color-ink-3); }
.win .v { font: 500 15px/20px var(--font-num); font-variant-numeric: tabular-nums; }   /* price change in that window, coloured */
```

A window with no data renders the button disabled, showing only its label and no value text.

### 5.7 Tooltips (`Term`, restyled)

- **Trigger:** `text-decoration: underline solid 1px rgb(255 255 255 / 0.18); text-underline-offset: 4px; cursor: help`. On hover or focus the decoration colour goes to `/0.4`. The underline is solid, never dotted.
- **Panel:** `.glass` with max-width 280px, padding 10px 12px, radius 10px, `box-shadow: inset 0 0 0 0.5px rgb(232 232 237 / .11), var(--shadow-float)`. Text is 13/18 weight 400 ink-2; numbers inside use `.num` in ink.
- **Motion:** it opens after a 250ms hover delay, or immediately on focus, with opacity 0→1 and `translateY(4px)`→0 over 150ms `--ease-out`.
- Values never carry tooltips. Use at most three `Term`s per pane.

### 5.8 Chips and safety checks

```css
/* Fact chip: outlined; only the value takes colour, and only past a threshold */
.fact { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border-radius: 6px;
  box-shadow: inset 0 0 0 1px var(--color-line); font: 500 13px/1 var(--font-sans); color: var(--color-ink-3); white-space: nowrap; }
.fact b { font-family: var(--font-num); font-weight: 500; font-variant-numeric: tabular-nums; color: var(--color-ink-2); }
.fact b[data-tone="warn"] { color: var(--color-warn); }
.fact b[data-tone="down"] { color: var(--color-down); }
/* Word chip: "Trending #14", "Meteora", "Pump.fun". Never a tinted fill. */
.wchip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border-radius: 6px;
  background: var(--color-raised); font: 500 13px/1 var(--font-sans); color: var(--color-ink-2); white-space: nowrap; }
.wchip.gold { color: var(--color-accent); }     /* only "Trending #N" */

/* Safety check row (Birdeye severity) */
.check { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; padding: 12px 0 12px 12px; box-shadow: inset 0 -1px 0 var(--color-line); }
.check[data-level="danger"]  { box-shadow: inset 2px 0 0 var(--color-down), inset 0 -1px 0 var(--color-line); }
.check[data-level="caution"] { box-shadow: inset 2px 0 0 var(--color-warn), inset 0 -1px 0 var(--color-line); }
.check .t { font: 500 14px/20px var(--font-sans); color: var(--color-ink); }
.check .v { font: 500 14px/20px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-2); }
.check[data-level="danger"] .v { color: var(--color-down); }
.check[data-level="caution"] .v { color: var(--color-warn); }
.check .why { grid-column: 1 / -1; font: 400 13px/18px var(--font-sans); color: var(--color-ink-3); }   /* issues only, one line */
```

**Thresholds** come from `risk.ts` (and are not reinvented):

| Metric | Warn | Down |
|---|---|---|
| Top 10 share | ≥ 30% | ≥ 50% |
| Sell impact | `IMPACT_CAUTION` (6%) | `IMPACT_DANGER` (20%) |
| Creator share | ≥ 5% | ≥ 15% |

Mint and Freeze show **down** when Active and ink-2 when Revoked. There are no icons, ticks, crosses or tinted boxes.

### 5.9 Buttons and links

```css
.btn { display: inline-flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; border-radius: 10px;
  font: 500 14px/1 var(--font-sans); letter-spacing: -0.006em; white-space: nowrap;
  transition: background-color var(--dur-hover) linear, box-shadow var(--dur-hover) linear; }
.btn.sm { height: 32px; padding: 0 12px; }
.btn-primary { background: var(--color-ink); color: #0b0b0c; }         .btn-primary:hover { background: #fff; }
.btn-gold { background: var(--color-accent); color: var(--color-accent-ink); } .btn-gold:hover { background: var(--color-accent-hi); }   /* max ONE per page: Share */
.btn-quiet { background: var(--color-raised); color: var(--color-ink); box-shadow: inset 0 0 0 1px var(--color-line); }
.btn-quiet:hover { background: var(--color-hover); box-shadow: inset 0 0 0 1px var(--color-line-strong); }
.lnk { color: var(--color-ink-2); transition: color var(--dur-hover) linear; }
.lnk:hover { color: var(--color-ink); }
.lnk .go { font-family: var(--font-mono); color: var(--color-ink-3); margin-left: 4px; display: inline-block; transition: transform var(--dur-fast) var(--ease-out), color var(--dur-fast) linear; }
.lnk:hover .go { transform: translate(2px, -2px); color: var(--color-ink-2); }
```

- External links are words plus a mono `↗`, for example `Solscan ↗`, `CoinGecko ↗`, `GeckoTerminal ↗`.
- Copy is the word "Copy", which reads "Copied" for 1200ms.
- There are no icon-pack glyphs anywhere.

### 5.10 Chart (`chart/price-chart.tsx`, Lightweight Charts v5)

The v3 bug is fixed here: a CSS variable can't be used in a canvas font string, so resolve the real family name.

```ts
import { CHART } from "@/lib/theme";
import { fmtAxisPrice } from "@/components/ui/figure";

const famOf = () => getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim() || "Archivo, sans-serif";
const chart = createChart(el, {
  autoSize: true,
  layout: {
    background: { type: ColorType.Solid, color: "transparent" },
    textColor: CHART.text, fontFamily: famOf(), fontSize: 13,
    attributionLogo: true,   // TradingView licence: visible logo kept (styled to opacity .5 via the #tv-attr-logo id)
    panes: { separatorColor: CHART.separator, separatorHoverColor: "rgba(255,255,255,0.12)", enableResize: false },
  },
  grid: { vertLines: { visible: false }, horzLines: { color: CHART.grid, style: LineStyle.Solid } },
  rightPriceScale: { borderVisible: false, entireTextOnly: true, minimumWidth: 76, scaleMargins: { top: 0.16, bottom: 0.22 } },
  timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 7, minBarSpacing: 2,
               fixLeftEdge: true, lockVisibleTimeRangeOnResize: true },
  crosshair: {
    mode: CrosshairMode.Magnet,
    vertLine: { color: CHART.crossV, width: 1, style: LineStyle.Solid, labelBackgroundColor: CHART.labelBg },
    horzLine: { color: CHART.crossH, width: 1, style: LineStyle.Solid, labelBackgroundColor: CHART.labelBg },
  },
  localization: { priceFormatter: (v: number) => fmtAxisPrice(v, unit) },
});
document.fonts.ready.then(() => chart.applyOptions({ layout: { fontFamily: famOf() } }));

const up = lastClose >= firstOpen;
const area = chart.addSeries(AreaSeries, {
  lineColor: up ? CHART.up : CHART.down, lineWidth: 2,
  topColor: up ? CHART.upArea : CHART.downArea, bottomColor: CHART.areaEnd,
  priceLineVisible: false, lastValueVisible: true,
  crosshairMarkerVisible: false,             // its marker is a circle, which is banned
});
const candles = chart.addSeries(CandlestickSeries, { upColor: CHART.up, downColor: CHART.down,
  wickUpColor: CHART.up, wickDownColor: CHART.down, borderVisible: false, priceLineVisible: false, lastValueVisible: true });
const vol = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
chart.priceScale("vol").applyOptions({ visible: false, scaleMargins: { top: 0.84, bottom: 0 } });
// per bar: color: c.close >= c.open ? CHART.upVol : CHART.downVol

area.createPriceLine({ price: firstOpen, color: CHART.ref, lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: false, title: "" });
// Levels layer: solid lines, labels ONLY on the axis (no in-plot titles, so nothing collides)
levels.forEach((l) => area.createPriceLine({ price: l.price, color: CHART.level, lineWidth: 1, lineStyle: LineStyle.Solid,
  axisLabelVisible: true, axisLabelColor: CHART.labelBg, axisLabelTextColor: CHART.levelText, title: "" }));
// NO createSeriesMarkers anywhere: every marker is an HTML rounded square in the lane (7.1).
```

**`fmtAxisPrice(v, unit)`**, exported from `ui/figure.tsx`. It never uses unicode subscripts, because canvas text can't rely on them.

```ts
export function fmtAxisPrice(v: number, unit: "mc" | "price"): string {
  if (!Number.isFinite(v)) return "";
  if (unit === "mc") return fmtCompactUsd(v);                       // "$187.6M", "$1.92B", "$412K"
  if (v >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v >= 0.01) return "$" + v.toFixed(4);
  const decimals = Math.min(12, -Math.floor(Math.log10(v)) + 2);    // 3 significant figures, zeros written out
  return "$" + v.toFixed(decimals);                                  // 2.13e-6 -> "$0.00000213"
}
```

MC is the default chart unit because memecoin traders read market cap.

**Chart pane anatomy** (a T4 frame, top to bottom):

1. **Head row (48px):** the range `.seg` (1D 7D 30D 90D, keys D W M Q), a `.seg.sm` for MC|Price, and a `.seg.sm` for Line|Candles.
2. **Summary line (32px):** the takeaway, as the Apple Charts HIG asks. It is 15px weight 400 ink-2, with numbers in `num-15` ink. Atoms are 16px apart, for example "Down 0.6% over 24h   High $0.0₅22   Low $0.0₅20", all computed from the loaded candles. The **layer toggles** sit on the right: `.preset` "Catalysts 12", "Large trades 3" and "Levels 2" (keys C T L). Catalysts and Levels are on by default and Large trades is off. A toggle with a count of 0 is not rendered.
3. **Plot:** an area with background `var(--color-well)`, radius 10px, inset 6px inside the frame. It wipes in on range or type change (8.1).
4. **Catalyst lane (44px; 76px while Large trades is on):** see 7.1.

**Skeleton:** until the canvas mounts, the plot well shows a **server-rendered SVG sparkline of the same candles** at full size (1.5px stroke, colour by direction, no area), so the layout never shifts. Load the chart with `next/dynamic(() => import(...), { ssr: false })`.

**Scrub readout:** a `.glass` box at the top-left of the plot (radius 10px, padding 8px 12px, 13px text) reading "14:00 UTC Nov 30   Price $0.0₅2131   Cap $187.6M   Vol $1.2M" with values in `.num` ink. It shows while the crosshair is active. The `subscribeCrosshairMove` handler is throttled through `requestAnimationFrame` and writes to a ref'd DOM node, not React state. During a scrub it also rewrites the identity hero (7.1).

### 5.11 Sparklines, bars and data marks (`ui/viz.tsx`)

| Mark | Spec |
|---|---|
| **Sparkline** | Sizes: tables 120×40, deck SOL well fluid×48, podium 80×28, mobile rows 56×24. Stroke 1.5px with `vector-effect: non-scaling-stroke` and `stroke-linejoin: round`. Area gradient `currentColor` from 0.18 to 0. Colour is the sign of the change. **No baseline and no endpoint mark** (the `baseline` prop is accepted but ignored). Time gaps longer than `gapHours` **break the path**; they are never dashed. Fewer than 6 points draws a line only, at its true x extent. No data renders `empty` or nothing, never a flat fake line. A path built from coarse change windows carries the tooltip "Shape from GeckoTerminal's change windows". |
| **SplitBar** | 6px (4px in cards), 2px canvas gap, outer ends radius 3 and inner ends square, up against down. If both sides are 0, show a track only (`--color-line-faint`). If either side is null, draw nothing. |
| **Meter** | 6px (4px in pairs), track `rgb(255 255 255/.07)` at radius 3. The fill is full width with `transform: scaleX(var(--p))` from the left. If 0 < p < 2% of the track, render a 2px-wide rectangle with radius 1 instead (no round blob). Zero has no fill. |
| **DistributionBar** | 12px tall, radius 4 on the outer ends, 2px canvas gaps, monochrome ramp (`COLORS.ramp`). **Direct labels** sit under each segment: the label at 13 ink-3 over the value in `num-15` ink. Segments under 8% merge into "Other". No legend swatches. |
| **ShareBar** (existing API) | Same look as DistributionBar. A new optional `labels` prop turns on direct labels. |
| **TickRuler** (Zirka) | One bar per hour for 24 hours, from real candle volume aggregated to hours. Default 96×14 (2px bars on a 4px pitch); a `size="lg"` variant is 144×22 (3px bars, 6px pitch). Height is `max(2, v/max × H)`. Past hours are `ink-4`, the latest hour is `ink-2`, and hours with no volume are 1px. Hovering a bar shows the tooltip "Volume 13:00 to 14:00 UTC $412K". With fewer than 12 hours of data it is not rendered. |
| **StrokeField** (DeepBook) | One 3px stroke per item on a 5px pitch, sorted by change in the window, descending. Height is `6 + log10(1+vol)/log10(1+maxVol) × (H − 6)`. Gainers rise from a 1px `line` baseline in up at 75%; losers hang below it in down at 75%. It is server-rendered once per window, and the variants switch through `data-win` (7.3). |
| **ZoneMeter** (fear and greed) | A track (180×10 in the deck, 48×4 in the status bar) of 5 zones with 2px gaps: down, warn, ink-4, up at 60%, up, each at 0.35 alpha. The active zone (by CoinGecko's `key`, never derived from the value) is at 1.0. A 2×(H+6) ink marker sits at the value. |
| **DivergingBar** | A 1px ink-4 centre axis with 6px bars growing left (down) or right (up), radius 3 on the outer end. |
| **RangeBar** | A 4px solid `ink-4` track (no gradient), a fill from low to the value in ink-3, and a 2×12 ink tick at the value. |

`Delta` keeps its export but renders `Signed`: no triangle, and `null` renders nothing.

---

## 6. Page layouts

### 6.0 Shared frame and the desk lock

```css
.desk { padding: 12px; display: grid; gap: 8px; }
@media (min-width: 1024px) and (min-height: 720px) {
  .desk-locked { height: calc(100dvh - 52px - 36px); min-height: 0; overflow: hidden; }
}
@media (min-width: 1024px) and (max-height: 859px) { :root { --row-h: 48px; --deck-h: 96px; --idbar-h: 80px; } }
:root { --row-h: 52px; --deck-h: 116px; --idbar-h: 88px; }
```

- Locked pages (hub desk, token workspace) always put both classes on the desk: `class="desk desk-locked"`. The fixed height only takes effect inside the media query above, so the lock is pure CSS with no JS. Outside the query, the internal-scroll rules have no height to work against, so panes take their content height.
- When the viewport is under 1024px wide or under 720px tall, the desk is **not locked**. It flows as a normal page, panes take their natural height, `.pane-body` and `.rail` don't scroll internally, and nothing clips.
- **Scroll rule:** at most **one** internal scroll region per column.
- The fixed status bar sits outside the desk. `body` has 36px of bottom padding (2.2), so it never covers content. The page scrolls only to reach the footer under the desk.
- Content max-width is `1680px` (centred) on the hub and wallet. The token desk is full-bleed with 12px padding.

### 6.1 Home market hub, 1440×900

The first viewport is the desk. Bands 01 and 02 follow below it and scroll with the page.

```
0                                                                                                        1440
+--------------------------------------------------------------------------------------------------------+
| Tell/   Markets  Wallets          [ Search tokens, wallets, addresses              ⌘K ]                   |  52 (no SOL here)
+--------------------------------------------------------------------------------------------------------+
| +-- MARKET DECK  T2 tile-hero, 116 (96 compact), 5 cells, each a different form ----------------------+ |
| | +- WELL ------------------------+ Fear and greed     | Crypto market       | Trending up  | New pools    | |
| | | [◼] SOL                       | 64  Greed          | $3.21T  +0.8%       | 14  6        | 37           | |
| | | $231.40  +2.1%   ╱╲_╱‾╲╱‾‾    | ▕██▕██▕██▕█▏▕  ▏   | ▕██████▓▓░░▏        | ||||╻|╻ ╹╹|  | ▕████▓▓░▏    | |
| | | (num-32)     (fluid×48 spark) | (zone gauge 180)   | BTC 57%  SOL 3%     | up / down    | Pump LetsBonk| |
| | +-------------------------------+                    | (dominance bar)     | (strokes)    | (split bar)  | |
| +-----------------------------------------------------------------------------------------------------+ |
| +-- MARKETS  T4 frame, 7 of 12 cols ----------------------------+ +-- BOARD  T1, 5 of 12 cols --------+ |
| | Trending  Gainers  Most bought  Searched   [1h|24h]  presets  | | Board  20 trending  Change 24h    | |
| | #  Token             Last 24h    Cap      Volume    Trades    Liq | +---------+---------+-----+-----+ | |
| |                                  Change   Traders   Buys/sells    | |[◼] BONK |[◼] WIF  |POP  |MEW  | | |
| | 01 [◼] Bonk  BONK    ~~~~~~~~~   $1.9B    $5.4M     105K    $1.4M | | +6.1%   | −3.2%   |+12% |−1%  | | |
| |        Meteora 3.5y              +6.1%    3.2K      61K/44K ▬▬▭   | |Vol $9M  |Vol $7M  +-----+-----+ | |
| |    (depth fill = volume share; 52px rows; 10 visible)         | | +---------+---------+ ... 2x1 ... | |
| |    (rows 11-20 in the pane's internal scroll)                 | | ... 1x1 tiles, stretch to fill ...| |
| |                                                               | |-----------------------------------| |
| |                                                               | | readout 44: 20 trending $412M 14 up| |
| +---------------------------------------------------------------+ +-----------------------------------+ |
|                                                                                                        |
| 01 Movers and launches  podium, new pools that cleared the bar, where tokens came from   (band head)  |
| +-- TOP GAINER  T2 ------+ +-- MOST BOUGHT  T2 -----+ +-- NEWEST POOL  T2 ----+                        |
| | [◼48] POPCAT  +48.2%   | | [◼48] ABC  +1.2K net   | | [◼48] XYZ  14m        |   (4/4/4, 148px)        |
| +------------------------+ +------------------------+ +-----------------------+                        |
| +-- NEW POOLS  T3 lane, 8 cols (tcards in 2 columns, 6 shown) --+ +-- LAUNCHPADS  T1, 4 cols ---------+ |
| | [frame?] Name TICK  14m 7xKX…pump  Cap $412K  ▕██▏ 61/22      | | Pump.fun   12 trending  ▕████▏ 41%| |
| | ... "Show all 24" quiet button                                | | LetsBonk ...   Other mints ...    | |
| +---------------------------------------------------------------+ +-----------------------------------+ |
| 02 Attention and narratives  where searches and price disagree                                        |
| +-- ATTENTION VS PRICE  T1, 6 cols ----+ +-- NARRATIVES  T1, 3 cols --+ +-- NEWS  T1, 3 cols --------+ |
| | Searched more | Moved more            | | share bar + rows w/ meter  | | 14:02  Headline … ↗       | |
| +--------------------------------------+ +----------------------------+ +----------------------------+ |
+--------------------------------------------------------------------------------------------------------+
| Trending 01:43 UTC GeckoTerminal | Searches 01:40 UTC CoinGecko |    Updated 32s ago  UTC 14:02:11  ⌘K Search  1–2 Window |  36
+--------------------------------------------------------------------------------------------------------+
```

**Desk grid**

```css
.hub-desk { grid-template-columns: repeat(12, minmax(0, 1fr)); grid-template-rows: var(--deck-h) minmax(0, 1fr); }
.hub-desk > .deck { grid-column: 1 / -1; }
.hub-desk > .markets { grid-column: span 7; }
.hub-desk > .board-pane { grid-column: span 5; }
@media (max-width: 1279px) { .markets .col-liq, .markets .col-spark { display: none; } }
@media (max-width: 1023px) { .hub-desk { display: flex; flex-direction: column; gap: 12px; padding: 12px 16px; } }
```

**Geometry checks**

- At 1440×900, the desk is 812px tall. Inside the 12px padding that leaves 788px: the deck takes 116 and the gap 8, so the panes get 664. The Markets pane holds the 48px tab row, the 36px head and 10 rows at 52px (520px), with 60px to spare.
- At 1280×800 (compact), the desk is 712px tall, leaving 688px inside the padding. The deck is 96 and the gap 8, so the panes get 584. The Markets pane holds 48 + 32 + 10 rows at 48px (480px), which is exactly 560.
- Below a viewport height of 720, the hub unlocks into page flow.

**Market deck** (`grid-template-columns: 2fr repeat(4, 1.2fr)`; cells use `kstat`; the SOL cell is a `well` with 12px padding). Five cells, five different forms:

1. **SOL well:**
   - Top line: 24px logo and "SOL" at 13 ink-3.
   - Figure: price in `num-32` ink-hi (the LCP element: never animated in) with the change in `num-15`.
   - Sparkline: fluid width × 48 (36 compact), drawn from `getSolCandles(2)` with `solSnapshot`.
2. **Fear and greed:** the value in `num-32`, the label word at 15 ink-2, and the ZoneMeter at 180×10 as the main element. The cell is hidden when the value is null.
3. **Crypto market:** cap in `num-22` with the change in `num-15`. Below it, a 10px dominance DistributionBar (BTC, SOL, Other) with direct labels. On compact desks the labels are hidden, and the bar's `aria-label` carries the values.
4. **Trending up:** "14" in up and "6" in down, both `num-22` with an ink-3 "/" between them. Below them, a StrokeField 160×40 (one stroke per trending token, rendered for both lens windows). This renames "Trending breadth".
5. **New pools:** the count in `num-22`. Below it, a 10px split by launchpad (Pump.fun / LetsBonk / Other) with direct labels. The sub line is the data's own basis string.

Every caption is plain words. There are no Term underlines in the deck.

**Markets pane** (T4 frame; the only internal scroll is the list body)

- **Head row (48px):** category tabs on the left. On the right: the **hub LensControl** (`.seg.primary`, `1h|24h`, the screen's single primary control), then the preset toggles.
- **Column head (36px; 32px compact)**, with these columns:

  ```css
  --cols: 40px minmax(180px, 1.6fr) 128px repeat(2, minmax(96px, 1fr)) minmax(124px, 1fr) 96px;
  ```

  | Column | Contents |
  |---|---|
  | # | Index |
  | Token | 32px rounded-square logo; name at 14/600; line 2 has symbol, venue and age at 13 ink-3 |
  | Last 24h | 120×40 sparkline from `path` (hidden below 1280) |
  | Cap / Change | Cap over the change in the lens window |
  | Volume / Traders | Window volume over buyers+sellers in the window |
  | Trades / Buys / sells | Window trades over "61K / 44K" (up/down), with a 72×4 SplitBar under it. This replaces the Signal chip patchwork. It is never called a volume split. |
  | Liq | Liquidity in ink-2 (hidden below 1280 via `.col-liq`) |

- Header labels carry the window, for example "Change 1h" and "Volume 1h".
- **Rows** are the 24h trending bundle (`loadTrending("24h")`). Its extras carry both `h1` and `h24` for change, trades, buyers and volume, so the lens re-scopes the same rows.

| Tab | What it shows |
|---|---|
| **Trending** | GeckoTerminal's order |
| **Gainers** | The same rows sorted by change in the lens window |
| **Most bought** | Sorted by buyers − sellers in the window, ties broken by buyer share |
| **Searched** | The existing AttentionBoard content: search rank in Geist Mono "#03", Token, price over 24h change, Cap, GT trending rank, Community (SplitBar plus "71% / 29%"), and a 7d sparkline. The "Also top searched" strip becomes a footer row of 24px rounded-square logos with symbols. |

**Board pane** (signature 7.2):

- **Head:** the two-tone title "Board" with "20 trending" in ink-3, and on the right "Change 24h" in 13 ink-3. The window word follows the lens through `data-win` spans. There is no second control.
- **Body:** the board fills the height.
- **Foot:** a 44px readout bar.

**Band 01, Movers and launches**

- **Podium:** three T2 tiles of 4 columns each, at least 148px tall. They follow a different anatomy from the deck:
  - a two-tone label ("Top gainer" with "24h" in ink-3);
  - a 48px avatar, the name at 15/600 and the symbol at 13 ink-3;
  - the hero figure in `num-32` (change %, net buyers, or pool age);
  - an 80×28 sparkline on the right.

  These are the former highlight cards: Top gainer, Most bought, and Newest pool (renamed from "Second-newest launch").
- **New pools:** a T3 lane of 8 columns, with tcards in a 2-column grid; 6 are shown, then a "Show all N" quiet button. The pane title is "New pools", with "under 48h, cleared the bar" in ink-3.
- **Launchpads:** a T1 of 4 columns. Each launchpad is an instrument block separated by hairlines:
  - the name at 15/600;
  - "12 trending" in `num-15`;
  - a volume share Meter and %;
  - an up/down SplitBar with "8 / 4";
  - "Median 24h" with its value;
  - the best token as a word chip with its logo;
  - an avatar stack of 20px rounded squares, overlapping by 6px, with a 2px canvas ring.

**Band 02, Attention and narratives**

- **Attention vs price:** T1, 6 columns, with two sub-columns: "Searched more than it moved" and "Moved more than it was searched".
- **Narratives:** T1, 3 columns. It keeps the existing behaviour, including the fallback to volume by DEX. Use a DistributionBar with labels, then rows with a Meter.
- **News:** T1, 3 columns. Rows are 52px: the time in Geist Mono 13 ink-3, the headline at 14 ink (2 lines max), and the source at 13 ink-3 with "↗".

Bands use `content-visibility: auto; contain-intrinsic-size: auto 640px;`. The footer comes after band 02.

### 6.2 Home, 375

```
+-------------------------------------+
| Tell/            [Search]  Wallets  |  52
+-------------------------------------+
| +-- DECK T2 ----------------------+ |
| | +- WELL: SOL $231.40 +2.1% ---+ | |  num-32, 120×40 spark beside it
| | +-----------------------------+ | |
| | Fear and greed | Crypto market  | |  2-col keyline grid
| | 64 Greed ▕██▕█ | $3.21T +0.8%   | |
| | Trending up    | New pools      | |
| | 14 / 6 ||╻|╹   | 37 ▕███▓░▏     | |
| +---------------------------------+ |
| Updated 32s ago         UTC 14:02   |  13px ink-3 line (status bar substitute)
| [1h|24h]  (seg.primary, full width) |
| +-- BOARD T1: 4 cols × 76px ------+ |
| | readout 44 under the board      | |
| +---------------------------------+ |
| Trending Gainers Most bought Sear>  |  18px tabs, horizontal scroll, scroll-snap
| +-- MARKETS T4 -------------------+ |
| | [◼] Bonk       ~~~~    $1.9B    | |  64px rows: logo 32, two-line identity,
| |     BONK 3.5y          +6.1%    | |  56×24 spark, cap over change,
| |     ▕████▏▕██▏ 61K / 44K trades | |  split on line 3
| | ...10 rows, "Show all 20"       | |
| +---------------------------------+ |
| < Top gainer >< Most bought >< ... >|  podium as a snap row, cards 82% wide
| 01 Movers and launches              |
| [New pools | Launchpads]  (.seg)    |
| 02 Attention and narratives         |
| [Searched more | Moved more]        |
| Narratives, News                    |
+-------------------------------------+
```

There is no horizontal page scroll. The tab row and the snap row scroll inside their own containers, with `scroll-padding-inline: 16px` and 16px side gutters.

### 6.3 Token page, 1440×900 (a locked workspace)

```
0                                                                                                        1440
+--------------------------------------------------------------------------------------------------------+
| Tell/   Markets  Wallets        [ Search tokens, wallets, addresses   ⌘K ]          [◼] SOL $231.40 +2.1% |  52
+--------------------------------------------------------------------------------------------------------+
| +-- IDENTITY BAR  T2 tile-hero, 88 (80 compact) -----------------------------------------------------+ |
| | [◼40]  Bonk  BONK/SOL        | Market cap        | Price      Liquidity  Volume 24h Holders  Top 10 | Watch [Share] | |
| | frame? DezX…B263 Copy  3.5y  | $187.6M  −0.57%   | $0.0₅2128  $1.4M      $5.4M      1.02M    40.6%  |              | |
| |        Meteora  Trending #14 | 24h               | 0.0₇1498   ▕█░░▏0.7%  |||||||||| ▕██▓░▏   ▕███▏  |              | |
| |   (268, aligns with feed)    | (260)             | (5 pairs; Holders and Top 10 hidden <1400)    | (auto)       | |
| +---------------------------------------------------------------------------------------------------+ |
| +-- WHY IT MOVED  T3, 300 --+ +-- CHART  T4 frame, 1fr ------------------+ +-- RAIL  T1, 360 -----+ |
| | Why it moved  12          | | [1D 7D 30D 90D] [MC|Price] [Line|Candles]| | Flow  main pool      | |
| |---------------------------| | Down 0.6% over 24h  High…  Low…  [Cat 12][LT 3][Lv 2]| [5m][1h][6h][24h]    | |
| | Summary                   | | +---------------------------------------+ | | Trades 234 / 23      | |
| | ▎Down 0.6% today …        | | |                            ___       | | | ▕██████▏▕█▏          | |
| | ▎Volume 2.5x normal …     | | |  __/\___     /\__/   \___/   \__     | | | Traders 3.2K / 850   | |
| |---------------------------| | | ▁▂▁▃▂▁▅▂▁▂ volume                     | | | Volume $989K 1.8x pace| |
| | [01] Volume spike ×11     | | +---------------------------------------+ | |----------------------| |
| |      8.2x  +6.1%  14:00   | | LANE 44: [01 Volume ×11]   [02] [03 Trending #14]  | Safety  2 to watch   | |
| |      ||| | || |  ruler    | +-------------------------------------------+ | ▌Top 10     40.6%    | |
| | [02] Trending #14  +1.2%  | +-- BOTTOM TABS  T4, 260 -------------------+ | All checks 9         | |
| | [03] Liquidity added …    | | Large trades 3  Top holders 20  Zones  Pools 4  Attention | Tokenomics  3×2 grid | |
| | (internal scroll)         | | Time   Side  Size    MC at trade   Wallet  | | Holders              | |
| |                           | | 14:02  Buy   $48.2K  $1.9B (est.)  7xK…  ↗| | Sell size            | |
| +---------------------------+ +-------------------------------------------+ | Solscan ↗ CoinGecko ↗| |
|                                                                             +----------------------+ |
+--------------------------------------------------------------------------------------------------------+
| Fear and greed 64 ▕▕▕█▏ | Crypto market cap $3.21T +0.8% | BTC dominance 57.2%   Updated 32s ago  UTC 14:02:11  ⌘K Search  1–4 Window |
+--------------------------------------------------------------------------------------------------------+
```

**Grid**

```css
.token-ws { grid-template-columns: 300px minmax(0, 1fr) 360px; grid-template-rows: var(--idbar-h) minmax(0, 1fr); }
.token-ws > .identity { grid-column: 1 / -1; display: grid; align-items: center; padding: 0 16px; column-gap: 24px;
  grid-template-columns: 268px 260px repeat(5, minmax(96px, 1fr)) auto; }
.token-ws .main { display: grid; grid-template-rows: minmax(340px, 1fr) clamp(220px, 34%, 300px); gap: 8px; min-height: 0;
  transition: grid-template-rows var(--dur-move) var(--ease-out); }
.token-ws .main[data-expanded="true"] { grid-template-rows: minmax(240px, 0.8fr) minmax(300px, 1.2fr); }   /* E key */
@media (max-width: 1399px) {
  .token-ws { grid-template-columns: minmax(0, 1fr) 340px; }
  .token-ws > .feed { display: none; }
  .token-ws > .identity { grid-template-columns: 240px 240px repeat(3, minmax(96px, 1fr)) auto; }
  .token-ws .pair-holders, .token-ws .pair-top10 { display: none; }   /* both still live in the rail */
}
@media (max-width: 1023px) { .token-ws { display: block; } }          /* mobile flow, 6.4 */
```

**Geometry checks**

- At 1440, the chart column is 1440 − 24 − 16 − 300 − 360 = **740px** (≥ 700 ✓). At 1440×900, the 788px inside the padding minus 88 and 8 leaves 692px for the chart (≥340) and the tabs (clamp 220–300) ✓.
- At 1280×800 (compact), the 688px inside the padding minus 80 and 8 leaves 600px for the chart (≥340), the gap and the tabs (220) ✓.

**Identity bar**

- **Identity block (268):**
  - A 40px avatar, with the progress frame only when `market.launchpad` is present and not completed.
  - Line 1: the name at 22/600, then the symbol, a Geist Mono "/" in ink-3, and `mainPool.quoteSymbol` (the Shift5 splice).
  - Line 2: the mono short CA, "Copy", the age (`num-13` ink-2, with the first-pool date in a tooltip), the venue word chip, and "Trending #N" as a gold word chip.
  - Graduated tokens add "Graduated Nov 30, 14:02 UTC"; bonding tokens add "Bonding 93%".
  - "Since your last look +12.4%" appears as a word chip only when the token is watched (from the existing `watch.tsx`).
- **Hero block (260):**
  - The label is "Market cap" ("FDV" when `mcIsFdv`), 13 ink-3.
  - The value is `<Figure size={40} hero>` in ink-hi with a dimmed unit. It rolls on refetch diffs only.
  - The change is `num-15` coloured, baseline-aligned after the figure. Under it is the window word in 13 ink-3 ("24h", following the lens through `data-win`).
  - This is the LCP element: it is server-rendered at full opacity.
- **Five pairs:**

  | Pair | Value | Line 2 or visual |
  |---|---|---|
  | **Price** | `<Price>` | the "In SOL" value as `line2` (price ÷ SOL price), shown only when the SOL price is known |
  | **Liquidity** | value | a Meter of % of MC, with "0.7%" |
  | **Volume 24h** | value | TickRuler 96×14 |
  | **Holders** | count | top10/next30/rest DistributionBar at 96×6, no labels |
  | **Top 10** | value coloured by threshold | a 3px bar against 50% |

  These carry the tokenomics strip the user liked.
- **Actions:** `Watch` (`.btn-quiet`) and `Share` (`.btn-gold`, the page's only gold button). Both are the existing components, restyled.

**Feed column, Why it moved (T3, 300)**

- **Head:** "Why it moved" with a count.
- **Summary section:** the former "What happened" (`TheRead`). Each sentence is a row with a 2px family-coloured keyline, 14/20 weight 400 ink-2, with numbers in `.num` ink. There is no paragraph block.
- **Catalyst list:** numbered and clustered (7.1). It is the column's only internal scroll.

**Chart pane:** see 5.10 and 7.1.

**Bottom tabs** (T4 frame; counts shown; the first non-empty tab is the default; tabs with no data are not rendered):

| Tab | Columns or content |
|---|---|
| **Why it moved** | Only at 1024–1399px, where the feed column is hidden. It is listed first and is the default there. It holds the Summary rows and the clustered list. |
| **Large trades** | Time (mono); side word coloured; size with depth fill; MC at trade (`priceUsd × levelSupply`) with "(est.)" in ink-3; wallet (CoinGecko label or mono short); "Solscan ↗". |
| **Top holders** | Two-tone head line: "Top 10 own 40.6%", then "23.1% of it in exchange wallets" in ink-3, computed from labelled rows only. Columns: rank; wallet (label or mono address); share with depth fill; value; average buy; unrealized PnL coloured. The tab is hidden when `topHolders` and `rpcHolders` are both null. No config text is ever shown. |
| **Trading zones** | The existing volume profile as horizontal 8px bars (radius 2) in ink-3. Price on the left in `num-14`. The current-price row has a 1px ink keyline. |
| **Pools** | DEX, pair, liquidity, 24h volume, a share Meter, locked LP %, created. |
| **Attention** | A 4-cell `cell-grid`: CoinGecko search rank ("#3"), GeckoTerminal trending ("#14"), community votes (SplitBar plus "71% / 29%"), suspicious reports. Then socials as text links with "↗". |

**Rail** (one T1 `.rail`, sticky section heads, internal scroll, **5 sections in this fixed order**):

1. **Flow** ("main pool, Meteora"). It replaces Pulse "Buy/sell pressure" and "Whale flow".
   - **WindowCells:** 5m, 1h, 6h and 24h, each showing price change from `mainPool.change`. Selecting one sets the lens.
   - **Rows** for the lens window, from `mainPool.txns[w]` and `mainPool.volume[w]`, laid out as `grid-template-columns: 72px 1fr 1fr`. Numbers are ink, nouns ink-3, and each row has a 6px SplitBar spanning columns 2 to the end:
     - "Trades": "234 buys" against "23 sells".
     - "Traders": "3.2K buyers" against "850 sellers". The row is omitted when the counts are null.
     - "Volume": "$989K", then "1.8x 24h pace" with a Meter capped at 5x. Pace is `vol[w] / (vol24h × hours(w)/24)`. Pace is hidden for the 24h window. **There is no buy/sell volume split.**
     - "Large trades net": shown only when `whaleTrades.length > 0`. It reads "+$212K net" (coloured by sign; ink-3 at zero, never green), then "12 over $50K" in ink-3.
2. **Safety** ("2 to watch").
   - The tools hold an "Issues only" `.preset`, pressed by default when issues exist.
   - `.check` rows come from `risk.checks`, sorted danger, then caution, then ok. OK rows collapse under a quiet button, "All checks 9", which uses the grid-rows Disclosure.
   - Renames: "GT Score" becomes "GeckoTerminal score".
3. **Tokenomics:** a 3×2 `cell-grid` of `.tk` cells, showing only cells that have data: FDV ("Fully circulating" when MC equals FDV), Circulating %, Total supply, Pools ("20+" when `poolsTruncated`), LP locked %, and Main DEX (a word). None of these repeat the identity bar or Safety.
4. **Holders** ("who controls supply"):
   - The DistributionBar (top 10 / next 30 / rest) with direct labels.
   - "Exchanges hold 23.1%", only from labelled rows.
   - "In profit 58%" against "Underwater 42%" as a 6px SplitBar, from `holders.profitShare` and `underwaterShare`, with its confidence word in ink-3. This appears only when `holders` is non-null.
   - Up to 3 break-even inspector rows (`grid-template-columns: 1fr 96px auto`, 36px each, a 4px Meter, `num-14`).
5. **Sell size** ("price drop if sold at once"). It replaces "Trade impact".
   - Benchmark rows (Cerebrium) for $1K, $5K, $10K and $50K from `risk.impact`. Each has a 6px Meter whose length is `pct / max(20, maxPct)`, with the % right-aligned and coloured by threshold.
   - The last row is **"If the top 10 sold"**, the former Exit check, with `exit.top10Drop` coloured.
   - The section is hidden when `liquidityUnconfirmed` is true.

**Rail footer row (not a section):** `Solscan ↗  CoinGecko ↗  GeckoTerminal ↗  Trade on Jupiter ↗`, as 13px links with 16px gaps.

**Live document title**, updated only when a snapshot renders: `BONK $0.00000213 −0.57% | Tell`. It uses ` | ` and has no triangle.

### 6.4 Token page, 375

```
+-------------------------------------+
| Tell/            [Search]  Wallets  |
+-------------------------------------+
| +-- IDENTITY T2 ------------------+ |
| | [◼40] Bonk  BONK/SOL            | |
| | DezX…B263  Copy  3.5y  Meteora  | |
| | Market cap                      | |
| | $187.6M  −0.57%                 | |  num-40 hero
| |---------------------------------| |
| | Price         | Liquidity       | |  2-col keyline grid; labels never
| | $0.0₅2128     | $1.4M ▕█░▏0.7%  | |  truncate ("Top 10", never "Top 10 accounts")
| | Volume 24h    | Holders         | |
| | $5.4M ||||||| | 1.02M ▕██▓░▏    | |
| | Top 10        | Age             | |
| | 40.6% ▕███▏   | 3.5y            | |
| +---------------------------------+ |
| [5m][1h][6h][24h]   (seg.primary)   |  the lens control on mobile
| +-- CHART T4 ---------------------+ |
| | [1D 7D 30D 90D]   [MC|Price]    | |
| | Down 0.6% over 24h              | |
| | plot 280px                      | |
| | LANE 44: [01] [02] [03]         | |
| | [Catalysts 12] [Large 3] [Levels]| |  toggles wrap under the lane
| +---------------------------------+ |
| [Overview|Why|Risk|Holders]  (seg, sticky top 52)
|  Overview: Flow, Sell size, Bottom tables (Large trades, Pools, Attention)
|  Why: Summary + clustered feed (tap row = select lane marker and scroll to chart)
|  Risk: Safety, Tokenomics (2-col grid)
|  Holders: DistributionBar, Holders section, Top holders table, Trading zones
+-------------------------------------+
| [ Watch ]              [  Share  ]  |  existing fixed bar, safe-area padding
+-------------------------------------+
```

The page reserves `padding-bottom: calc(84px + env(safe-area-inset-bottom))` below 1024px.

### 6.5 Wallet page, 1440 (a scrolling dossier, not locked)

```
0                                                                                                        1440
+--------------------------------------------------------------------------------------------------------+
| Tell/   Markets  Wallets        [ Search tokens, wallets, addresses   ⌘K ]          [◼] SOL $231.40 +2.1% |
+--------------------------------------------------------------------------------------------------------+
| +-- IDENTITY BAR T2, 104 ---------------------------------------------------------------------------+ |
| | [CY] CyaE1V…Hga54o  Copy  Solscan ↗ | Total value          | 24h               | Priced              | |
| | (40px monogram, mono 22px)          | $75,418.32           | −1.86%  −$1,432   | 59 of 3,021 balances| |
| | As of 01:45 UTC                     | (num-48, frac dimmed)|                   |                     | |
| +---------------------------------------------------------------------------------------------------+ |
| +-- VALUE T1, 3 cols ---+ +-- BAG BOARD T1, 6 cols --------------------+ +-- TODAY T1, 3 cols ----+ |
| | SOL balance           | | +-----------------------+---------+------+ | | How the bags moved     | |
| | 1,104.2 SOL           | | | [◼] SOL               | USDT    | JUP  | | | ▕██▏▕████▏▕███▏▕█▏     | |
| | Tokens priced         | | | $74.1K  −1.9%         | $9.8K   |      | | | >+20% 0–20% 0–−20% <−20%| |
| | 5    ▕█░░░░░░░▏       | | |                       | 0.0%    +------+ | |  1     2     3     0   | |
| | Thin liquidity        | | +-----------------------+---------+      | | |------------------------| |
| | 4  ($826 on paper)    | | readout 48: SOL $74.1K −1.9% −$1,402 98% | | What moved your bags   | |
| | (PnL cells only with  | +--------------------------------------------+ | SOL  −$1,402 ▕████│    | |
| |  data)                |                                                 | JUP     −$21     ▏│    | |
| +-----------------------+                                                 +------------------------+ |
| +-- HOLDINGS T4 frame, 8 cols -----------------------------------+ +-- WALLET FACTS T1, 4 cols ----+ |
| | #  Token            Amount    Value     24h      Share          | | Tokens held   3,021  ▕█████▏  | |
| | 01 [◼] Solana SOL   1,104.2   $74,104   −1.9%    98.3%          | | Priced        5      ▏        | |
| | (depth fill = share; "4 thin-liquidity tokens" Disclosure)     | | Thin liquidity 4     ▕▏       | |
| | How this is measured                                           | |-------------------------------| |
| +----------------------------------------------------------------+ | Were you exit liquidity?      | |
|                                                                    | (only when PnL data exists)   | |
|                                                                    +-------------------------------+ |
+--------------------------------------------------------------------------------------------------------+
| Fear and greed 64 | Crypto market cap $3.21T +0.8% | BTC dominance 57.2%     Updated 12s ago  UTC 14:02:11  ⌘K Search |
+--------------------------------------------------------------------------------------------------------+
```

**Wallet modules**

- **Identity bar:**
  - The address in Geist Mono 22/500, with the first 6 characters in ink and the rest in ink-3.
  - The total is `<Money size={48} hero>`. It rolls on refetch diffs only and is the LCP element.
  - 24h shows `Signed` with the dollar change. "Priced 59 of 3,021 balances" is kept as the honesty line.
- **Value:** keyline stats for SOL balance, Tokens priced (with a Meter), and Thin liquidity with "$826 on paper". Realized and Unrealized PnL cells render **only** when non-null. "n/a" and "Analyst plan" never appear.
- **Bag board** (signature in 7.2, wallet variant): a squarified treemap computed on the server.
- **Today:**
  - An outcome DistributionBar of priced holdings bucketed by 24h change (>+20%, 0 to +20%, 0 to −20%, <−20%). The ramp is `color-mix(in oklab, up 100%/55%)` and `down 55%/100%` into pane. Direct labels and counts sit under it. It is labelled "24h change of what you hold", never PnL.
  - "What moved your bags": the verdict sentence (kept) and DivergingBars of dollar impact per position.
- **Holdings:** the existing table on `.gtable`. The "Thin liquidity, off total" group collapses under the Disclosure "4 thin-liquidity tokens". The Coverage disclosure is kept.
- **Wallet facts:** inspector rows (Anime.js), `grid-template-columns: 1fr 120px auto`, 36px rows, label at 14 ink-2, a 4px Meter, and value in `num-14`. "Were you exit liquidity?" (post-mortem) renders only when it has data. A locked panel is never shown.
- **`/w` landing:** a two-column desk, with no centred hero.
  - Left (5 of 12): a T2 tile "Open a wallet" holding `CommandInline` (44px, radius 10) and a `.btn-primary` "Open".
  - Right (7 of 12): a T1 "Examples" with the 3 example wallets as 56px rows (mono address, word label, "Open ↗"). Then "Recent" from localStorage (try/catch), hidden when empty.

### 6.6 Wallet page, 375

```
+-------------------------------------+
| Tell/            [Search]  Wallets  |
+-------------------------------------+
| +-- IDENTITY T2 ------------------+ |
| | [CY] CyaE1V…Hga54o              | |
| | Copy   Solscan ↗   01:45 UTC    | |
| | Total value                     | |
| | $75,418.32   (num-40 on mobile) | |
| | −1.86%   −$1,432 24h            | |
| | Priced 59 of 3,021 balances     | |
| +---------------------------------+ |
| | 2×2 keyline grid: SOL, Priced,  | |
| | Thin liquidity, (PnL if present)| |
| +-- BAG BOARD: aspect 1/1 --------+ |
| | readout row under it (tap)      | |
| +-- TODAY: outcome bar + movers --+ |
| +-- HOLDINGS: 64px rows ----------+ |
| +-- WALLET FACTS -----------------+ |
+-------------------------------------+
```

### 6.7 Module map (nothing is dropped)

| v3 module | v4 home |
|---|---|
| Token header stats with micro-visuals | Identity bar pairs and hero |
| Pulse: Buy/sell pressure | Rail, Flow (window cells, trades and traders rows) |
| Pulse: Trade impact | Rail, Sell size |
| Pulse: Whale flow | Flow row "Large trades net" (only with trades) |
| What happened | Feed Summary rows plus the chart summary line |
| Chart with catalysts and key levels | Chart pane, catalyst lane, Levels layer |
| Large trades / Top holders / Trading zones | Bottom tabs, plus Pools and Attention tabs |
| Why it moved | Feed column (Why it moved tab below 1400) |
| Attention | Bottom tab "Attention" |
| Risk (and Exit check) | Rail Safety, and Sell size's "If the top 10 sold" row |
| Holders | Rail Holders, plus the Top holders tab |
| Home market strip | Market deck (5 cells) |
| Highlights | Band 01 podium |
| Trending table | Markets pane (Trending, Gainers and Most bought tabs) |
| New launches | Band 01 New pools lane |
| Launchpads | Band 01 Launchpads |
| Attention board | Markets pane, Searched tab |
| Attention vs price | Band 02 |
| Narratives (and volume by DEX) | Band 02 |
| News | Band 02 |
| Wallet header and strip | Wallet identity bar and Value |
| What moved your bags | Today |
| Allocation | Bag board (treemap) plus the Today outcome bar |
| Holdings | Holdings |
| Wallet facts | Wallet facts rail |
| Were you exit liquidity? | Wallet facts rail, only with data |

---

## 7. Three signature moments

### 7.1 "Why it moved", locked to the chart (token page; open the demo here)

1. **Shared index.** Catalysts are sorted by time and numbered 01 to N. Each feed row starts with a 24px rounded square that holds the index (Geist Mono 13/600 ink on `--color-raised`, ring `inset 0 0 0 1px` in the family colour at 70%). The **same square** appears in the lane under the chart.
2. **Clustering.** Catalysts of the same `kind` with more than two occurrences collapse into one row, for example "Volume spike ×11", which carries one index.
   - **Facts atoms** come from the new `Catalyst.measure` field (`{ label, value }`, set in `lib/analysis/catalysts.ts` where the multiple is computed, never parsed from `label`): the max measure "8.2x", the biggest move "+6.1%", and the latest time "14:00 UTC".
   - A **mini TickRuler** of the events is placed along the chart's visible range.
   - A "Show 11" Disclosure (`grid-template-rows: 0fr → 1fr`, 320ms `--ease-out`) lists the events as 40px rows.
3. **Lane (44px under the plot).** Markers are placed at `timeScale().timeToCoordinate(time)`.
   - **Word chips:** when a marker is at least 72px from its neighbour (using the existing `chip-layout.ts`), it renders as a word chip: height 26, radius 6, `--color-raised`, ring in the family colour at 55%, with the mono index and a 13px label ("01 Volume ×11").
   - **Squares:** otherwise it renders as a 24×24 index square.
   - **Repositioning:** positions update on `subscribeVisibleLogicalRangeChange` and on resize, batched in one `requestAnimationFrame`.
   - **Large trades layer:** turning it on adds a second lane row (the lane grows to 76px) of 22×22 squares (radius 6) holding "B" or "S" at 13/600 in up or down, with a ring at 60%. Their hover readout reads "Bought $48K at $1.9B MC (est.) 14:02 UTC".
   - Markers never name actors Tell can't identify, such as dev or sniper.
4. **Clean at rest, guided on intent.** Hovering a lane marker or a feed row:
   - draws a 1px solid guide line in the family colour at 35% through the full plot height (an absolutely positioned div);
   - sets that marker to the selected state (background `color-mix(in oklab, <family> 22%, #17171a)`, ring at 100%);
   - fades every other marker to `opacity: .35` over 240ms (Moto);
   - for price moves with `startTime` and `endTime`, draws a band over that range in `color-mix(in oklab, <family> 8%, transparent)`.

   With nothing hovered or pinned, the plot shows no guide lines.
5. **Header scrub.** Hovering a feed row or marker rewrites the identity hero to that candle's market cap. The label becomes "Market cap at 14:00 UTC Nov 30" and the change becomes the catalyst's `move`. Values swap with a 160ms opacity cross-fade. Chart crosshair movement does the same with the hovered candle. **`mouseleave` restores the live snapshot values.** Every value shown is a real historical candle, never a fake tick.
6. **Pin.** Clicking pins the selection:
   - The row expands to its detail sentence and evidence links.
   - The URL hash becomes `#c=<catalystId>` (via `history.replaceState`), and a page loaded with `#c=` opens with that catalyst pinned.
   - If the catalyst is outside the visible range, the chart calls `timeScale().setVisibleRange()` centred on it first.
   - `J` and `K` step through catalysts; `Esc` unpins and clears the hash.
   - Hovering a lane marker scrolls the matching feed row into view (`scrollIntoView({ block: "nearest", behavior: "smooth" })`, or instant under reduced motion) and gives it the raised background with the gold keyline.
7. **Mobile:** tapping a lane marker switches the segmented tab to "Why" and scrolls to the row. Tapping a row scrolls to the chart and pins its marker.

### 7.2 The Board: rounded squares made of real data (hub Board, wallet Bag board)

This answers "rounded squares are fine but too simple" directly, drawing on Terminal Industries' rounded-tile canvas and DeepBook's data field.

**Hub Board** (`home/board.tsx`, server component; `home/board-readout.tsx`, a small client island):

```css
.board { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(60px, 1fr));
  grid-auto-rows: minmax(56px, 1fr); grid-auto-flow: dense; gap: 4px; padding: 6px; align-content: stretch; }
.btile { position: relative; display: flex; flex-direction: column; justify-content: space-between; min-width: 0;
  padding: 8px; border-radius: 8px; color: var(--color-ink);
  background: var(--f-24h); box-shadow: inset 0 0 0 1px var(--color-line-faint);
  transition: background-color var(--dur-state) var(--ease-highlight), box-shadow var(--dur-hover) linear;
  transition-delay: calc(min(var(--i), 20) * 12ms), 0ms; }
:root[data-w="1h"] .btile { background: var(--f-1h); }
.btile.l  { grid-column: span 3; grid-row: span 2; padding: 12px; }    /* volume ranks 1-2 */
.btile.m  { grid-column: span 2; grid-row: span 2; padding: 10px; }    /* ranks 3-6 */
.btile.s  { grid-column: span 2; }                                      /* ranks 7-12 */
.btile.xs { border-radius: 6px; }                                       /* ranks 13+ */
.btile:hover { box-shadow: inset 0 0 0 1px var(--color-line-hot); }
.btile:focus-visible { box-shadow: var(--ring-focus); }
.btile .sym { font: 600 13px/18px var(--font-sans); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.btile.l .sym { font-size: 15px; line-height: 20px; }
.btile .chg { /* num num-13; ink-2; the fill carries the direction */ }
.btile.l .chg { /* num num-22 ink */ }  .btile.m .chg { /* num num-17 ink */ }
.board-readout { height: 44px; display: flex; align-items: center; gap: 16px; padding: 0 16px; box-shadow: inset 0 1px 0 var(--color-line);
  font: 500 13px/18px var(--font-sans); color: var(--color-ink-3); }
```

- **Data:** the 24h trending bundle, up to 20 tokens. Tile order is **fixed by 24h volume** (rank also sets the tier), so a window switch never reshuffles tiles.
- **Fills:** each tile carries inline vars `--f-1h` and `--f-24h`, from `heatFill(change.h1, "1h")` and `heatFill(change.h24, "24h")` (`lib/theme.ts`, with fixed per-window thresholds), plus `--i` for its index.
- **Text per tier:**
  - **L:** 28px logo, symbol at 15/600 and name at 13 ink-3, change in `num-22`, and "Vol $9.4M" at 13 ink-2.
  - **M:** 24px logo and symbol, change in `num-17`.
  - **S:** symbol and change on one line.
  - **XS:** symbol over change.

  Change text is rendered twice as `<span data-win="1h">` and `<span data-win="24h">`, and the lens CSS (7.3) shows one. **A window with no data shows the neutral pane fill and no change text.** Every text node is 13px or larger, and no tile is smaller than 56×56, so none can read as a dot.
- **Window switch:** the lens writes one attribute, `data-w` on `<html>`. All tiles recolour through `background-color`, with a 12ms index stagger capped at 240ms, so it reads as one wave. React does not re-render.
- **Readout:** by default it shows "20 trending   $412M volume   14 up". Hovering or focusing a tile fills it with a 24px logo, name, cap, change and window volume, plus "buyers / sellers" for the lens window. The values come from the tile's `data-*` attributes, through event delegation in the client island. There are no tooltip popups and no layout movement.
- **Keyboard:** a roving tabindex in grid order, where arrow keys move to the nearest tile in that direction (rects are cached on focus) and `Enter` opens `/t/[mint]`.
- **Touch:** a tap navigates; there is no readout.

**Wallet Bag board** (`wallet/bag-board.tsx`, server only):

- **Tiles:** priced, non-thin holdings sized by `valueUsd`, laid out by a **squarified treemap computed on the server**. Write a 60-line `squarify()` in `wallet/derive.ts` (ratio 1.2, 3px inner padding). Tiles are absolutely positioned in percentages inside a `position: relative; aspect-ratio: 16 / 10` box (1 / 1 below 640px). No client layout code is needed.
- **Fills:** `heatFill(change24h, "24h")`; stablecoins get the flat fill.
- **Radius and labels:** radius 8 when both sides are at least 64px, otherwise 6. Labels (20px logo, symbol at 14/600, value in `num-13`, change in `num-13`) appear only when a tile is at least 72×48; smaller tiles are colour only, and their readout appears on hover.
- **Readout row (48px):** logo, name, value, 24h, "−$1,312 today" (`impactUsd`) and share of the wallet. It follows hover, focus or tap (a tiny client island, or CSS `:hover` plus `:focus-within` with per-tile hidden readouts).
- **Honesty:** a wallet that is 98% SOL shows one dominant tile. The head adds the v3 verdict ("SOL is almost all of this wallet"), and the caption reads "4 thin-liquidity tokens left out".

### 7.3 The Window lens: one control re-scopes the whole desk (token page and hub)

**Mechanism (`site/lens.tsx`)**

- `LensProvider({ windows, defaultWindow: "24h" })` keeps the state.
- It writes `document.documentElement.dataset.w` and uses `history.replaceState` to set `?w=1h`. Nothing navigates and nothing goes back to the server.
- On mount it reads `?w=` first, then localStorage `tell:lens` (try/catch).
- `useLens()` exposes `{ w, setW, windows }` for client islands.
- Keys `1`…`n` map to `windows`.
- Server-rendered content carries one variant per window and is switched by CSS alone:

```css
/* The default (no attribute yet, and SSR) is 24h on every page */
:root:not([data-w]) [data-win]:not([data-win~="24h"]) { display: none; }
:root[data-w="5m"]  [data-win]:not([data-win~="5m"])  { display: none; }
:root[data-w="1h"]  [data-win]:not([data-win~="1h"])  { display: none; }
:root[data-w="6h"]  [data-win]:not([data-win~="6h"])  { display: none; }
:root[data-w="24h"] [data-win]:not([data-win~="24h"]) { display: none; }
[data-win] { transition: opacity var(--dur-fade) var(--ease-std); }
@starting-style { [data-win] { opacity: 0; } }      /* a 160ms fade-in when a variant appears */
```

**What the lens re-scopes**

| Page | Windows | Re-scoped |
|---|---|---|
| Token | 5m, 1h, 6h, 24h (from `mainPool`) | The identity hero change and its window word; the Flow cell selection and its rows (trades, traders, volume, pace); a chart **window band** (a solid `rgb(239 235 228 / .05)` band over the last 5m, 1h, 6h or 24h at the plot's right edge, from `timeToCoordinate`, client side); the Large trades tab filter and its count (client). |
| Hub | 1h, 24h only | Markets columns and headers, plus Gainers and Most bought sorting (the Markets pane is a client island using `useLens()`); Board fills and change text; the deck StrokeField; the Board head's window word. |

- **Controls:**
  - Hub: `.seg.primary` in the Markets head.
  - Token desktop: the Flow WindowCells, which *are* the control.
  - Token mobile: `.seg.primary` above the chart.

  There is never more than one primary control per screen.
- **Motion:** variants fade in over 160ms, bars move by `--p` through `scaleX` over 240ms, and board tiles stagger 12ms each (capped at 240ms). Everything settles within 340ms. Lens changes are not new data, so nothing rolls.
- **Honesty:** a window whose source lacks data is either not offered (the hub has no 5m or 6h) or rendered disabled (a null window cell). A field with no data in that window renders nothing.

---

## 8. Motion, reduced motion, performance

### 8.1 Motion table (the complete list; anything not listed does not animate)

| What | Trigger | Animation | Duration and ease |
|---|---|---|---|
| First-paint stagger (Hut 8) | Once per navigation, non-LCP tiles only | `[data-enter]` from `opacity: 0; translateY(12px)`; delay `min(var(--i), 8) × 40ms` | transform 600ms `--ease-strong`, opacity 500ms ease-out |
| Segmented thumb | Selection | `transform` | 240ms `--ease-highlight` |
| Tab underline | Selection | `transform`, `width` (absolute element) | 240ms `--ease-highlight` |
| Bars, meters, depth fills | Lens or data change | `transform: scaleX(var(--p))` | 240ms `--ease-highlight` |
| Lens variant swap | Lens change | `@starting-style` opacity 0→1 | 160ms `--ease-std` |
| Board recolour | Lens change | `background-color`, 12ms index stagger | 240ms `--ease-highlight` |
| Digit roll (SharpLink) | A refetched hero value differs | translateY ±100% plus a colour from up/down | 360ms `--ease-highlight`, 18ms per digit |
| Value flash (pump.fun) | A refetched cell value differs | text colour from up or down | 900ms `--ease-std` |
| Row or card enter (Axiom) | A row absent from the previous render | `@keyframes row-in { from { opacity: 0; transform: scale(.98) } }` | 180ms `--ease-out` |
| Chart wipe (Hut 8) | Range or type change | `@keyframes wipe { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0) } }` on the plot wrapper | 520ms `--ease-strong` |
| Disclosure (Avalanche) | Expand | `grid-template-rows: 0fr → 1fr`; child has `overflow: hidden` | 320ms `--ease-out` |
| Chart/tables split | `E` key | `grid-template-rows` | 320ms `--ease-out` |
| Palette open | ⌘K | `pop` | 490ms `--spring-snappy` |
| Tooltip | 250ms hover delay, or focus | opacity and translateY(4px) | 150ms `--ease-out` |
| Hover (rows, tiles, buttons) | Pointer | background-color, box-shadow colour | 100ms linear |
| Top bar material | Stuck or unstuck | background-color | 240ms `--ease-nav` |
| Marker dim (Moto) | Catalyst hover or pin | opacity → .35 on siblings | 240ms `--ease-std` |
| Avatar frame | Mount | `stroke-dashoffset` | 600ms `--ease-out` |

```css
.disclosure { display: grid; grid-template-rows: 0fr; transition: grid-template-rows var(--dur-move) var(--ease-out); }
.disclosure[data-open="true"] { grid-template-rows: 1fr; }
.disclosure > div { overflow: hidden; min-height: 0; }
@keyframes row-in { from { opacity: 0; transform: scale(0.98); } }
.row-in { animation: row-in var(--dur-row) var(--ease-out); }
@keyframes wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
.wipe { animation: wipe var(--dur-wipe) var(--ease-strong) both; }
.ready [data-enter] { animation: enter var(--dur-enter) var(--ease-strong) both; animation-delay: calc(min(var(--i, 0), 8) * 40ms); }
@keyframes enter { from { opacity: 0; transform: translateY(12px); } }
```

These are **removed** from the v4 vocabulary: scramble-decode, blinking caret, freshness flicker, marquee, shimmer on progress, idle loops of any kind, and scroll-triggered reveals.

### 8.2 Rules

- **LCP:** the token MC hero, the wallet total and the hub SOL figure are never inside `[data-enter]`, never start at `opacity: 0`, and never roll on first paint.
- **The stagger runs only after** a client effect adds `document.documentElement.classList.add("ready")`. Server HTML is fully visible without JS. `.ready` is added once per page load and never re-added on `router.refresh()`.
- **Refresh:** `<Refresher/>` (client) calls `router.refresh()` every 60s while `document.visibilityState === "visible"` and `navigator.onLine`. It also calls it on `visibilitychange` to visible if more than 60s have passed. Server data stays `cacheLife("minutes")`, so the cost is bounded. Roll and flash compare against a `useRef` of the previous value. **Nothing animates on a timer.**
- **Reduced motion:**

  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition-duration: 0.01ms !important; transition-delay: 0ms !important; scroll-behavior: auto !important; }
    [data-enter] { opacity: 1 !important; transform: none !important; }
  }
  ```

  `Roll` checks `matchMedia("(prefers-reduced-motion: reduce)")` and swaps text plainly. `scrollIntoView` uses `behavior: "auto"`.
- **Reduced transparency:** glass falls back to `#17171a` (2.4).

### 8.3 Performance and Cache Components

- **Client islands stay small, each inside `<Suspense>`:**
  - top-bar sentinel and stuck state;
  - `StatusBar` clock and updated-ago;
  - `LensProvider` and `LensControl`;
  - `Refresher`;
  - the palette;
  - the Markets pane (20 rows);
  - `BoardReadout`;
  - the token workspace shell (catalyst selection, chart, tabs);
  - `Roll` on hero figures.

  Everything else is a server component: deck, board tiles, bars, rulers, stroke fields, tables (except Markets), rail sections and the treemap.
- **One shared ticker:** `useNow(periodMs)` in `site/ticker.tsx`, built on `useSyncExternalStore`. A module-level `setInterval(…, 1000)` starts with the first subscriber and stops with the last, and pauses while `document.hidden`. The server snapshot returns `0`, so SSR renders an empty fixed-width slot. It drives `UtcClock` (1s) and `UpdatedAgo` (re-labels every 5s). Only those leaf components re-render.
- **No WebGL**, no canvas animation loops, and no rAF loops. Lightweight Charts is the only canvas.
- **Chart:** `next/dynamic` with `ssr: false`, behind the same-size SVG sparkline well. The crosshair handler is rAF-throttled and writes to ref'd nodes.
- **`backdrop-filter`** appears only on the stuck top bar, the palette, the scrub readout and tooltips (at most 3 at once), and never on scrolling content.
- **Fonts:** Archivo is preloaded because numbers are the LCP. Inter and Geist Mono are not preloaded. SF costs nothing on Apple devices.
- **Images:** token logos have explicit width and height, `decoding="async"`, and `loading="lazy"` below the first viewport.
- **Below-fold hub bands** use `content-visibility: auto`.

---

## 9. What changes from v3, and what stays

| Area | v3 | v4 |
|---|---|---|
| Rounded tiles | One skin: #121214, 7% border, 14px radius, a 44px fill strip | **Kept at 14px** and multiplied into five materials (pane, instrument, black-glass frame, well, glass chrome) with concentric radii. Heads hold controls, with no fill strip. |
| Gold #e3ad4b | Selection, active tab, Share, trending chip | **Kept** and narrowed: the wordmark slash, "Trending #N", graduation ≥90%, the Share button, and focus and selected rings. Tab underlines and thumbs move to ink. |
| Up / down / warn | #3ecf8e / #ff5f5a / #f2913d | #3dbf7f / #ec5b56 / #f2873b, with a `prefers-contrast` set |
| Ink | #f4f2ee / #aaa69f / #7e7a73 | #efebe4 / #aaa59d / #85807a, plus #faf8f4 for the one hero and #5d5953 for non-text marks |
| Words | Mona Sans 500 | SF Pro (system keywords) or Inter opsz; 400 body, 500 UI, 600 titles |
| Numbers | Archivo, inconsistent (48/400/116% here, 40/500/100% there; ad hoc 16, 17, 22) | **Archivo kept** with fixed rules: 500 below 32px and 600 from 32px, width 100 to 106%, eight sizes, dimmed fractions, units and leads, real `<sub>`, U+2212 |
| Avatars | Circles | Rounded squares with a real bonding frame |
| Layout | Scrolling 8/4 bands; token page with a 750px void | A hub desk in the first viewport, a locked three-column token workspace, a wallet dossier |
| Market strip | 6 identical cells | 5 cells, 5 forms |
| Movers | Trending list plus 3 identical cards | A Markets pane with category tabs, a Board pane, and a podium |
| Pulse | 3 identical tiles, "+$0" in green | Flow (window cells, trades and traders), Sell size, and a large-trades row only with data |
| What happened | A paragraph | Summary rows and a chart summary line |
| Why it moved | 12 repeated cards | A numbered, clustered column locked to the chart lane |
| Risk | Tinted Fine/Watch chips | Severity checks, "Issues only", recoloured values |
| Signal column | Tinted pill patchwork | Trades with buys/sells and a split bar |
| Term | Dotted underline | Solid underline and a glass tooltip |
| Chart | var() canvas font (about 10px), blue grid, dashed lines, colliding labels | Resolved Archivo at 13px, warm grid, all lines solid, axis-only level labels, an HTML lane, layer toggles, scrub, wipe |
| Chrome | Solid bar with 350px of dead space; a one-line footer | Glass when stuck, the `Tell/` wordmark, a text search trigger with ⌘K, a SOL readout, a 36px status bar, keycaps |
| Motion | None | The section 8 table, honest by construction |
| Empty and locked modules | Shown at full size with plan text | Not rendered; empty tabs hidden; the first non-empty tab is the default |

**Kept as is:** every data module and its accuracy wording ("As of", sources, "How this is measured", "Priced 59 of 3,021", "Off total"); `Term` definitions; the catalyst model; the trade-impact ladder; the share sheet; the watch list; the mobile Watch/Share bar; the 13px floor; Lightweight Charts v5; no horizontal overflow at 375.

**Deleted:** `site/header.tsx` (serif) and `site/search-box.tsx` (the rejected pill); `Chip` duplicated in `token-header.tsx`; `Module` in `pulse.tsx`; every hard-coded hex value outside `lib/theme.ts` and `globals.css`.

---

## 10. Taste-rule compliance checklist (with runnable QA)

Run the QA at 1440×900, 1280×800 and 375×812 on `/`, `/t/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` and `/w/CyaE1VxvBrahnPWkqm5VsdCvyS2QmNht2UFrKJHga54o`.

- [ ] **13px minimum.** Every size in this spec is 13px or more, including the chart axis, keycaps, board tiles, `<sub>` and units (`max(13px, …em)`) and tooltips. The triangle glyphs are gone.
  - In the browser this must return `[]`:

    ```js
    [...document.querySelectorAll('body *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13)
    ```
  - `rg -n "text-\[(1[0-2]|[0-9])px\]|fontSize: ?(9|10|11|12)\b|font-size: ?(0?\.[0-9]+em)" web/src` must return nothing. Em sizes are allowed only inside `max(13px, …)`.
- [ ] **No dots.**
  - No status dots, bullets or "·"; separators are space or 1px hairlines.
  - No dotted or dashed lines: no `decoration-dotted`, no `strokeDasharray` except the `pathLength=100` frame, and no `LineStyle.Dashed`, `Dotted`, `LargeDashed` or `SparseDotted`.
  - No circles: `crosshairMarkerVisible: false`, no `createSeriesMarkers`, no legend swatches.
  - Butt caps on frames, and no meter blobs.
  - `rg -n "·|•|●|decoration-dotted|LineStyle\.(Dashed|Dotted|LargeDashed|SparseDotted)|createSeriesMarkers|shape: \"circle\"|rounded-full" web/src` must return nothing (`rounded-full` is gone because v4 has no circles or pills).
- [ ] **No generic icons.** Affordances are words, keycaps, and the mono glyphs ↗ ↑ ↓. Imagery is only token logos and data marks (frames, rulers, strokes, tiles, bars, lane squares).
  - `rg -n "lucide|heroicons|react-icons" web/package.json web/src` must return nothing.
- [ ] **No neon or glow.** Up and down are desaturated. Shadows are neutral black; rings are solid 1px. There are no gradient blobs (the v3 body radial is removed), no shimmer on progress, and no background flash.
  - `rg -n "shadow-\[0_0_|0 0 [0-9]+px rgb\((?!0 0 0)|drop-shadow" web/src` must return nothing.
- [ ] **No serif.** The fonts are SF Pro or Inter, Archivo and Geist Mono. `site/header.tsx` is deleted. `rg -n "font-serif|italic" web/src` must return nothing.
- [ ] **No pill hero search.** Search is a 36px, radius-10 trigger in the top bar plus the palette. `/w` is a desk tile with a 44px input, with no centred hero.
- [ ] **Rounded squares kept, and not simple.** Five materials, concentric nesting, rounded-square avatars with real frames, and tiles as data (the Board, the Bag board, the lane squares).
- [ ] **Strategic and uncluttered.**
  - A fixed rail order of 5 sections; one primary control per screen; at most 3 figures above 22px per viewport; at most 3 gold elements per viewport.
  - Empty modules are removed, not filled. Each figure has one home.
  - Jargon is renamed: "Trade impact" becomes "Sell size", "Exit check" becomes "If the top 10 sold", "Trending breadth" becomes "Trending up", "Signal" becomes trades with buys/sells, "Second-newest launch" becomes "Newest pool", "Cleared the bar" becomes "under 48h, cleared the bar", "Whale flow" becomes "Large trades net", and "GT Score" becomes "GeckoTerminal score".
- [ ] **Data honesty.**
  - Roll and flash fire only on refetch diffs. The clock is real and "Updated" is real.
  - Lens windows exist only where the source has them. There is no buy/sell volume split, and trade and trader splits are labelled as such.
  - Frames appear only with `launchpad_details`. MC at trade is marked "(est.)". The exchange split comes only from labelled rows. "High" names its span.
  - Coarse sparklines are disclosed. Zero is never green.
  - There are no snipers, insiders, bundlers, X mentions, viewer counts, FPS or PnL tickers.
  - No "n/a", "–", "--", plan or config text. `rg -n "\"n/a\"|Analyst plan|RPC URL|>–<|>--<" web/src/components` must return nothing user-facing.
- [ ] **Not a clone.** No buy or sell boxes, quick-buy, P1–P3 presets, launchpad rainbow washes, market-cap tier colours or copied palettes. Terminal grammar is recomposed around Tell's catalyst lane, the Board and the lens.

---

## 11. Build phases and work packages

### 11.1 Phases (a one-day build)

1. **Foundation** (blocking): tokens, fonts, `lib/theme.ts`, primitives, viz, figure, controls, chrome (top bar, status bar, palette), lens, ticker, refresher, the chart font helpers, and the `/lab/numerals` check page. **Show the user `/lab/numerals` before the page packages merge**, and switch `--font-num` if they choose the fallback.
2. **Token workspace** (the demo): the identity bar, the locked grid, the feed with the lane and chart sync, the rail, the bottom tabs, and the lens.
3. **Hub desk:** the deck, the Markets pane, the Board, then bands 01 and 02.
4. **Wallet:** the identity bar, the Bag board treemap, Today, Holdings, Facts, and the `/w` landing.
5. **Share card:** palette and number face (in parallel with 2–4).

Packages 2–5 run in parallel once foundation lands. They are file-disjoint.

### 11.2 Foundation public API (what the page packages import)

**CSS (`globals.css`).** Tokens are in 2.1 to 2.5. Classes and utilities:

- **Numbers:** `num`, `tnum` (alias), `num-13`, `num-14`, `num-15`, `num-17`, `num-22`, `num-32`, `num-40`, `num-48`, `fig-unit`, `fig-frac`, `fig-lead`, `zsub`.
- **Surfaces:** `tile`, `tile-hero`, `tile-flush`, `tile-frame`, `well`, `panel` (alias), `glass`, `cell-grid`, `pane-head`, `pane-title` (with `.sub` and `.count`), `pane-body`, `rail`, `tcard`.
- **Desk:** `desk`, `desk-locked`.
- **Tables:** `gtable` (with `.gt-head`, `.gt-row`, `.p`, `.s`, `.dim`, `.sorted`, `.compact`).
- **Stats:** `kstat`, `pair` (with `.viz` and `.line2`), `tk`.
- **Controls:** `seg` (with `.sm` and `.primary`), `win`, `tabs-cat`, `tabs-detail`, `tab-underline`, `preset`.
- **Chips and checks:** `fact`, `wchip` (`.gold`), `check`.
- **Buttons and links:** `btn` (with `.sm`), `btn-primary`, `btn-gold`, `btn-quiet`, `lnk`, `go`.
- **Board:** `board`, `btile` (with `.l`, `.m`, `.s`, `.xs`), `board-readout`.
- **Chrome:** `statusbar`, `sb-item`, `sb-sep`, `sb-clock`, `sb-push`, `sb-p1`, `sb-p2`, `sb-p3`, `topbar`, `wordmark`, `navlink`, `search-trigger`, `kbd` (element style).
- **Motion:** `disclosure`, `row-in`, `wipe`, `flash-up`, `flash-down`, `roll`, `[data-enter]`, `[data-win]` lens rules.
- **Kept from v3:** `hairline-b`, `hairline-t`, `scrollbar-none`, `skeleton` (recoloured `#141416 → #1b1b1e`), `rise`, `tight`, `tighter`.

**`src/lib/theme.ts` (new):** `COLORS`, `CHART`, `HEAT_STEPS`, `HEAT_MIX`, `heatFill(change, "1h" | "24h")`.

**`src/components/ui/primitives.tsx`** (server-safe, no hooks; every existing export keeps its signature):

| Export | Props | Notes |
|---|---|---|
| `Section` *(existing)* | `{ title, verdict?, aside?, children?, className?, id?, flush?, variant?: "pane" \| "hero" \| "frame", count?: number }` | Renders a T1 (or the variant) with `pane-head`. `verdict` becomes a 13px ink-2 line under the title. |
| `Stat` *(existing)* | unchanged | Restyled as a `kstat` without a viz; the value is `num num-22`. |
| `TokenAvatar` *(existing)* | `{ src?, symbol, size?=40, className?, graduation?: number \| null, completed?: boolean }` | Rounded square with an optional frame (5.3). |
| `Tag` *(existing)* | unchanged | Restyled as a neutral `.wchip` with no tint; tone colours the text only. Deprecated. |
| `Segmented` *(existing)* | `{ options, value, onChange, size?: "sm" \| "md", className?, primary?: boolean, label?: string }` | `.seg` with a CSS thumb, `aria-pressed` buttons, `role="group"`. |
| `Coverage` *(existing)* | unchanged | Restyled. |
| `ExternalLink` *(existing)* | `{ href, children, className?, arrow?: boolean = true }` | `.lnk` with a mono `↗`. |
| `ShareBar` *(existing)* | `{ segments, height?, labels?: boolean }` | DistributionBar look; `labels` turns on direct labels. |
| `Tile` | `{ variant?: "pane" \| "hero" \| "flush" \| "frame"; as?: "section" \| "div" \| "article" \| "a"; href?; className?; children; ...aria }` | |
| `PaneHead` | `{ title: ReactNode; sub?: ReactNode; count?: number; tools?: ReactNode; className? }` | |
| `Well` | `{ className?; children }` | |
| `CellGrid` | `{ cols: 2 \| 3 \| 4 \| 5 \| 6; mobileCols?: 1 \| 2; className?; children }` | |
| `KeyStat` | `{ label: ReactNode; value: ReactNode; viz?: ReactNode; sub?: ReactNode; tone?: "up" \| "down" \| "warn"; lead?: boolean }` | `lead` means num-32. |
| `Pair` | `{ label: ReactNode; value: ReactNode; line2?: ReactNode; viz?: ReactNode; tone?: "warn" \| "down"; className? }` | |
| `Kbd` | `{ children }` | |
| `FactChip` | `{ label: string; value: ReactNode; tone?: "warn" \| "down" }` | |
| `WordChip` | `{ children; gold?: boolean; logo?: string \| null }` | |
| `SafetyCheck` | `{ title: string; value?: ReactNode; level: "danger" \| "caution" \| "ok"; why?: ReactNode }` | |
| `BandHead` | `{ index: string; title: string; sub?: string; aside?: ReactNode; id? }` | |
| `StatusItem` | `{ label: string; children: ReactNode; priority?: 1 \| 2 \| 3 }` | `.sb-item`, with `sb-p{n}` set from priority. |

**`src/components/ui/figure.tsx`** (new, server-safe):

- `Figure({ value, size, hero?, className? })`: compact USD with `fig-unit`.
- `Money({ value, size, hero?, className? })`: full USD with `fig-frac` on hero.
- `Price({ v, sig?=4, size?=14, hero?, className? })`
- `Signed({ value, digits?=1, suffix?, className? })`: null renders nothing.
- `fmtCompactUsd(v)`, `fmtAxisPrice(v, "mc" | "price")`, `priceParts(v)` (returns `{ lead, zeros, digits } | null`).

**`src/components/ui/controls.tsx`** (new, `"use client"`):

- `CategoryTabs({ tabs: { id, label, count? }[], value, onChange, variant?: "cat" | "detail", className? })`: measured underline, `role="tablist"`. Tabs with `count === 0` are dropped.
- `Toggle({ pressed, onChange, children, count?, title? })`: `.preset`.
- `Disclosure({ summary, openSummary?, defaultOpen?, children })`
- `Roll({ text, className?, ariaLabel? })`
- `useChangeFlash(value: number | null): string`
- `CopyButton({ value, label?="Copy" })`
- `useHotkeys(map: Record<string, (e: KeyboardEvent) => void>, enabled?=true)`: ignores fields and modifiers.
- `WindowCells({ cells: { w: Window; value: number | null }[] })`: uses `useLens()`; null cells are disabled.

**`src/components/ui/viz.tsx`** (existing exports kept, restyled per 5.11):

- Kept: `Tone`, `toneOf`, `TimedPoint`, `Sparkline` (same props), `SplitBar`, `RangeBar`, `DivergingBar`, `Meter` (adds `tone?`), `Delta` (now `Signed`), `Term` (solid underline), `pathFromChanges`.
- New:
  - `DistributionBar({ segments: { label, value, color? }[], height?=12, labels?=true })`
  - `TickRuler({ values: number[], labels?: string[], size?: "md" | "lg" })`
  - `StrokeField({ items: { change: number | null; volume: number | null }[], width, height })`
  - `ZoneMeter({ value, zoneKey, width?=180, height?=10 })`

**Site chrome:**

- **`site/topbar.tsx`:** `TopBar({ active?: "markets" | "wallets"; sol?: boolean = true })`, with `AppFooter()` kept.
- **`site/command.tsx`:** `CommandBar({ className? })` and `CommandInline({ autoFocus? })` keep their APIs.
- **`site/statusbar.tsx`** (new, client): `StatusBar({ left?: ReactNode; updatedAt?: number | null; lensKeys?: "1–4" | "1–2" | null })`
- **`site/market-context.tsx`** (new, server): `SolReadout()` (top bar) and `MarketStatusItems()` (status bar left items for token and wallet pages). Both catch errors and render nothing on failure.
- **`site/ticker.tsx`** (new, client): `useNow(periodMs)`, `UtcClock()`, `UpdatedAgo({ at })`.
- **`site/lens.tsx`** (new, client): `type Window = "5m" | "1h" | "6h" | "24h"`, `LensProvider({ windows, defaultWindow?, children })`, `useLens()`, `LensControl({ primary?, className? })`.
- **`site/refresher.tsx`** (new, client): `Refresher({ everyMs?=60000 })`, `MarkReady()` (adds `.ready` once).
- **`src/app/lab/numerals/page.tsx`** (new): not linked, `robots: { index: false }`. It shows the token hero ($187.6M, $0.0₅2128), a wallet total ($75,418.32), 6 Markets rows, and the deck figures, with Archivo per 2.2 on the left and SF Pro 600 tabular on the right.

### 11.3 What must be preserved in every package

- Every data module in 6.7, with its accuracy wording and coverage notes. `Term` definitions stay, moved to the new labels.
- Read-only messaging and the footer attribution: "Data by CoinGecko API" and "On-chain data provided by GeckoTerminal".
- Accessibility: `aria-label` on figures (full values), `role` and `aria-selected` on tabs, `aria-pressed` on toggles, keyboard paths for every hover behaviour, focus rings, and `prefers-reduced-motion` and `prefers-reduced-transparency` handling.
- Cache Components: data stays in server components with the existing `"use cache"` loaders. Client islands sit inside `<Suspense>`. No `Date.now()` in server render without the existing `io()` pattern.
- No horizontal overflow at 375. Nothing under 13px. Taste rules (section 10).

### 11.4 Package briefs

These are summarised in the structured result returned to the orchestrator. Each brief names the sections to implement, the foundation API to use, and what must be preserved.

### 11.5 Acceptance per package

Each package must pass the section 10 QA on its pages at the three viewports, plus a manual check that the locked desks fit at 1440×900 and 1280×800 and unlock below 720px of height.

### 11.6 Optional extras (cut from the one-day scope; build only with real data)

- Shortcuts sheet (`?`).
- "Watching N" popover in the top bar.
- Lookalikes rail section (CoinGecko search for the same symbol, at least 2 matches).
- Hub progress frames (only if `/networks/solana/tokens/multi` is added and returns `launchpad_details`).
- Breadth filter on the board (clicking "Trending up" dims non-matching tiles).
- Compact sticky token bar on mobile.

---

## 12. References

**Crypto trading terminals (what "terminal" means here)**

- pump.fun board: https://pump.fun/
- pump.fun coin page (graduated): https://pump.fun/coin/6aPXErchjfESVWejxNu4JWM4xdzCMSwooXtgZDrR4rtR
- pump.fun coin page (bonding 93%): https://pump.fun/coin/CeNmcqXsRk8aJBoApi1PA4fitm9WtxemHpaGz1wKpump
- pump.fun Explore table: https://pump.fun/explore
- Terminal by pump.fun (Padre): https://trade.padre.gg/
- Axiom Pulse: https://axiom.trade/pulse
- Axiom docs (portfolio, wallet tracker): https://docs.axiom.trade/axiom/portfolio
- GMGN token page (BONK): https://gmgn.ai/sol/token/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
- GMGN trending: https://gmgn.ai/trend?chain=sol
- GMGN Trenches: https://gmgn.ai/trenches?chain=sol
- Birdeye Terminal (BONK): https://birdeyeterminal.com/solana/token/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
- DexScreener (BONK): https://dexscreener.com/solana/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
- Photon: https://photon-sol.tinyastro.io/
- BullX Neo: https://neo.bullx.io/
- Hyperliquid: https://app.hyperliquid.xyz/trade/HYPE
- Liquid: https://app.liquid.trade/trade/SOL
- Liquid leaderboard: https://app.liquid.trade/leaderboard
- Fomo: https://fomo.family
- Fomo desktop render: https://fomo.family/images/landing/fomo-desktop.webp
- Fomo App Store: https://apps.apple.com/us/app/fomo-never-miss-out/id6741115427

**Awwwards Sites of the Day**

- DeepBook: https://deepbook-v2-wip.webflow.io/
- Terminal Industries: https://terminal-industries.com/
- Shift5: https://shift5.io/
- Hut 8: https://www.hut8.com/
- Cerebrium: https://cerebrium.ai/
- Sui: https://www.sui.io/
- SharpLink: https://www.sharplink.com/
- Zirka Interceptor: https://www.zrk.technology/
- Avalanche: https://www.avax.network/
- Moto Finance: https://www.moto-card.com/
- Anime.js v4 (Site of the Month): https://animejs.com/
- Awwwards' own site UI: https://www.awwwards.com/sites/deepbook

**Apple**

- iPhone 18 Pro: https://www.apple.com/iphone-18-pro/
- MacBook Pro PROLED XDR display: https://www.apple.com/macbook-pro/proled-xdr-display/
- Apple Watch Ultra 4: https://www.apple.com/apple-watch-ultra-4/
- Apple Vision Pro: https://www.apple.com/apple-vision-pro/
- HIG, Materials: https://developer.apple.com/design/human-interface-guidelines/materials
- HIG, Typography: https://developer.apple.com/design/human-interface-guidelines/typography
- HIG, Color: https://developer.apple.com/design/human-interface-guidelines/color
- HIG, Charts: https://developer.apple.com/design/human-interface-guidelines/charts
- SwiftUI Animation: https://developer.apple.com/documentation/swiftui/animation
- Apple Fonts: https://developer.apple.com/fonts/

**Research files (local):** `scratchpad/v4/awwwards.json`, `apple.json`, `audit.json`, and the crypto-terminal research in the workflow brief. The repo's `docs/design-research.md` remains the v1–v3 record.
