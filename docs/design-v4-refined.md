# Tell v4.1 "Refined": final addendum

Status: **final, ready to build.** This file sits on top of `docs/design-v4.md`. Where they disagree, this file wins for materials, detail, type contrast, accent and the component treatments in section 6. **Spec 0.1 in `design-v4.md` still overrides both**: no avatar rings, the `.tcard` recipe, the numerals check never blocking the build, honest failure states.

Base: proposal A ("Instrument"), the panel's winner (135 against 110.5 and 111.5). Ideas grafted from B ("Private desk") and C ("Terminal couture") are noted inline as *(from B)* or *(from C)*. Every must-fix from the three verdicts is folded in. Section 0.2 lists each one and where it lands.

Layouts that work stay put. Layouts change only where the audit found a defect: empty areas, truncation, overflow, or a figure shown twice. Every data module stays, and so does every honest failure sentence, the 1h/24h and 5m/1h/6h/24h lenses, the Cache Components boundaries and the accessibility.

Fonts stay tokens (`--font-sans`, `--font-num`, `--font-mono`). The user is still choosing between Satoshi, Switzer, Instrument Sans, Host Grotesk, Hanken Grotesk, Golos Text, Funnel Sans and Onest. Nothing here picks a face. The only values to retune after that choice are `--num-hero-wght`, `--fig-raise` and `--title-track` (section 4.1).

Reading order for builders: section 0, then 2 (materials), 3 (details), 4 (type), then your package in section 10. Each package brief is also saved as a standalone file (see 10.6).

---

## 0. Decisions

### 0.1 v4.1 over v4

| Topic | v4 | v4.1 |
|---|---|---|
| Surfaces | Four near-blacks, the same white ring on everything | Eight materials (M0 to M7) on one warm graphite ladder, each with its own edge. About 85% of every page stays matte. Each page has 1 to 4 machined surfaces and at most 2 dials |
| `tile-hero` | 9 tiles on the hub | Means "machined instrument": at most 4 per page. The podium and the featured movers stop using it |
| Featured items | Same material as the majors | New `tile-dial`: machined edge, two corner arcs, a vertical tone wash that peaks at **11%**. At most 2 per page |
| Tables and chart | `tile-frame` was transparent, so tables sat on bare canvas | `tile-frame` becomes a **recessed frame**: well fill `#0c0c0e`, a frame hairline and a dark seat. A frame and a pane read as two different materials *(from B)* |
| Table rows | Full-row depth slabs that read as selected rows | **Row-rule gauge**: a 2px bar sitting on each row's inset hairline, scaled by `--p` *(from C)* |
| Fine marks | Many ticks and tracks at ink-5 `#34322f` (about 1.3:1, invisible) | **Visibility floor**: no mark is darker than ink-4 `#5d5953`. ink-5 is deleted (2.3) |
| Gold | Slash, Trending #N, Share, plus spread across the token page | Plus **one gold keyline per page** on the main instrument. Removed from Top 10, Safety, Levels and presets. At most 3 gold elements per viewport |
| Caps labels | Banned | Engraved `.legend`: 13px, w500, caps, 0.12em. **Only on machined or dial surfaces, at most 5 per viewport and 4 per band.** Never on feed, content heads or the status bar |
| Gradient text | none | **None.** `.steel` is not adopted; no `background-clip: text` anywhere *(from B)* |
| Ink | 239 / 170 / 133 | 247 / 226 / 163 / 133, plus `ink-quiet` 107 for large-text figure parts only |
| Weights | 400 / 500 / 600 everywhere | Polarity: words are 400 or 600. 500 only for figures under 28px, controls and legends. Hero figures use `--num-hero-wght` (460) *(from B)* |
| Data marks | Flat 3 to 6px bars | Rulers with needles (3 places only), scale bars with quarter ticks, day graduations, segmented share bars, end flags |
| Heat | 5 coarse bins (3 of the first 6 Board tiles shared one fill) | A continuous fill on a fixed cap per window, with the scale stated in the Board readout *(from B and C)* |
| Token chart, Line mode | Area series fading to transparent | `BaselineSeries` against the range's first open: up tint above, down tint below *(from C)* |
| Term underline | Always on | Only on hover or focus |
| Band heads | Mono index, title, long grey sub | Sticky stays. Adds a specular rule and a dial-index tick. The sub is short, flat ink-3 at w400 |

### 0.2 Must-fix ledger (every item from the three verdicts)

| Must-fix | Where it is fixed |
|---|---|
| Every mark visible; nothing at ink-5; checked at 1x and 2x | 2.1 (ink-5 deleted), 2.3 visibility floor, 7.7 weights table, 9 QA |
| Remove `.steel`, no `background-clip: text` | 3.21 not-adopted table, 6.4 band head, 9 `rg` check |
| Dial and feature wash about 10 to 11%, linear and vertical | 2.4 M3 (`11% → 4% at 128px → 0 at 260px`) |
| Caps legends: at most 5 per viewport, only on M2/M3, none in the feed or status bar | 3.14, 6.2, 6.18, 9 |
| Per-band device cap (1 ruler, 3 legends, 1 framed figure) and a per-viewport cap on distinct devices | 2.7 (1 ruler per pane, 4 legends per band because the deck carries 4, 1 framed figure per band), 3.0 device budget |
| Rulers only on Fear and greed, the movers lane scale and Top 10 | 3.7; podium age and Safety score use scale bars (3.8) |
| Ruler zones abut and never read as dashed | 3.7 (`gap: 0`) |
| `.band-ground` never causes horizontal scroll at 375 | 2.4 M0 (`left: 0; right: 0`) |
| Replace the Markets `.cell-bar` with the row-rule gauge | 3.3b, 6.6, 6.20, 6.28 |
| `tile-frame` gets its own recessed material | 2.4 M1F |
| Sticky `.gt-head` stays opaque with its bottom ring | 2.4 M1F |
| Lane scale stays readable when #01 is an outlier | 6.9 (log scale with a visible caption when #01 is more than 3× #02) |
| CSS defects: stray 2dppx `--mat-frame`, stray `0 0 0 0 #000`, `.fig-cur`/`.fig-cents` at −0.55em | 2.2 (no stray line), 3.5 (clean head shadow), 4.3 (`--fig-raise: -0.3em`) |
| `.edge-gold` must beat the hero ring in Tailwind v4 layers | 2.4: the gold is a custom property (`--edge-top`) read by the ring itself, so no cascade contest exists. 9 has a computed-style check |
| `.vsep` / `.ledger` pseudo-elements must not collide with materials | 2.5 ownership table: separators go on plain wrapper elements |
| Masks and `@property` only on interactive M2/M3, at most 8 per page; asserts run in the browser on all three routes | 2.7, 8, 9 |
| Cumulative hover must not dim data | 3.3b (highlights rows above; nothing is dimmed) |
| Build order: visible changes first; foundation, then the movers band with screenshots for sign-off | 10.0 |
| Continuous heat with the scale stated | 5.3, 6.7 |

---

## 1. Concept

**Instrument.** Tell becomes a precision instrument for markets: a warm-black case with luminous figures, engraved legends and graduated scales, where only the dials that matter are machined. It draws on the following references; each supplies a technique, never a layout.

- **Material logic, from Apple** (Watch Ultra, iPhone Pro): a matte case, a lit edge on the crystal, a bright lead phrase with a grey continuation, and one coloured figure.
- **Watchmaking:**
  - Rolex Daytona: weight polarity and 0.5px rules.
  - Prägen Hätlen: a tonal ladder, and gold used as a metal keyline.
- **Craft, from awwwards sites:**
  - TitanGate: machined borders and specular dividers.
  - ZIRKA: corner arcs and tick rulers.
  - DeepBook: registration marks inside plot wells.
  - Santal: column-origin ticks.
  - Hut 8: thick-thin indicators.
  - Ledger: one bracketed hero figure.
  - Teenage Engineering: start-marked section heads.
- **Hierarchy, from product UIs:**
  - Fey: a wide brightness range, flag end labels, tinted change chips.
  - Mercury: banking-grade numerals and area fills that never reach zero.
  - Linear: seated cards.
  - Raycast: edges painted above content, physical keycaps.
  - Vercel: rings with a black underlay, guides that fade at both ends.
  - Kraken: warm alpha overlays and cumulative hover.
  - Liquid: a featured market with its own material.
  - Robinhood Legend: high and low labelled on the plot.
- **Density and the featured-market idea, from the terminals** (Axiom, GMGN, pump.fun, Liquid, Fomo). None of their layouts is copied.

What makes it read as expensive rather than busy is **inequality**. Most surfaces stay matte and quiet, and each band spends its finish on one or two instruments. Every finish has to be visible at 100% zoom: an invisible detail is why each earlier round still read as "too simple".

---

## 2. Material system

### 2.1 Tonal ladder and ink (replace the surface and ink block in `@theme static`)

```css
@theme static {
  /* One warm-graphite family. A surface sits only on the step directly below it (2.6). */
  --color-bg: #09090a;        /* M0 canvas, gutters (unchanged) */
  --color-well: #0c0c0e;      /* M5 wells, M1F frames, segmented tracks, index plates (unchanged) */
  --color-pane: #111113;      /* M1 matte pane (unchanged) */
  --color-panel: #111113;     /* v3 alias */
  --color-surface: #111113;   /* v3 alias */
  --color-seat: #141417;      /* NEW M4 seat: cards nested in a pane */
  --color-raised: #17171a;    /* M2 and M3 instrument and dial faces, chips (unchanged value) */
  --color-lift: #1d1d21;      /* NEW thumbs, selected window cell, keycap top */
  --color-hover: #1c1c20;     /* opaque hover: palette rows only; everything else uses --ov-* */
  --color-press: #232327;

  --color-line-faint: rgb(255 255 255 / 0.04);
  --color-line: rgb(255 255 255 / 0.065);
  --color-line-strong: rgb(255 255 255 / 0.12);
  --color-line-hot: rgb(255 255 255 / 0.22);

  /* Ink. Contrast on pane #111113 */
  --color-ink-hi: #f7f5f1;     /* 17.3:1 titles, featured names, hero figures, active tab and nav. About 10 per viewport */
  --color-ink: #e2ded7;        /* 14.4:1 primary text and table values (was #efebe4) */
  --color-ink-2: #a39e96;      /*  7.1:1 supporting values, prose (was #aaa59d) */
  --color-ink-3: #85807a;      /*  4.8:1 labels, the smallest text colour (unchanged) */
  --color-ink-quiet: #6b6761;  /*  3.4:1 LARGE TEXT ONLY: figure parts on 22px+ figures, tickers after 22px+ names */
  --color-ink-4: #5d5953;      /*  2.7:1 NEVER TEXT. The ONLY colour for minor ticks, baselines, empty tracks, rails */
  /* --color-ink-5 is deleted. Any existing reference is migrated to --color-ink-4. */

  /* Muted direction for ordinary items (featured items keep full up/down) */
  --color-up-mute: #5fb085;    /* 7.2:1 */
  --color-down-mute: #cf6f69;  /* 5.5:1 */
}

@media (prefers-contrast: more) {
  :root {
    --color-up: #5fd497; --color-down: #ff7a74;
    --color-up-mute: #5fd497; --color-down-mute: #ff7a74;
    --color-ink-2: #b4afa8; --color-ink-3: #a39e96; --color-ink-quiet: #8b867f; --color-ink-4: #7a756e;
    --line-hair: rgb(255 255 255 / 0.16); --line-hair-strong: rgb(255 255 255 / 0.24);
    --ring-pane: 0 0 0 1px rgb(255 255 255 / 0.18);
  }
}
```

The gold tokens (`--color-accent #e3ad4b`, `--color-accent-hi`, `--color-accent-ink`, `--color-accent-line`) and `--color-up #3dbf7f`, `--color-down #ec5b56`, `--color-warn #f2873b` are unchanged.

Mirror these in `src/lib/theme.ts` `COLORS`:
- changed: `ink: "#e2ded7"`, `ink2: "#a39e96"`, `inkHi: "#f7f5f1"`;
- new: `seat: "#141417"`, `lift: "#1d1d21"`, `inkQuiet: "#6b6761"`, `upMute: "#5fb085"`, `downMute: "#cf6f69"`;
- deleted: any `ink5`.

### 2.2 Hairlines, overlays, shadows and motion tokens (`:root`)

```css
:root {
  /* A hairline is 1px at 1x and 0.5px (one device pixel) at 2x */
  --hair: 1px;
  --line-hair: rgb(255 255 255 / 0.07);
  --line-hair-strong: rgb(255 255 255 / 0.12);

  /* M1 ring. At 2x: a light 0.5px hairline over a dark 1px seat (Linear, Vercel) */
  --ring-pane: 0 0 0 1px rgb(255 255 255 / 0.065);

  /* Warm alpha overlays replace opaque hover fills, so heat and gauges stay visible under hover (Kraken) */
  --ov-1: rgb(190 180 165 / 0.035);
  --ov-2: rgb(190 180 165 / 0.06);
  --ov-3: rgb(190 180 165 / 0.09);

  --mat-pane: var(--ring-pane), inset 0 1px 0 rgb(255 255 255 / 0.03);
  --mat-frame: 0 0 0 var(--hair) rgb(255 255 255 / 0.09), 0 0 0 calc(var(--hair) + 1px) rgb(0 0 0 / 0.55), inset 0 1px 0 rgb(0 0 0 / 0.45);
  --mat-instrument: 0 0 0 1px rgb(0 0 0 / 0.7), 0 1px 2px rgb(0 0 0 / 0.5), 0 12px 24px -16px rgb(0 0 0 / 0.8);
  --mat-well: inset 0 1px 0 rgb(0 0 0 / 0.6), inset 0 -1px 0 rgb(255 255 255 / 0.05), inset 0 0 0 1px rgb(255 255 255 / 0.03);
  --mat-glass:
    inset 1.5px 1.5px 0.5px -1px rgb(255 255 255 / 0.22),
    inset -1.5px -1.5px 0.5px -1px rgb(255 255 255 / 0.08),
    0 0 0 1px rgb(255 255 255 / 0.075),
    0 0 0 1px #000,                 /* listed second, so it paints under the white ring: the edge is a constant grey over any backdrop */
    0 1px 1px rgb(0 0 0 / 0.25),
    0 4px 8px -4px rgb(0 0 0 / 0.45),
    0 16px 32px -8px rgb(0 0 0 / 0.55);
  --shadow-float: 0 0 0 0.5px rgb(255 255 255 / 0.12), 0 1px 1px rgb(0 0 0 / 0.07), 0 3px 2px rgb(0 0 0 / 0.04), 0 2px 32px rgb(0 0 0 / 0.35);
  --shadow-modal: 0 16px 48px 8px rgb(0 0 0 / 0.2), 0 0 0 0.5px rgb(0 0 0 / 0.75), 0 4px 8px rgb(0 0 0 / 0.4), 0 12px 32px rgb(0 0 0 / 0.8);

  /* Gold as metal. No var() inside, so it is safe to define here */
  --gold-keyline: linear-gradient(90deg, rgb(227 173 75 / 0) 0, rgb(243 213 144 / 0.9) 26%, rgb(227 173 75 / 0.34) 62%, rgb(227 173 75 / 0) 100%);

  /* Motion (section 8) */
  --ease-instrument: cubic-bezier(0.215, 0.61, 0.355, 1);
  --ease-light: cubic-bezier(0.4, 0, 0.6, 1);
  --dur-hover: 120ms; --dur-light: 320ms; --dur-needle: 360ms; --dur-press: 120ms;
}
@media (min-resolution: 2dppx) {
  :root {
    --hair: 0.5px;
    --line-hair: rgb(255 255 255 / 0.12);
    --line-hair-strong: rgb(255 255 255 / 0.19);
    --ring-pane: 0 0 0 0.5px rgb(255 255 255 / 0.14), 0 0 0 1px rgb(0 0 0 / 0.6);
  }
}

/* Top-edge light for M2/M3. Declared at the top level, outside any @layer */
@property --edge { syntax: "<number>"; inherits: true; initial-value: 0.2; }
```

Delete the old `@media (min-resolution: 2dppx) { … --mat-frame … }` line. `--hair` replaces it, and `--mat-frame` above already uses `--hair`. The 2dppx block defines no other token.

### 2.3 Visibility floor (new, binding)

The verdicts were unanimous: earlier rounds drew their finest detail in near-invisible greys, so the build looked plain again. From now on:

1. **Marks.** Every tick, baseline, empty track, rail and separator uses `--color-ink-4` (`#5d5953`) or brighter. Minimum contrast: 2.6:1 on `#17171a`, 2.7:1 on `#111113`, 2.8:1 on `#0c0c0e`. Majors and needles use ink-3 or ink-hi.
2. **White-alpha hairlines** are at least `0.065` at 1x and `0.11` at 2x. Fading separators peak at `0.12` or more.
3. **Area washes and sheens** peak at `0.03` white or more, or `10%` tone or more for featured washes. Ground gradients may fade to 0, but only from a visible peak.
4. **Check at 100% zoom** on a 1x display and a 2x display, at 1440×900 and 375×812. A detail you can't see in either is **deleted, not kept**. Section 9 has the scripted check.

### 2.4 The eight materials

**M0 Canvas and band ground.** `body { background: var(--color-bg); }`. Each hub band has a lit shelf under its head. It never extends past the band box, so 375 never scrolls sideways.

```css
.band-ground { position: relative; isolation: isolate; }
.band-ground::before {
  content: ""; position: absolute; z-index: -1; pointer-events: none;
  left: 0; right: 0; top: 56px; height: 280px; border-radius: 20px 20px 0 0;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.03) 0, rgb(255 255 255 / 0.012) 120px, rgb(255 255 255 / 0) 280px);
}
```

**M1 Matte pane** (`tile`, `tile-flush`). This is the ordinary content surface: no gradient and no lit edge.

```css
@utility tile {
  position: relative; isolation: isolate;
  background: var(--color-pane); border-radius: 14px; box-shadow: var(--mat-pane);
  &:is(a, button, [data-interactive]) { transition: box-shadow var(--dur-hover) linear; }
  &:is(a, [data-interactive]):hover { box-shadow: 0 0 0 1px var(--line-hair-strong), inset 0 1px 0 rgb(255 255 255 / 0.045); }
  &:is([aria-selected="true"], [aria-current="true"]) { box-shadow: var(--ring-selected); }
  &:focus-visible { box-shadow: var(--ring-focus); }
}
@utility tile-flush {
  position: relative; isolation: isolate; display: flex; flex-direction: column; min-height: 0;
  background: var(--color-pane); border-radius: 14px; box-shadow: var(--mat-pane); overflow: clip;
}
```

**M1F Recessed frame** (`tile-frame`), for tables and table tabs. It is darker than a pane, with a frame hairline and a dark seat, so a frame beside a pane reads as a second material *(from B)*.

```css
@utility tile-frame {
  position: relative; isolation: isolate; display: flex; flex-direction: column; min-height: 0;
  background: var(--color-well); border-radius: 14px; box-shadow: var(--mat-frame); overflow: clip;
}
/* The sticky head stays opaque and keeps its bottom ring while rows scroll under it */
.tile-frame .gtable .gt-head {
  background: var(--color-well);
  box-shadow: inset 0 calc(var(--hair) * -1) 0 var(--line-hair-strong), 0 1px 0 rgb(0 0 0 / 0.6);
}
.tile-frame > .pane-head, .tile-frame > header { background: var(--color-well); }
```

**M2 Instrument, machined** (`tile-hero`). The top edge is lit and its brightness changes along its length. The sides fade, a dark seat sits outside, the face is top-lit over 96px, and labels are kept at AA on the lit face *(from C)*.

```css
@utility tile-hero {
  --edge: 0.2;
  --color-ink-3: #8f8a84;            /* 4.7:1 on the lit top of the face */
  position: relative; isolation: isolate; border-radius: var(--tile-r, 14px);
  background: linear-gradient(180deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0) 96px), var(--color-raised);
  box-shadow: var(--mat-instrument);
  transition: --edge var(--dur-light) var(--ease-light), transform var(--dur-press) var(--ease-light);
  &::before {                        /* the lit ring: a 1px masked border, no layout shift */
    content: ""; position: absolute; inset: 0; z-index: -1; padding: 1px; border-radius: inherit; pointer-events: none;
    background:
      var(--edge-top, linear-gradient(90deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / var(--edge)) 30%, rgb(255 255 255 / 0.07) 68%, rgb(255 255 255 / 0.12))) top / 100% 1px no-repeat,
      linear-gradient(180deg, rgb(255 255 255 / 0.11), rgb(255 255 255 / 0.07) 36px, rgb(255 255 255 / 0.065) 70%, rgb(255 255 255 / 0.08));
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    mask-composite: exclude;
  }
  &:is(a, button, [data-interactive]):hover { --edge: 0.3; }
  &:is(a, button, [data-interactive]):active { transform: translateY(1px); }
  &:is([aria-selected="true"], [aria-current="true"]) { box-shadow: var(--ring-selected), var(--mat-instrument); }
  &:focus-visible { box-shadow: var(--ring-focus), var(--mat-instrument); }
}
```

**Gold keyline, one element per page.** The ring reads `--edge-top`, so gold is a custom property and there is no cascade contest with the utility's own `::before`. This settles the "`.edge-gold` versus layers" must-fix.

```css
.edge-gold { --edge-top: var(--gold-keyline); }
```

It is 1px, with no blur and no shadow. Where the gold fades at its ends, the steel side gradient shows through.

**M3 Dial, featured** (`tile-dial`). It is M2 plus two bright corner arcs and a vertical tone wash that peaks at 11% *(the wash strength is from B)*. It marks the single featured item of a band.

```css
@utility tile-dial {
  --edge: 0.22; --tone: transparent; --arc: 28px; --arc-a: 0.36;
  --color-ink-3: #8f8a84;
  position: relative; isolation: isolate; border-radius: var(--tile-r, 14px);
  background:
    linear-gradient(180deg,
      color-mix(in oklab, var(--tone) 11%, transparent) 0,
      color-mix(in oklab, var(--tone) 4%, transparent) 128px,
      transparent 260px),
    linear-gradient(180deg, rgb(255 255 255 / 0.045), rgb(255 255 255 / 0) 96px),
    var(--color-raised);
  box-shadow: var(--mat-instrument);
  transition: --edge var(--dur-light) var(--ease-light), transform var(--dur-press) var(--ease-light);
  &::before { /* identical to tile-hero::before, including var(--edge-top, …) */
    content: ""; position: absolute; inset: 0; z-index: -1; padding: 1px; border-radius: inherit; pointer-events: none;
    background:
      var(--edge-top, linear-gradient(90deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / var(--edge)) 30%, rgb(255 255 255 / 0.07) 68%, rgb(255 255 255 / 0.12))) top / 100% 1px no-repeat,
      linear-gradient(180deg, rgb(255 255 255 / 0.11), rgb(255 255 255 / 0.07) 36px, rgb(255 255 255 / 0.065) 70%, rgb(255 255 255 / 0.08));
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude;
  }
  &::after {  /* corner arcs: top-left and bottom-right, neutral ink, never red or green */
    content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none;
    box-shadow: inset 0 0 0 1px rgb(239 235 228 / var(--arc-a));
    -webkit-mask: linear-gradient(#000 0 0) top left / var(--arc) var(--arc) no-repeat, linear-gradient(#000 0 0) bottom right / var(--arc) var(--arc) no-repeat;
    mask: linear-gradient(#000 0 0) top left / var(--arc) var(--arc) no-repeat, linear-gradient(#000 0 0) bottom right / var(--arc) var(--arc) no-repeat;
  }
  &:is(a, button, [data-interactive]):hover { --edge: 0.32; --arc-a: 0.48; }
  &:is(a, button, [data-interactive]):active { transform: translateY(1px); }
  &:focus-visible { box-shadow: var(--ring-focus), var(--mat-instrument); }
}
```

Usage: `<article class="tile-dial [--tile-r:8px] [--arc:24px]" style="--tone: var(--color-up)">`. Set `--tone` only from the item's own data (its 24h direction). Leave it `transparent` for neutral dials: the token chart pane and the bag board. Nested dials set `--tile-r: 8px`. Never override the radius with `rounded-*`, because utility order in Tailwind v4 is not guaranteed.

**M4 Seat** (`seat`), for minor cards inside a pane: Movers #02 and #03, post-mortem evidence cards, Tokenomics cells.

```css
@utility seat {
  position: relative; isolation: isolate; border-radius: 8px; background: var(--color-seat);
  box-shadow: inset 0 0 0 var(--hair) var(--line-hair-strong), inset 0 1px 0 rgb(255 255 255 / 0.03), 0 0 0 1px rgb(0 0 0 / 0.5);
  transition: box-shadow var(--dur-hover) linear, background-color var(--dur-hover) linear;
  &:is(a, button, [data-interactive]):hover { background: color-mix(in oklab, var(--color-seat), white 2.5%); box-shadow: inset 0 0 0 var(--hair) rgb(255 255 255 / 0.2), inset 0 1px 0 rgb(255 255 255 / 0.04), 0 0 0 1px rgb(0 0 0 / 0.5); }
}
```

**M5 Well, engraved** (`well`): a dark inner edge at the top and a light one at the bottom, as if cut into the face.

```css
@utility well { position: relative; background: var(--color-well); border-radius: 8px; box-shadow: var(--mat-well); }
/* M5b Bezel-set well: a dark 1px seat, then a 1px light chamfer outside it. At most one per page. */
@utility well-bezel { position: relative; background: var(--color-well); border-radius: 8px;
  box-shadow: var(--mat-well), 0 0 0 1px rgb(0 0 0 / 0.65), 0 0 0 2px rgb(255 255 255 / 0.08); }
```

**M6 Glass**, for floating layers only: palette, tooltips, chart scrub readout, popovers, the stuck top bar.

```css
.glass {
  background: rgb(20 20 23 / 0.82);
  -webkit-backdrop-filter: saturate(140%) blur(20px); backdrop-filter: saturate(140%) blur(20px);
  box-shadow: var(--mat-glass);
}
@media (prefers-reduced-transparency: reduce) { .glass { background: #17171a; -webkit-backdrop-filter: none; backdrop-filter: none; } }
@supports not (backdrop-filter: blur(1px)) { .glass { background: rgb(20 20 23 / 0.97); } }
```

**M7 Ledger row**: a row with no surface, flat on its pane or frame, separated by an inset hairline (D3). It is used for Movers #04 and below, table rows, pool cards, narratives, news, catalysts and the Today list.

`@media (forced-colors: active) { .tile-hero, .tile-dial, .seat, .tile-frame { border: 1px solid CanvasText; } }`

### 2.5 Pseudo-element ownership (binding)

A class may use only the pseudo-elements it owns. Never put two owners on one element. Move the second one onto a wrapper `<div>` or `<span>`. Page code never adds `before:` or `after:` utilities to these.

| Class | `::before` | `::after` | Notes |
|---|---|---|---|
| `tile-hero` | lit ring | free | |
| `tile-dial` | lit ring | corner arcs | |
| `seat`, `well`, `well-bezel`, `tile`, `tile-frame` | free | free | |
| `.vsep > * + *` | separator | free | Children must be plain wrappers. To separate materials, wrap each in a `div` |
| `.ledger > * + *` | free | row rule | Children must not be `tile-dial` or `reg-*` |
| `.gtable .gt-row` | row-rule gauge | row rule | |
| `.pane-head.lead` | free | start-mark | |
| `.band-head` | free | specular rule | |
| `.band-ground` | ground | free | |
| `.reg-plus` | plus marks | free | Combine with `well` only |
| `.reg-l`, `.fig-bracket`, `.fig-frame` | used | used | Nothing else on the element |
| `.time-rail` (container) / `.time-rail > .tr-item` | rail / tick | free / free | |
| `.edge-lit` | lit ring | free | |
| `.btile`, treemap `.face` | free | edge ring | |

### 2.6 Nesting and concentric radii

Rule: a surface sits only on the step directly below it. A `well` is the exception because it is cut into its parent. Inner radius is the outer radius minus the inset; when the inset is equal to or larger than the outer radius, the inner radius is 6.

| Outer | Inset | Inner | Where |
|---|---|---|---|
| Tile 14 | 6 | 8 | Lane cards (dial, seats) inside Gainers/Losers, the chart plot well, the bag-board well, Board tiles |
| Tile 14 | 4 | 10 | SOL bezel well inside the deck |
| Dial 8 | 16 to 20 | 6 | The 7d chart well inside the #01 card |
| Segmented track 10 | 3 | 7 | Thumb |
| Window strip 12 | 4 | 8 | Window cells |
| Well 8 | 4 | 4 | Treemap cells inside the bag-board well |
| Chip 6, index plate 6, keycap 6 | n/a | n/a | n/a |
| Avatar | n/a | `round(size × 0.24)` | unchanged |

### 2.7 Who gets which material, and the budgets (the "not equal" contract)

| Page | M2 machined | Gold keyline | M3 dial | M5b bezel | M1F frame | `reg-plus` | Bracket | Everything else |
|---|---|---|---|---|---|---|---|---|
| `/` | Deck, BTC, ETH, SOL (4) | Deck | #01 Gainer (`--tone` up), #01 Loser (`--tone` down) | SOL well in the deck | Markets | none | none | M1: Board, lanes, podium strip, New pools, Launchpads, Attention, Narratives, News. M4: Movers #02 and #03. M7: all rows |
| `/t` | Identity bar (1) | Identity bar | Chart pane (`--tone` transparent) | Flow window strip | Bottom tabs | Chart plot well | Market cap | M1: feed, rail. M7: rows, catalysts. M4: Tokenomics cells |
| `/w` | Identity bar (1) | Identity bar | Bag board (`--tone` transparent) | none | Holdings | Treemap well | Total value | M1: Value, Today, Post-mortem. M4: evidence cards |
| `/w` landing | Input card (1) | none | none | none | none | none | none | |

**Hard budgets:**

| Budget | Limit |
|---|---|
| Gold keyline | 1 per page |
| Gold elements per viewport | 3 or fewer (slash, keyline, Share or Trending #1; focus and selection count only while active) |
| `tile-dial` | 2 or fewer per page |
| `tile-hero` | 4 or fewer per page |
| `well-bezel`, `reg-plus`, `fig-bracket` | 1 or fewer each per page |
| `.pane-head.lead` | 3 or fewer per page, 2 or fewer per viewport |
| `.legend` | 5 or fewer per viewport, 4 or fewer per band, and only inside M2/M3 |
| Rulers | 1 or fewer per pane (the movers band has one per lane, Gainers and Losers); used in 3 places site-wide (3.7) |
| Framed or bracketed figures | 1 or fewer per band |
| Distinct counted devices (3.0) | 6 or fewer per viewport |
| Masked elements (`tile-hero`, `tile-dial`, `edge-lit`) | 8 or fewer per page; `@property` transitions only on interactive ones |
| Figures over 22px | 3 or fewer per viewport (v4 rule kept) |

---

## 3. Detail vocabulary

Every detail lists where it is used and where it is never used. Restraint is part of the spec.

### 3.0 Device budget

These are the **counted devices**: D7 ruler, D8 scale bar, D9 day graduations, D10 plus marks, D11 L-corners, D13 bracket, D16 figure frame, D19c change chip, D20 time rail, D21 segmented bar, and the 7.3 end flag. **At most 6 distinct kinds may be visible in one viewport.** Several instances of one kind count once. Base structure (D1 to D6, D12, D14, D15, D17, D18, row rules, gauges, SplitBars) is not counted, but each has its own cap.

The page compositions in section 6 fit this budget:
- hub movers viewport: ruler, scale, days, frame, chip, end flag;
- token first viewport: bracket, chip, ruler, scale, plus marks, L-corners.

### D1 Specular rule (structural breaks only)

```css
.rule-spec { display: block; height: 1px; border: 0; margin: 0;
  background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.16) 32%, rgb(255 255 255 / 0.06) 64%, rgb(255 255 255 / 0.1) 88%, rgb(255 255 255 / 0.03)); }
```

- **Use:** under every band head (as `.band-head::after`, 6.4), the bottom edge of the top bar, the top edge of the status bar.
- **Never:** table rows, inside panes, under pane heads.

### D2 Fading vertical separator

```css
.vsep { --vsep-gap: 24px; column-gap: var(--vsep-gap); }
.vsep > * + * { position: relative; }
.vsep > * + *::before { content: ""; position: absolute; left: calc(var(--vsep-gap) / -2); top: 8px; bottom: 8px; width: 1px; pointer-events: none;
  background: linear-gradient(rgb(255 255 255 / 0), rgb(255 255 255 / 0.13) 50%, rgb(255 255 255 / 0)); }
/* Stacked form on phones */
@media (max-width: 639px) {
  .vsep.stack-sm { row-gap: var(--vsep-gap); }
  .vsep.stack-sm > * + *::before { left: 0; right: 0; top: calc(var(--vsep-gap) / -2); bottom: auto; width: auto; height: 1px;
    background: linear-gradient(90deg, rgb(255 255 255 / 0), rgb(255 255 255 / 0.13) 50%, rgb(255 255 255 / 0)); }
}
```

- **Use:** between deck cells 2 to 5, token identity pairs, wallet identity stats, podium cells, Flow window cells, majors footer facts, Board readout items. Children are plain wrappers (2.5).
- **Never:** inside tables, between chips.

### D3 Row hairlines, inset to the text column

**D3a Ledger lists:**

```css
.ledger { --rule-x: 0px; }
.ledger > * { position: relative; }
.ledger > * + *::after { content: ""; position: absolute; top: 0; left: var(--rule-x); right: 0; height: var(--hair); background: var(--line-hair); pointer-events: none; }
.ledger > [data-interactive] { border-radius: 8px; transition: background-color var(--dur-hover) linear; }
.ledger > [data-interactive]:hover { background: var(--ov-2); }
.ledger > :hover::after, .ledger > :hover + *::after { opacity: 0; }
```

Set `--rule-x` to the avatar width plus its gap: 64px for movers rows, 56px for pool cards, 52px for news, 38px for catalysts.
- **Use:** Movers #04 and below, New pools, Launchpads, Attention, Narratives, News, Catalysts, the Today list, the wallet funnel.
- **Never:** around cards or seats.

**D3b Table rows: the row rule and the row-rule gauge** *(from C)*. This replaces the v4 depth slab and A's `.cell-bar`.

```css
.gtable .gt-row { position: relative; isolation: isolate; }
.gtable .gt-row::after {   /* the rule, inset to the text column */
  content: ""; position: absolute; left: var(--rule-x, 16px); right: 16px; bottom: 0; height: var(--hair);
  background: var(--line-hair); pointer-events: none; z-index: 0;
}
.gtable .gt-row:last-child::after { display: none; }
.gtable .gt-row::before {  /* the gauge: a 2px bar sitting on the rule, scaled by --p (0..1) */
  content: ""; position: absolute; left: var(--rule-x, 16px); right: 16px; bottom: 0; top: auto; width: auto; height: 2px; z-index: 1;
  border-radius: 1px 1px 0 0; pointer-events: none;
  background: var(--gauge, rgb(239 235 228 / 0.34));
  transform-origin: left; transform: scaleX(var(--p, 0));
  transition: transform var(--dur-state) var(--ease-highlight);
}
.gtable .gt-row:hover { background: var(--ov-2); }
.gtable .gt-row:hover::after, .gtable .gt-row:has(+ .gt-row:hover)::after { opacity: 0; }   /* the hover plate reads clean; the gauge stays */
.gtable .gt-row[aria-selected="true"] { background: var(--ov-3); box-shadow: inset 2px 0 0 var(--color-accent); }

/* Cumulative hover (Kraken): this row and every row above it light up. Nothing is dimmed. */
.gtable.cumulative .gt-row:is(:hover, :focus-within),
.gtable.cumulative .gt-row:has(~ .gt-row:is(:hover, :focus-within)) { background: var(--ov-2); }
.gtable.cumulative .cum { display: none; }
.gtable.cumulative .gt-row:is(:hover, :focus-within) .cum { display: inline; }
.gtable.cumulative .gt-row:is(:hover, :focus-within) .cum-off { display: none; }
```

Rows that already carry `--p` from the v4 depth fill become gauges with **no markup change**. `--gauge` may be `color-mix(in oklab, var(--color-up) 60%, transparent)` or `color-mix(in oklab, var(--color-down) 60%, transparent)`, or left unset (warm ink).
- **Use:** Markets, Holders, Holdings, Pools, Large trades.
- **Never:** a full-row background slab, anywhere.

### D4 Lead pane head with a start-mark (at most 2 per viewport)

```css
.pane-head { box-shadow: inset 0 calc(var(--hair) * -1) 0 var(--line-hair); }
.pane-head.lead { position: relative; min-height: 52px; }
.pane-head.lead .pane-title { font-size: 17px; line-height: 24px; letter-spacing: -0.012em; color: var(--color-ink-hi); }
.pane-head.lead::after { content: ""; position: absolute; left: 16px; bottom: 0; width: 32px; height: 2px; border-radius: 1px 1px 0 0; background: var(--color-ink-hi); }
.pane-head.lead[data-tone="up"]::after { background: var(--color-up); }
.pane-head.lead[data-tone="down"]::after { background: var(--color-down); }
```

- **Use:** Gainers (tone up), Losers (tone down), Why it moved, Flow, Holdings.
- **Never:** Markets (its tab indicator does this job), the Board, News, rail sections after Flow.

### D5 Column-origin ticks on numeric headers

```css
.gtable.ticked .gt-head > :not(:first-child) { position: relative; }
.gtable.ticked .gt-head > :not(:first-child)::after { content: ""; position: absolute; right: 12px; bottom: 0; width: 1px; height: 6px; background: var(--color-ink-4); pointer-events: none; }
.gtable.ticked .gt-head > :last-child::after { right: 16px; }
.gtable.ticked .gt-head > .tl::after { right: auto; left: 12px; }   /* left-aligned text columns */
.gtable .gt-head { height: 36px; box-shadow: inset 0 calc(var(--hair) * -1) 0 var(--line-hair-strong); }
```

- **Use:** Markets, Holdings, Holders, Trading zones price axis.
- **Never:** rail mini-tables (Flow rows, Sell size).

### D6 Thick-thin tab indicator (Hut 8)

```css
.tabs-cat, .tabs-detail { box-shadow: inset 0 calc(var(--hair) * -1) 0 var(--line-hair-strong); }
.tabs-cat button, .tabs-detail button { color: var(--color-ink-3); transition: color var(--dur-hover) linear; }
.tabs-cat button:hover, .tabs-detail button:hover { color: var(--color-ink-2); }
.tabs-cat button[aria-selected="true"], .tabs-detail button[aria-selected="true"] { color: var(--color-ink-hi); }
.tab-underline { height: 2px; border-radius: 1px 1px 0 0; background: var(--color-ink-hi);
  transition: transform var(--dur-needle) var(--ease-instrument), width var(--dur-needle) var(--ease-instrument); }
.navlink { color: var(--color-ink-3); } .navlink:hover { color: var(--color-ink-2); }
.navlink[aria-current="page"] { color: var(--color-ink-hi); box-shadow: inset 0 -2px 0 var(--color-ink-hi); }
```

Weight stays 600 in both states, so the row never reflows.

### D7 Ruler: a graduated meter with a needle (3 places only)

This replaces flat coloured meters for bounded 0-to-N readings. Ticks are an inline SVG with crisp, non-scaling strokes, so they land on whole pixels at any width *(from C)*. Zones **abut** (no gaps), so the strip never reads as dashed.

```tsx
// ui/viz.tsx
<Ruler value={19} min={0} max={100} majors={[0, 25, 50, 75, 100]} minorStep={5}
       labels="ends" zones={[{ color: "#ec5b56", on: true }, { color: "#c9824f" }, { color: "var(--color-ink-4)" }, { color: "#5e9e78" }, { color: "#3dbf7f" }]}
       marks={[{ at: 42, color: "var(--color-up-mute)" }]} cut="raised" scale="linear" width={181}
       ariaLabel="Fear and greed 19 of 100, extreme fear" />
```

```html
<div class="ruler" style="--v:19; --ruler-w:181px; --ruler-cut: var(--color-raised)" role="img" aria-label="Fear and greed 19 of 100, extreme fear">
  <div class="ruler-scale">
    <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
      <line class="maj" x1="0" x2="0" y1="3" y2="12"/> … <line class="min" x1="5" x2="5" y1="7" y2="12"/> …
      <line class="base" x1="0" x2="100" y1="11.5" y2="11.5"/>
    </svg>
    <i class="ruler-mark" style="--at:42; --mark: var(--color-up-mute)" aria-hidden="true"></i>
    <i class="ruler-needle" aria-hidden="true"></i>
  </div>
  <span class="ruler-zones" aria-hidden="true"><i style="--z:#ec5b56" data-on></i><i style="--z:#c9824f"></i><i></i><i style="--z:#5e9e78"></i><i style="--z:#3dbf7f"></i></span>
  <div class="ruler-labels" aria-hidden="true"><b style="--at:0">0</b><b style="--at:100">100</b></div>
</div>
```

```css
.ruler { --v: 0; position: relative; display: grid; width: var(--ruler-w, 181px); max-width: 100%; flex: none; }
.ruler.fluid { width: 100%; }
.ruler-scale { position: relative; height: 12px; container-type: inline-size; }
.ruler-scale svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.ruler-scale line { vector-effect: non-scaling-stroke; shape-rendering: crispEdges; stroke-width: 1; }
.ruler-scale .maj { stroke: var(--color-ink-3); }
.ruler-scale .min, .ruler-scale .base { stroke: var(--color-ink-4); }   /* visibility floor: never darker than ink-4 */
.ruler-zones { display: flex; height: 2px; margin-top: 3px; border-radius: 1px; overflow: hidden; }   /* abutting: never dashed */
.ruler-zones > i { flex: 1; background: var(--z, var(--color-ink-4)); opacity: 0.45; }
.ruler-zones > i[data-on] { opacity: 1; }
.ruler-mark { position: absolute; bottom: 0; width: 1px; height: 10px; left: calc((100% - 1px) * var(--at) / 100); background: var(--mark, var(--color-ink-2)); }
.ruler-needle { position: absolute; left: 0; bottom: -5px; width: 2px; height: 19px; border-radius: 1px; background: var(--color-ink-hi);
  box-shadow: 0 0 0 1px var(--ruler-cut, var(--color-pane));   /* a solid cut-out in the surface colour, not a glow */
  translate: calc(var(--v) * 1cqi - 1px) 0;
  transition: translate var(--dur-needle) var(--ease-instrument); }
.ruler-labels { position: relative; height: 18px; margin-top: 4px; font: 400 13px/18px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
.ruler-labels > b { position: absolute; left: calc(var(--at) * 1%); translate: -50% 0; font-weight: inherit; white-space: nowrap; }
.ruler-labels > b:first-child { translate: 0 0; }
.ruler-labels > b:last-child { translate: -100% 0; }
.ruler-caption { font: 400 13px/18px var(--font-sans); color: var(--color-ink-3); }   /* "log scale", shown when scale="log" */
@container (width < 96px) { .ruler-labels { display: none; } }
```

Rules:
- `--v` is always `(value − min) / (max − min) × 100`. With `scale="log"` it is `log10(1 + |value|) / log10(1 + max) × 100`, and a visible `.ruler-caption` "log scale" sits at the right end of the label row. The `aria-label` says so too.
- The active zone comes from the source's key (`zoneKey`), never from the value.
- The needle moves only when the value or lens changes, never on first paint.

**Use, exactly three places:**
1. Fear and greed in the deck (181px, zones on, needle cut `raised`).
2. The movers lane scale (`fluid`, marks on).
3. Top 10 concentration in the token identity bar (121px, no zones, labels "ends" off, needle cut `raised`).

**Never:** share-of-total values (use D8 or D21), podium age, Safety score, decoration without a value.

### D8 Scale bar (row meters with quarter graduations)

```css
.scale { --p: 0; position: relative; display: block; width: var(--scale-w, 97px); height: 8px; flex: none; }
.scale::before { content: ""; position: absolute; inset: 0; pointer-events: none;
  background:
    linear-gradient(90deg, var(--color-ink-4) 0 1px, transparent 1px) 0 100% / calc((100% - 1px) / 4) 7px repeat-x,
    linear-gradient(var(--color-ink-4), var(--color-ink-4)) 0 100% / 100% 1px no-repeat; }
.scale > i { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; border-radius: 0 2px 2px 0;
  background: var(--fill, var(--color-ink-2)); transform-origin: left; transform: scaleX(var(--p));
  transition: transform var(--dur-needle) var(--ease-instrument); }
.scale-row { display: flex; align-items: flex-end; gap: 8px; font: 400 13px/18px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
```

Widths are `4n + 1` px (65, 81, 97, 121) so quarter ticks land on whole pixels.
- **Use:** Movers #04 and below, Attention rows, Narratives, Sell size, the deck launchpad split, podium Newest pool age (0 to 48h, `scale-row` with "0h" and "48h" ends), the Safety GeckoTerminal score (0 to 100, "0" and "100" ends), New pools age, Liquidity in the token identity.
- **Never:** inside tables (they have gauges).

### D9 Day graduations under 7-day lines

```css
.days { position: relative; height: 8px; margin-top: 3px; }
.days > i { position: absolute; bottom: 0; width: 1px; height: 6px; left: calc(var(--x) * 1%); background: var(--color-ink-4); }
.days > i:last-child { height: 8px; background: var(--color-ink-3); }   /* "now" */
```

Draw only when the series has at least 150 points (CoinGecko's hourly 7d sparkline), with ticks at indices `n − 1 − 24k`. With fewer points there are no ticks.
- **Use:** the BTC, ETH and SOL tiles, #01 Gainer, #01 Loser.
- **Never:** #02 and below, Markets 24h sparklines.

### D10 Plus-shaped registration marks (one plot well per page)

```css
.reg-plus { position: relative; }
.reg-plus::before { content: ""; position: absolute; inset: var(--reg-inset, 10px); pointer-events: none; z-index: 1; --c: rgb(255 255 255 / 0.22);
  background:
    linear-gradient(var(--c) 0 0) left 0 top 4px / 9px 1px, linear-gradient(var(--c) 0 0) left 4px top 0 / 1px 9px,
    linear-gradient(var(--c) 0 0) right 0 top 4px / 9px 1px, linear-gradient(var(--c) 0 0) right 4px top 0 / 1px 9px,
    linear-gradient(var(--c) 0 0) left 0 bottom 4px / 9px 1px, linear-gradient(var(--c) 0 0) left 4px bottom 0 / 1px 9px,
    linear-gradient(var(--c) 0 0) right 0 bottom 4px / 9px 1px, linear-gradient(var(--c) 0 0) right 4px bottom 0 / 1px 9px;
  background-repeat: no-repeat; }
```

- **Use:** the token chart plot well (`--reg-inset: 12px`) and the wallet treemap well.
- **Never:** tables, the Board, cards, the hub.

### D11 L-corners (honest failures and empty states, the catalyst lane frame)

```css
.reg-l { position: relative; padding: 14px 16px; border-radius: 8px; }
.reg-l::before, .reg-l::after { content: ""; position: absolute; width: 12px; height: 12px; pointer-events: none; border: 0 solid rgb(239 235 228 / 0.3); }
.reg-l::before { top: 0; left: 0; border-top-width: 1px; border-left-width: 1px; border-top-left-radius: 8px; }
.reg-l::after { bottom: 0; right: 0; border-bottom-width: 1px; border-right-width: 1px; border-bottom-right-radius: 8px; }
.reg-l > p { font: 400 14px/20px var(--font-sans); color: var(--color-ink-2); }
```

Foundation exports `RegNote({ children })`. The wording stays exactly as it is today.
- **Use:** "Liquidity adds and removals weren't checked.", "Couldn't be checked", "Didn't load", "Large trades didn't load.", Attention's empty side, "Too small to draw here: …", the catalyst lane.
- **Never:** on data that loaded.

### D12 Corner arcs

Built into `tile-dial` (M3). They appear nowhere else.

### D13 Bracketed hero figure (one per page)

```css
.fig-bracket { position: relative; display: inline-flex; align-items: baseline; padding: 4px 14px; margin-left: -14px; }
.fig-bracket::before, .fig-bracket::after { content: ""; position: absolute; top: 0; bottom: 0; width: 7px; border: 1px solid rgb(239 235 228 / 0.28); pointer-events: none; }
.fig-bracket::before { left: 0; border-right: 0; border-radius: 4px 0 0 4px; }
.fig-bracket::after { right: 0; border-left: 0; border-radius: 0 4px 4px 0; }
```

The negative margin keeps the digits aligned with the label column.
- **Use:** token market cap, wallet total value.
- **Never:** the hub, or a second figure.

### D14 Engraved legend (5 or fewer per viewport, 4 or fewer per band, M2/M3 only)

```css
.legend { font: 500 13px/18px var(--font-sans); letter-spacing: 0.12em; text-transform: uppercase; margin-right: -0.12em;
  font-feature-settings: "case" 1, "tnum" 1; color: var(--color-ink-3); white-space: nowrap; }
.legend .win { margin-left: 0.6em; font: 400 13px/18px var(--font-mono); letter-spacing: 0; text-transform: none; }
```

Markup: `<span class="legend">Fear and greed</span>`, `<span class="legend">Crypto market<span class="win">24h</span></span>`.

- **The complete list:**
  - deck cell labels: Fear and greed, Crypto market, Trending up, New pools (4);
  - token MARKET CAP (1);
  - wallet TOTAL VALUE (1).
- **Never:** the feed (Summary and Catalysts are not legends), the status bar, M1 panes (the podium included), tables, rail heads, buttons, tabs, chips, body text, band titles, eyebrows above headings.

### D15 Index numerals

```css
.idx { font: 400 13px/18px var(--font-mono); letter-spacing: 0; font-variant-numeric: tabular-nums; color: var(--color-ink-3); }
.idx-plate { display: inline-grid; place-items: center; min-width: 26px; height: 26px; padding: 0 5px; border-radius: 6px; flex: none;
  background: var(--color-well); box-shadow: var(--mat-well);
  font: 600 13px/1 var(--font-mono); font-variant-numeric: tabular-nums; letter-spacing: 0; color: var(--color-ink-2); }
.idx-plate[data-on] { color: var(--color-ink-hi); box-shadow: var(--mat-well), 0 0 0 1px var(--line-hair-strong); }
.idx-plate[data-cat] { box-shadow: inset 0 1px 0 var(--cat), var(--mat-well); }   /* catalyst family colour as a 1px top keyline */
.band-head .idx { display: inline-flex; align-items: center; gap: 10px; font: 500 13px/18px var(--font-mono); color: var(--color-ink-2); }
.band-head .idx::after { content: ""; width: 1px; height: 14px; background: var(--color-ink-4); }   /* a dial index */
```

- **Use:**
  - `.idx-plate[data-on]` on #01 cards;
  - `.idx-plate` on #02 and #03;
  - `.idx-plate[data-cat]` on catalysts, the numbering shared between feed and chart lane;
  - plain `.idx` on rows #04 and below and on table rows.
- **Never:** plates on table rows; decorative ghost numerals.

### D16 Figure frame (the #01 figures only)

```css
.fig-frame { position: relative; display: inline-block; padding: 6px 0; }
.fig-frame::before, .fig-frame::after { content: ""; position: absolute; left: -12px; right: -12px; height: var(--hair); background: var(--line-hair-strong); pointer-events: none; }
.fig-frame::before { top: 0; } .fig-frame::after { bottom: 0; }
```

### D17 Edge-lit control ring (Raycast): brighter at the top and bottom edges, no layout shift

```css
.edge-lit { position: relative; isolation: isolate; }
.edge-lit::before { content: ""; position: absolute; inset: 0; z-index: -1; padding: 1px; border-radius: inherit; pointer-events: none;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.07) 24%, rgb(255 255 255 / 0.065) 76%, rgb(255 255 255 / 0.1));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; }
.edge-lit:hover::before { background: linear-gradient(180deg, rgb(255 255 255 / 0.24), rgb(255 255 255 / 0.1) 24%, rgb(255 255 255 / 0.08) 76%, rgb(255 255 255 / 0.13)); }
```

- **Use:** search trigger, Watch, Filter, Expand.
- **Never:** tiles (they have M2), the gold Share button.

### D18 Physical keycaps (linear only, no radial gradient)

```css
kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0 6px; border-radius: 6px;
  font: 500 13px/1 var(--font-mono); letter-spacing: 0; color: var(--color-ink-2);
  background: linear-gradient(180deg, #1d1d20, #121214);
  box-shadow: 0 1px 0.5px 1px rgb(0 0 0 / 0.45), 0 0 0 1px #000, inset 0 1px 0 rgb(255 255 255 / 0.11), inset 0 -1px 0 rgb(0 0 0 / 0.35); }
```

Keep the existing rule that hides `kbd` below 1024px where pages hide it.

### D19 Chips

```css
.wchip, .fact { box-shadow: inset 0 0 0 var(--hair) var(--line-hair-strong); }
.wchip { background: var(--color-raised); }
.wchip.plate { background: var(--color-well); box-shadow: var(--mat-well); }   /* chips on M2/M3 faces: engraved, not raised */
/* D19c tinted change chip: the only tinted chip */
.chg-chip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border-radius: 6px; white-space: nowrap;
  font: 500 13px/1 var(--font-num); font-variant-numeric: tabular-nums lining-nums; }
.chg-chip .k { font: 400 13px/1 var(--font-mono); color: var(--color-ink-3); }
.chg-chip[data-tone="up"] { color: color-mix(in oklab, var(--color-up) 88%, white); background: color-mix(in oklab, var(--color-up) 14%, var(--color-raised)); }
.chg-chip[data-tone="down"] { color: color-mix(in oklab, var(--color-down) 88%, white); background: color-mix(in oklab, var(--color-down) 14%, var(--color-raised)); }
.chg-chip[data-tone="flat"] { color: var(--color-ink-2); background: var(--color-seat); }
```

- **Use (`.chg-chip`, exactly four places):**
  - the 7d change on #01 Gainer and #01 Loser, computed from `spark7d` first and last and shown only with 12 or more points *(from B)*;
  - the 24h change under the token market cap;
  - the 24h change under the wallet total.
- **Never:** other rows, tables.

### D20 Time rail and hour rules (News, wallet funnel)

```css
.time-rail { --rail-x: 52px; position: relative; }
.time-rail::before { content: ""; position: absolute; left: var(--rail-x); top: 10px; bottom: 10px; width: 1px; pointer-events: none;
  background: linear-gradient(var(--color-ink-4) 85%, rgb(93 89 83 / 0)); }
.time-rail > .tr-item { position: relative; }
.time-rail > .tr-item::before { content: ""; position: absolute; left: var(--rail-x); top: 19px; width: 7px; height: 1px; background: var(--color-ink-4); }
.time-rail > .tr-item:first-of-type::before { width: 11px; background: var(--color-ink-hi); }   /* newest */
/* Hour rule (from C): printed when the hour changes between consecutive items */
.hour-rule { display: flex; align-items: center; gap: 10px; height: 28px; font: 400 13px/18px var(--font-mono); color: var(--color-ink-3); }
.hour-rule::after { content: ""; flex: 1; height: var(--hair); background: var(--line-hair-strong); }
```

The rail uses horizontal ticks, never dots.

### D21 Segmented share bar

```css
.segbar { display: flex; gap: 1px; height: var(--seg-h, 8px); border-radius: 3px; overflow: hidden; }
.segbar > i { flex: var(--v) 1 0; min-width: 2px; background: var(--c, var(--color-ink-4)); }
```

Use at most 4 segments of different widths, so it never reads as dashed. Fills come from `COLORS.ramp`, brightest for the largest share.
- **Use:** BTC/SOL/Other dominance (deck), Launchpads volume share.
- **Never:** holders split (it keeps `SplitBar`), rows.

### 3.21 Deliberately not adopted (binding)

| Technique | Why not |
|---|---|
| Steel gradient text, any `background-clip: text` | A vibecoded tell even in grey. Flat two-tone ink does the same job |
| Tracked-caps eyebrows above headings, caps on feed or content heads | A landing-page cliché. Caps live only on instrument legends (D14) |
| Edge streaks above 0.3 alpha at rest, coloured blurred shadows | Past that point a hairline reads as glow |
| Radial gradients on any surface (keycaps included) | Gradient blobs. Washes are linear and vertical |
| Grain, dot grids, dashed or dotted lines, circle markers | They break the no-dots rule |
| Chamfered corners | They break the rounded-tile rule |
| 44px ghost band numerals, non-sticky band heads | Editorial landing page, and they lose orientation on a dense hub |
| Dimming rows below a hover | It lowers the contrast of loaded data |
| A bezel painted above content at z 3 | It covers sticky heads and edge cells |
| Marks in ink-5 or under 0.065 alpha | Invisible, so the page reads as plain (2.3) |

---

## 4. Typography and numerals

Fonts stay tokens. `--font-sans` and `--font-num` are the only switches. Weights and tracking are tokens, so any of the eight candidates drops in. `font-stretch` is dropped from the `num-*` utilities (none of the candidates has a `wdth` axis), so it is `100%` everywhere.

### 4.1 Weight polarity and tokens *(from B)*

Words are **400 or 600**. 500 survives only in figures under 28px, controls (buttons, segmented, txt-btn), chips and `.legend`.

```css
:root {
  --w-prose: 400;
  --w-label: 400;          /* labels, subs, table heads, status bar, verdicts (was 500) */
  --w-name: 600;
  --num-wght: 500;         /* figures under 28px */
  --num-hero-wght: 460;    /* figures 28px and up; tune per chosen --font-num (try 400 to 480) */
  --title-track: -0.022em; /* tune per chosen --font-sans (try -0.018 to -0.026em) */
  --fig-raise: -0.3em;     /* raised $ and cents; tune per chosen --font-num (try -0.25 to -0.35em) */
}
.pane-title .sub, .rail > section > header h3 span, .band-head h2 .sub, .band-head .aside,
.kstat dt, .pair dt, .dist-labels dt, .gtable .gt-head, .pane-head .verdict, .tcard .meta, .statusbar, .board-readout { font-weight: var(--w-label); }

@utility num-13 { font-size: 13px; line-height: 18px; letter-spacing: 0; font-stretch: 100%; }
@utility num-14 { font-size: 14px; line-height: 20px; letter-spacing: -0.004em; font-stretch: 100%; }
@utility num-15 { font-size: 15px; line-height: 20px; letter-spacing: -0.005em; font-stretch: 100%; }
@utility num-17 { font-size: 17px; line-height: 22px; letter-spacing: -0.01em; font-stretch: 100%; }
@utility num-22 { font-size: 22px; line-height: 26px; letter-spacing: -0.02em; font-stretch: 100%; }
@utility num-28 { font-size: 28px; line-height: 32px; letter-spacing: -0.028em; font-weight: var(--num-hero-wght); font-stretch: 100%; }
@utility num-32 { font-size: 32px; line-height: 36px; letter-spacing: -0.03em;  font-weight: var(--num-hero-wght); font-stretch: 100%; }
@utility num-40 { font-size: 40px; line-height: 44px; letter-spacing: -0.035em; font-weight: var(--num-hero-wght); font-stretch: 100%; }
@utility num-48 { font-size: 48px; line-height: 52px; letter-spacing: -0.038em; font-weight: var(--num-hero-wght); font-stretch: 100%; }
/* v3 compat, in @layer utilities */
.tnum.text-display, .tnum.text-hero, .tnum.text-heading { font-weight: var(--num-hero-wght); font-stretch: 100%; }
```

### 4.2 Word roles (replaces the v4 table)

| Role | Spec |
|---|---|
| Band title | 28/32, w600, `var(--title-track)`, ink-hi. Sub: same size, w400, ink-3, flat colour |
| Lead pane title (D4) | 17/24, w600, −0.012em, ink-hi |
| Pane title | 15/20, w600, ink. `.sub` w400 ink-3 |
| Featured name (`.name-2t`) | 22/26, w600, −0.02em, ink-hi. Ticker the same size in ink-quiet (large text) |
| Card name | 15/20, w600, ink |
| Row name | 14/20, w600, ink. Ticker 13/18, w400, ink-3 |
| Lede (`.lede`) | 17/24 (15/22 as `.lede.sm`), w400, ink-3; `b` turns ink-hi at the same weight |
| Body prose | 15/22, w400, ink-2 |
| Label | 13/18, w400, ink-3, sentence case |
| Legend (D14) | 13/18, w500, caps, 0.12em, ink-3 |
| Category tabs | 18/24, w600, ink-3, ink-hi when active |
| Detail tabs | 14/20, w600, ink-3, ink-hi when active |
| Mono | 13/18, w400. Index plates w600. Window labels ("5m") |

```css
.name-2t { font: 600 22px/26px var(--font-sans); letter-spacing: -0.02em; color: var(--color-ink-hi); }
.name-2t .tk { color: var(--color-ink-quiet); margin-left: 0.3em; }
@media (max-width: 639px) { .name-2t { font-size: 17px; line-height: 24px; } .name-2t .tk { color: var(--color-ink-3); } }
.lede { font: 400 17px/24px var(--font-sans); letter-spacing: -0.012em; color: var(--color-ink-3); text-wrap: pretty; }
.lede.sm { font-size: 15px; line-height: 22px; letter-spacing: -0.009em; }
.lede :is(b, strong) { font-weight: inherit; color: var(--color-ink-hi); }
.lede .num { font-family: var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink); }
.lede .up { color: var(--color-up); } .lede .down { color: var(--color-down); }
h1, h2, .pane-title { text-wrap: balance; }
```

Ledes are composed only from real fields, for example `<b>QRL is up 74.5% in 24 hours.</b>` followed by the existing reason. When a field is missing, the sentence gets shorter. It is never padded.

### 4.3 Figures, units, decimals, signs

```css
.fig-unit  { font-size: max(13px, 0.5em); margin-left: 0.06em; letter-spacing: 0; color: var(--color-ink-2); }      /* K M B T on 22px+; full size below */
.fig-cur   { font-size: max(13px, 0.56em); position: relative; top: var(--fig-raise); margin-right: 0.05em; letter-spacing: 0; color: var(--color-ink-2); }
.fig-cents { font-size: max(13px, 0.56em); position: relative; top: var(--fig-raise); margin-left: 0.02em; letter-spacing: 0; color: var(--color-ink-quiet); }
.fig-sep   { color: inherit; }
:is(.num-28, .num-32, .num-40, .num-48) .fig-sep { color: var(--color-ink-quiet); }   /* thousands commas dim only on 28px+ */
.fig-pct   { font-size: max(13px, 0.6em); margin-left: 0.04em; letter-spacing: 0; }  /* the % of a 32px+ change, same colour as the figure */
.fig-frac, .fig-lead { color: var(--color-ink-3); }
:is(.num-22, .num-28, .num-32, .num-40, .num-48) :is(.fig-frac, .fig-lead) { color: var(--color-ink-quiet); }
.zsub { font-size: max(13px, 0.72em); vertical-align: -0.28em; line-height: 0; color: var(--color-ink-3); letter-spacing: 0; margin: 0 0.04em; }
```

Rules:
1. The currency sign and cents are raised and smaller **only at 32px and up** (wallet total `$78,480.72`, SOL deck `$66.93`). From 22 to 31px, fractions dim by colour only. Below 22px nothing changes size; table cents stay full size.
2. At most 3 figures above 22px per viewport.
3. Signs are `+` and U+2212, never triangles. Zero after rounding is `0.0%` in ink-3, never green.
4. Figures are always `tabular-nums lining-nums`.
5. **Compact large changes** *(from B)*: `Signed` renders |change| ≥ 10,000% compact, for example `+24.2K%`. The `aria-label` keeps the full value. This is a format, not a data change.
6. `Figure` and `Money` wrap thousands commas in `<span class="fig-sep">`.
7. **Value over label** in stat stacks: identity-bar pairs, majors footers, wallet identity stats, podium cells. Done in CSS, so the `dt`/`dd` source order stays for screen readers:

```css
.pair, .spec { display: grid; gap: 2px; min-width: 0; align-content: center; }
.pair dd, .spec dd { order: 1; margin: 0; }
.pair .line2 { order: 2; }
.pair dt, .spec dt { order: 3; font: var(--w-label) 13px/18px var(--font-sans); color: var(--color-ink-3); white-space: nowrap; }
.pair .viz, .spec .viz { order: 4; margin-top: 6px; }
.spec dd { font: var(--num-wght) 17px/22px var(--font-num); letter-spacing: -0.01em; font-variant-numeric: tabular-nums; color: var(--color-ink); }
```

### 4.4 Label noise

`Term` keeps its tooltip, focus behaviour and `cursor: help`, but drops the permanent underline:

```css
.term > .term-label { text-decoration: underline solid 1px transparent; text-underline-offset: 4px; transition: text-decoration-color var(--dur-hover) linear; }
.term:is(:hover, :focus-visible) > .term-label { text-decoration-color: rgb(255 255 255 / 0.35); }
```

---

## 5. Accent and contrast

### 5.1 Gold, as a metal

| Element | Rule |
|---|---|
| Wordmark slash | Always (sticky, so in every viewport) |
| The page's one keyline (`.edge-gold`) | Hub deck, token identity bar, wallet identity bar |
| Share button (`btn-gold`) | Token page only. Machined finish: `box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.3), inset 0 -1px 0 rgb(0 0 0 / 0.18), 0 0 0 1px rgb(0 0 0 / 0.5), 0 1px 2px rgb(0 0 0 / 0.4)` |
| "Trending #1" chip (`.wchip.gold`) | Only the #1 chip in the Attention band. #2 and lower are neutral. On the token page the Trending chip is neutral (gold budget) |
| Selected row inset 2px, focus ring | Only while active |
| Bonding chip | Gold only at 90% and above (spec 0.1) |

At most 3 gold elements per viewport. These are **not** gold: Top 10 (ink, or warn when the existing risk rule fires), the Top-10 ruler, Safety keylines (only flagged checks get warn or down), the Levels chip, preset rings, tab indicators, thumbs and band marks.

### 5.2 Up and down in three strengths

| Strength | Token | Where |
|---|---|---|
| Full | `--color-up` / `--color-down` | One figure per item group: the #01 %, every table Change cell, the token 24h, the wallet 24h, Flow window values, the SOL deck change, deck breadth counts, Board figures, lane start-marks, split bars |
| Muted | `--color-up-mute` / `--color-down-mute` (`Signed muted`) | Movers #02 and below, Narratives %, Launchpad medians, majors footer facts, wallet Today rows below the top mover, lane-scale marks |
| Tint | `color-mix(in oklab, tone N%, surface)` | `.chg-chip` 14%; dial wash 11% → 4% → 0; area fills 20% → 4%; Board and bag-board heat 6 to 28% |
| None | ink | Counts beside split bars (ink-2), USD amounts in Large trades and Today (only the Buy/Sell word is coloured), zero values |

Warn (`#f2873b`) appears only on items that are actually flagged: Safety caution rows, Top 10 at caution or worse, the post-mortem evidence figure. It never fills a box and is never body text.

### 5.3 Heat (`src/lib/theme.ts`): continuous, fixed scale per window *(from B and C)*

```ts
export const HEAT_CAP = { "1h": 12, "24h": 30 } as const;   // |% change| at which the mix reaches its maximum
export function heatFill(change: number | null, w: "1h" | "24h"): string {
  if (change == null || !Number.isFinite(change)) return "var(--color-pane)";
  const a = Math.abs(change);
  if (a < HEAT_STEPS[w][0] / 2) return "color-mix(in oklab, white 3%, var(--color-pane))";   // flat, as before
  const mix = Math.round(6 + 22 * Math.sqrt(Math.min(1, a / HEAT_CAP[w])));                  // 6..28, same ceiling as v4
  const tone = change > 0 ? "var(--color-up)" : "var(--color-down)";
  return `color-mix(in oklab, ${tone} ${mix}%, var(--color-pane))`;
}
```

`HEAT_STEPS` and `HEAT_MIX` stay exported for compatibility. The Board readout's tooltip states the scale in one sentence: "Colour strength grows with the size of the move and is full at ±30% (24h) or ±12% (1h)."

Heat tiles also get an edge ring painted above the content and a top sheen (6.7), so they read as lit material rather than flat slabs.

### 5.4 Contrast budget per viewport

- At most about 10 ink-hi elements.
- ink-quiet only on figure parts of 22px-and-up figures and tickers after 22px-and-up names.
- At most 5 legends, 2 lead heads, 3 gold elements, 3 figures over 22px and 6 counted devices.

---

## 6. Component changes

Each entry gives the material, the exact change, the hierarchy rule (featured versus ordinary), and the audit item it fixes.

### 6.1 Top bar (`site/topbar.tsx`, `.topbar`, foundation)

- Give it a permanent bottom edge:

  ```css
  .topbar::before { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; pointer-events: none; opacity: 0.8;
    background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.16) 32%, rgb(255 255 255 / 0.06) 64%, rgb(255 255 255 / 0.1) 88%, rgb(255 255 255 / 0.03)); }
  ```

  The stuck state keeps glass (`.glass` background and blur, with `--mat-glass` minus the drop shadows).
- Wordmark "Tell" in ink-hi; the slash stays gold. Nav links follow D6.
- `.search-trigger`: `background: var(--color-well); box-shadow: inset 0 1px 0 rgb(0 0 0 / 0.5);` plus `.edge-lit`. Height 36, radius 10 (not a pill). Placeholder 14/400 ink-3. The ⌘K keycap uses D18.
- Hub right slot: nothing new (SOL lives in the deck; each figure has one home).
- **Fixes:** the stock SaaS header, no material on the only control, no bottom edge.

### 6.2 Status bar (`site/statusbar.tsx`, `.statusbar`, `.sb-*`)

```css
.statusbar { box-shadow: none; }
.statusbar::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 1px; opacity: 0.8; pointer-events: none;
  background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.16) 32%, rgb(255 255 255 / 0.06) 64%, rgb(255 255 255 / 0.1) 88%, rgb(255 255 255 / 0.03)); }
.sb-sep { width: 1px; height: 18px; flex: none; background: linear-gradient(rgb(255 255 255 / 0), rgb(255 255 255 / 0.13) 50%, rgb(255 255 255 / 0)); }
```

- Labels 13/400 ink-3; values `num` ink-2. The mono UTC clock and "Updated Ns ago" stay.
- On the hub, stamps with the same source and the same minute merge ("Trending, Searches 08:16 UTC GeckoTerminal") through a helper `groupStamps(items)`. Otherwise they stay separate. There is **no** caps legend here; a plain 13/400 "Sources" label leads the group.
- Keycaps use D18.
- **Fixes:** three identical stamps, flat uniform grey.

### 6.3 Palette, tooltips and controls (foundation)

- **Command palette** (`site/command.tsx`, `.palette`):
  - `.glass` with `box-shadow: var(--mat-glass), var(--shadow-modal)`;
  - `.palette::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; box-shadow: inset 0 0.5px 0 rgb(255 255 255 / 0.1), inset 0 0 0 1px rgb(255 255 255 / 0.08); }`;
  - rows: hover `var(--ov-2)`; selected `background: var(--ov-3); box-shadow: inset 2px 0 0 var(--color-accent)`;
  - scope tabs use D6.
- **Tooltips** (`.term-tip`): `.glass` with `box-shadow: var(--mat-glass), 0 0 0 1px rgb(0 0 0 / 0.8), var(--shadow-float)`. Underline per 4.4.
- **Segmented:**

  ```css
  .seg { background: var(--color-well); box-shadow: var(--mat-well); }
  .seg button { font-weight: 500; color: var(--color-ink-3); }
  .seg button[aria-pressed="true"] { color: var(--color-ink-hi); }
  .seg .thumb { background: linear-gradient(180deg, #26262b, var(--color-lift));
    box-shadow: inset 1px 1px 0.5px -0.5px rgb(255 255 255 / 0.22), inset -1px -1px 0.5px -0.5px rgb(255 255 255 / 0.06), 0 0 0 0.5px rgb(0 0 0 / 0.6), 0 1px 2px rgb(0 0 0 / 0.4);
    transition: transform 300ms var(--ease-instrument); }
  .seg.primary .thumb { background: var(--color-ink-hi); box-shadow: inset 0 -1px 0 rgb(0 0 0 / 0.12); }
  .seg.quiet { background: transparent; box-shadow: none; padding: 0; gap: 14px; }
  .seg.quiet .thumb { top: auto; bottom: 0; height: 2px; border-radius: 1px; background: var(--color-ink-hi); box-shadow: none; }
  ```

  `Segmented` gains `variant?: "track" | "quiet"`. Rule: one `primary` per screen, one standard track per toolbar, everything else `quiet` or `.preset`.
- **Window cells** (`.win`):
  - selected cell: `background: var(--color-lift); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08), 0 0 0 var(--hair) var(--line-hair-strong), 0 1px 2px rgb(0 0 0 / 0.5)`;
  - unselected cells are separated by D2 (the cells are plain wrappers);
  - `.k` stays mono ink-3 and `.v` is `num-15`.
- **Buttons:**
  - `.btn-quiet { background: linear-gradient(180deg, #1c1c20, #161619); box-shadow: 0 0 0 1px rgb(0 0 0 / 0.5), 0 1px 1px rgb(0 0 0 / 0.35); }` plus `.edge-lit`;
  - `:active` uses `background: var(--color-press)`;
  - `.btn-gold` per 5.1.
- **Chips:** D19. `.preset[aria-pressed="true"] { background: var(--color-raised); box-shadow: inset 0 0 0 var(--hair) rgb(255 255 255 / 0.2), inset 0 1px 0 rgb(255 255 255 / 0.05); }`
- **Avatar** (`.avatar::after`): the ring is painted above the image so dark and blank logos keep an edge: `box-shadow: inset 0 0 0 var(--hair) rgb(255 255 255 / 0.14), inset 0 1px 0 rgb(255 255 255 / 0.06)`. No outer ring (spec 0.1).
- **Meters:** `Meter` track `rgb(255 255 255 / 0.07)`, default height 4px, fill ink-2. `tone` only when colour means something.

### 6.4 Band heads and pane heads (`ui/primitives.tsx` `BandHead`, `PaneHead`, `.band-head`)

```css
.band-head { position: sticky; top: 52px; z-index: 20; display: flex; align-items: center; gap: 14px; min-height: 56px; background: var(--color-bg); }
.band-head::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; pointer-events: none;
  background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.16) 32%, rgb(255 255 255 / 0.06) 64%, rgb(255 255 255 / 0.1) 88%, rgb(255 255 255 / 0.03)); }
.band-head h2 { font: 600 28px/32px var(--font-sans); letter-spacing: var(--title-track); color: var(--color-ink-hi); }
.band-head h2 .sub { font-weight: 400; margin-left: 10px; color: var(--color-ink-3); }   /* flat ink, no gradient */
.band-head .aside { margin-left: auto; font: 400 13px/18px var(--font-sans); color: var(--color-ink-3); }
.band-head .aside b { font: 500 13px/18px var(--font-num); color: var(--color-ink-2); }
@media (max-width: 639px) { .band-head h2 { font-size: 22px; line-height: 28px; } .band-head h2 .sub { display: none; } }
```

- The index renders as `.idx` with its dial tick (D15).
- Subs get shorter so they stop competing with the title: "all crypto, 24h"; "podium, pools, launchpads"; "searches against price".
- Each hub band `<section>` gets `band-ground` (M0).
- `PaneHead` gains `lead?: boolean` and `tone?: "up" | "down"` (D4); `Section` passes them through. A "Method" link renders as `lnk` plus `↗`, with no underline at rest.
- **Fixes:** one header formula everywhere, long grey subs competing with titles, nothing separating bands.

### 6.5 Market deck (`home/deck.tsx`)

- `section.deck`: `tile-hero edge-gold` (the hub's keyline). Wrap cells 2 to 5 in a `vsep` container with `--vsep-gap: 24px`. Remove the old per-cell 1px dividers.
- **SOL cell** (the deck's lead):
  - `well-bezel` with radius 10 (concentric: 14 − 4);
  - label in sentence case: logo, "SOL" 15/600 ink-hi, "24h" mono ink-3;
  - price `Money size={32} hero` (`fig-cur`, `fig-cents`), change `num-15` at full tone;
  - sparkline: `fade`, tone area (7.1), height unchanged.
- **Fear and greed:**
  - label `.legend`;
  - value `num-28 text-ink` plus the word at 15/400 ink-2;
  - `Ruler` 181px, zones on, `cut="raised"`, labels "ends" (0, 100), replacing `ZoneMeter` here only;
  - at heights of 859px and below, the zones strip hides.
- **Crypto market:**
  - `.legend` "Crypto market" + `.win` "24h";
  - `$1.97T` `num-22` with `.fig-unit`; change `num-15` full tone;
  - dominance as `.segbar` (8px; BTC `ramp[1]`, SOL `ramp[0]`, Other `ramp[3]`), with value-over-label shares under it ("57%" over "BTC").
- **Trending up:** `.legend`. `8 / 11` as up count `num-22 text-up`, slash in ink-quiet, down count `num-22 text-down`. The StrokeField gets a 1px ink-4 centre baseline.
- **New pools:**
  - `.legend` "New pools" + `.win` "48h";
  - `3` `num-22` plus "of 20 scanned" 13/400 ink-3;
  - launchpad split as `.scale` (`--scale-w: 121px`), with "All from Pump.fun" in 13 ink-2.
- **Hierarchy:**
  - SOL (32px, ink-hi, bezel) leads, then Fear and greed (28px, ink, ruler), then three 22px cells;
  - 4 legends; 3 counted devices (ruler, segbar, scale).
- **Fixes:** equal headline weights, cells without material, same-grey thin bars, identical labels.

### 6.6 Markets table (`home/markets-pane.tsx`, `markets.tsx`)

- **Frame:** `tile-frame` (recessed, M1F). Tabs are the title, with D6. The hub lens is the single `Segmented primary` (1h/24h). Filter is a `.preset` with `.edge-lit`.
- **Table:** `gtable ticked`. Set `--rule-x` on the table to the left edge of the name text: 16 + index column + 12 + 40 + 12px.
  - Rows keep `--p` = row volume ÷ the largest volume in the list, so it renders as the **row-rule gauge** (D3b).
  - Add the header tooltip on Volume (via `Term`): "The bar under each row is its volume against the largest in this list."
  - The old `::before` slab and the `.cell-bar` idea are both gone.
- **Hierarchy runs across columns, not rows** *(from B)*:
  - rows are uniform, because this is a scanning instrument;
  - name in ink, primary values in ink, supporting values in ink-2;
  - the Change column is the only coloured text (full tone);
  - in the Trades cell the total is ink, the split counts "30.2K / 22.0K" are ink-2, and only the 3px SplitBar carries green and red.
- **Sparklines:** `Sparkline fade area={false} stroke={1.25}` with `minPoints={12}`. Below 12 points the cell stays empty, which is honest and avoids crude 3-segment lines.
- **Headers:** one line where they fit ("Cap", "Volume", "Trades", "Liq"). The second line moves to the cell's own 13px sub-line, so headers stop stacking.
- Sorted column `var(--ov-1)`; hover `var(--ov-2)`.
- **Fixes:** glitch slabs (STONK's full-width slab), crude sparklines, stacked headers, the unstyled frame, a cell that was all red and green.

### 6.7 Board (`home/board.tsx`, `board-readout.tsx`; foundation owns `.btile`)

- Pane M1 (`tile-flush`), quiet head "Board" with sub "by 24h volume".
- Foundation `.btile`:

  ```css
  .btile { position: relative; isolation: isolate; background-color: var(--f-24h, var(--color-pane)); background-image: none;
    transition: background-color var(--dur-state) var(--ease-highlight); transition-delay: calc(min(var(--i, 0), 20) * 12ms); }
  :root[data-w="1h"] .btile { background-color: var(--f-1h, var(--color-pane)); }
  .btile.l, .btile.m { background-image: linear-gradient(180deg, rgb(255 255 255 / 0.05), rgb(255 255 255 / 0) 52px); }
  .btile::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 2;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.1), inset 0 0 0 var(--hair) rgb(255 255 255 / 0.08), inset 0 -1px 0 rgb(0 0 0 / 0.22);
    transition: box-shadow var(--dur-hover) linear; }
  .btile:hover::after { box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.14), inset 0 0 0 1px rgb(255 255 255 / 0.22), inset 0 -1px 0 rgb(0 0 0 / 0.22); }
  .btile .rank { position: absolute; top: 10px; right: 12px; font: 400 13px/18px var(--font-mono); color: rgb(239 235 228 / 0.6); }
  .btile .sub { font: 400 13px/18px var(--font-num); font-variant-numeric: tabular-nums; color: rgb(239 235 228 / 0.66); }
  ```

  Transitions switch from `background` to `background-color`, so the lens fade still works with the sheen layer.
- **L tiles:**
  - rank `01` (the 24h-volume rank, `aria-hidden` because it repeats the order);
  - change `num-28`;
  - a 24h line across the bottom third: `Sparkline fluid height={28} tone="neutral" color="rgb(239 235 228 / 0.55)" area={false} minPoints={12}`. It uses the series already loaded for the same coin (the Markets row's path). With no loaded series, nothing is drawn and no new fetch is added;
  - "Vol 24h $9.7M" as value over label.
- **M tiles:** rank and change `num-22`. **S and XS tiles:** unchanged.
- Heat is continuous (5.3).
- **Readout:** items in `vsep` (`--vsep-gap: 16px`). Up and down counts in full tone on the figure only; other values ink-2, labels 13/400 ink-3. The tooltip states the colour scale (5.3).
- **Hierarchy:** L tiles carry rank, figure, line and fact; M tiles rank and figure; S and XS tiles symbol and change.
- **Fixes:** shared fills, flat slabs, 70% empty colour, the same layout at every size, decorative rather than informative.

### 6.8 Movers: BTC/ETH/SOL instrument tiles (`home/movers.tsx` `MajorTile`)

The user likes these, so the structure is unchanged and only the finish moves.

- Material `tile-hero` (machined; no gold, no arcs). Name 15/600 ink-hi.
- **Insight chip** becomes `.wchip.plate`. The reason block fixes the wrapped timestamp: `grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5`. The chip sits in column 1; the UTC stamp and the headline flow together in column 2, so wrapped lines align under the headline.
- **7d row:**
  - a plain mono "7d" label, 13 ink-3 (not a legend);
  - a neutral line with `fade` and an ink area (10% → 2%);
  - `.days` graduations (150 points or more).
- **Footer:** `vsep` spec pairs, for example `−8.7%` (`num-15`, muted tone) over "Crypto market, same 24h", and `−10.1%` over "7 days". Values come from sentences already rendered; there is no new data.
- **Fixes:** material shared with 9 tiles, the wrapped timestamp, an all-grey footer.

### 6.9 Movers: Gainers and Losers (`home/movers.tsx` `Lane`, `Featured`, `MediumTile`, `CompactRow`)

This answers the user's direct complaint: "too basic … not everything's equally treated".

- **Lane:** `tile-flush` (M1). Head `PaneHead lead tone="up"` or `"down"`: title "Gainers", `.sub` "24h, top 250".
  - The theme chip becomes a `.fact` ("Quantum 4 of 6"); on Losers the `.fact` reads "BTC −8.7%".
  - Remove the 2px tone keyline on the pane top (the start-mark replaces it).
  - Body: `flex flex-col p-1.5`, with 12px under #01, 6px between seats and 8px before the rows.
- **Lane scale** (new), directly under the head:
  - container `padding: 8px 16px 6px; box-shadow: inset 0 calc(var(--hair) * -1) 0 var(--line-hair)`;
  - content: `Ruler fluid`, needle at #01, `marks` at #02 to #06 (`--mark: var(--color-up-mute)` or down-mute), labels "0%" and the max at the ends;
  - max is the lane's largest |change|, rounded up to the next 10 below 100%, the next 50 below 500%, otherwise the next 100;
  - **outlier rule:** when |#01| > 3 × |#02|, use `scale="log"` and show the "log scale" caption, so #02 to #06 never collapse at 0;
  - the `aria-label` states the scale, for example "Top gainer +1,318%; others +14.8% to +42.1%; log scale". It uses only data the lane already has.
- **#01 dial:** `<article class="tile-dial [--tile-r:8px] [--arc:24px] p-5 max-sm:p-4" style="--tone: var(--color-up|down)" data-interactive>`, with `--tone` from `change24h`.
  - **Header grid** `auto auto minmax(0,1fr) auto`:
    - `.idx-plate[data-on]` "01";
    - `TokenAvatar size={48}`;
    - `.name-2t` with name and `.tk` ticker (line-clamp 2), then the "#190 ↗" line in 13 ink-3;
    - on the right: `.fig-frame` wrapping `Signed pctSmall className="num-40 max-sm:num-32"` at full tone, and under it the `.chg-chip` (`<span class="k">7d</span> +112.3%`, from `spark7d`, 12 points or more; omitted otherwise).
  - **Chart:** a `well` with radius 6 and padding `10px 12px 8px`, holding `Sparkline fluid height={64} area="tone" fade days endFlag={<Price v={c.price} size={13} />}`.
    - The tone follows the **7-day** sign (honest, not the lane's direction).
    - The end flag sits in a reserved gutter (7.3) and carries the last price. The price is not repeated under the figure, so it has one home.
  - **Reason:** `.lede.sm` with `<b>` built from data ("QRL is up 74.5% in 24 hours."), then the existing reason words, then the stamp on its own 13px line (mono time). "Also in the news" is one 13px ink-3 line, clamped to 1.
- **#02 and #03 seats:** `seat p-3.5`.
  - Header: `.idx-plate` "02", `TokenAvatar 32`, name 15/600 ink, ticker 13 ink-3, figure `Signed muted className="num-22"`.
  - 7d line 32px, neutral, `fade`, no area, no days.
  - Reason 13/18 ink-2, clamped to 2. The chip becomes a plain 13px ink-3 word ("Insight").
- **#04 to #06 ledger rows:** `ol.ledger` with `--rule-x: 64px`. Remove the `ol.well` wrapper.
  - Row 52px: `.idx`, avatar 24, name 14/600 ink plus ticker ink-3.
  - `.scale --scale-w: 97px` against the lane max, using the same linear or log transform as the lane scale, `--fill` muted tone. Its `aria-label` reads "+14.8%, 20% of the top gainer's move".
  - Figure `Signed muted className="num-15"`; reason 13 ink-3, clamped to 1.
- **De-duplication** *(from B)*: a lane never prints the same reason twice.
  - "Market" reasons for #02 to #06 read "Rose with the market" or "Fell with the market", with no BTC figure; BTC's move lives once, in the lane head.
  - If text would still repeat, show that card's own facts instead ("Traded 22% of its market cap in 24h", "Down 16.4% over 7d"), which already exist on the row.
- **Hierarchy:**

  | Rank | Material | Figure | Colour | Name | Chart | Extras |
  |---|---|---|---|---|---|---|
  | #01 | dial: wash, arcs, machined edge | 40px framed | full | 22px ink-hi | 64px, area, days, end flag | chip, lede, plate on |
  | #02 to #03 | seat | 22px | muted | 15px ink | 32px plain | plate |
  | #04+ | flat ledger row | 15px | muted | 14px ink | none | scale bar |

- **Fixes:** "too basic, too simple, everything treated equally", the flat heat slab, the grey sparkline, mid cards as plain boxes, the unreadable 96px meter, repeated filler, the odd timestamp indent.

### 6.10 Podium (`home/podium.tsx`): a ledger strip, so it stops repeating the majors

- One `tile` (M1) spanning the band grid: `grid lg:grid-cols-[2fr_1fr_1fr] vsep` with `--vsep-gap: 32px` and `p-4` cells, so Top gainer leads *(from C)*. Phones keep the snap row, each cell 280px wide inside one pane, with `vsep stack-sm`.
- Cell titles are `.pane-title` with a window sub, not legends (M1 has no caps).
- Each cell has a different form:
  - **Top gainer (2fr):** title "Top gainer" + sub "24h"; avatar 40; name 17/600 ink; `Signed className="num-32"` full tone; the 24h line `Sparkline area="tone" fade height={44} minPoints={12}`; fact "$29.6K to $419K MC in 24h" 13 ink-2.
  - **Most bought (1fr):** title; name 15/600; net buyers `num-22` ink; `SplitBar height={6}`; "2,104 buyers  1,380 sellers" with counts ink-2 and the words in tone; caption "Net buyers, unique wallets" 13 ink-3. No sparkline (a 3-point line drew a triangle).
  - **Newest pool (1fr):** title; name 15/600; age `num-22` ink plus "old"; a `.scale-row` "0h [scale 121px] 48h" with the fill at the age; caption "Pool age, price since it opened".
- Remove `tile-hero` from the podium.
- **Fixes:** three identical tile-hero tiles, a 1h age weighted like +1,318%, the triangle sparkline.

### 6.11 New pools (`home/new-launches.tsx`, New pools pane)

- Pane M1, quiet head plus verdict.
- The list wrapper gets `container-type: inline-size`; the grid is `grid-template-columns: 1fr`, with `@container (width >= 820px) { grid-template-columns: 1fr 1fr; }`. Each column then gets at least 400px. Wrap it in `ledger --rule-x: 56px`.
- **Card** (spec 0.1 recipe kept: 40px avatar, at most two text rows, no stat-chip row):
  - line 1: name 15/600 at full width (no truncation at 400px of card; a `title` attribute for longer names); top right, age `num-17` ink-hi plus "old" 13 ink-3;
  - line 2: DEX as the full word, then `Holders 412  Liq $41K` as `num-13`;
  - right column: FDV and volume, plus a 2px traders SplitBar;
  - under the age: `.scale --scale-w: 65px` of age against the 48h window (the existing footnote names the window).
- Pane height: `height: auto; align-self: start`. Remove `h-full` from `NewPools`, so the "The bar: …" footnote sits directly under the list. In `bands.tsx` the row uses `items-start`.
- **Fixes:** truncation ("Post-Quantu…", "pum…"), 180px of empty pane, weak age.

### 6.12 Launchpads

- Top: a `.segbar` with `--seg-h: 12px` of volume share across launchpads (dominant `ramp[0]`, others `ramp[1]` and `ramp[2]`), with value-over-label shares under it.
- Rows (`ledger`): the dominant launchpad's name in ink-hi with its share `num-22`; others name ink and share `num-15`. Each row keeps "N of the top 12 trending" (13 ink-3), the median 24h (`Signed muted num-15`), the best-token `wchip`, and the up/down split (2px).
- Verdict as `.lede.sm`: "<b>Pump.fun −15% median,</b> other mints +33%."
- **Fixes:** equal blocks for 8.9% and 84%, identical 3px bars.

### 6.13 Attention vs price (`home/attention.tsx`)

- When one side has no items, that side collapses into a single `RegNote` row across the top ("Nothing was searched more than it moved today.", using the existing honest sentence), and the other side takes the full width. With both sides populated, two columns stay.
- Rows: `ledger`. Only the "Trending #1" chip is `.wchip.gold`; the rest are neutral `wchip`. The 40px bar becomes `.scale --scale-w: 81px`. The "Pool" label is 13 ink-3 after the value. The percent is `Signed muted num-15`.
- **Fixes:** the 350×300 empty column, the gold chip rendering grey, a tall pane for 3 rows.

### 6.14 Narratives (`home/narratives.tsx`)

- Row grid `grid-template-columns: minmax(0,1fr) 81px max-content max-content` with figures `white-space: nowrap`. Changes of 10,000% and above render compact through `Signed` ("+24.2K%"). This fixes the "+24,160%" overflow at the source.
- Names wrap to 2 lines (`line-clamp-2`, `title` attribute); never an ellipsis on one line.
- Bars: `.scale` (81px) on a log scale, `p = log10(max(v, 1e5) / 1e5) / log10(max / 1e5)`. The pane foot gains "Bars use a log scale." (honest). This replaces the 2px nubs.
- Verdict as `.lede.sm` with the rotation clause in `<b>`. Rows the verdict names get the name in ink-hi and `box-shadow: inset 2px 0 0 var(--color-ink-hi)`. % in muted tone.
- **Fixes:** the overflow bug, nubs, verdict rows with no emphasis, truncation.

### 6.15 News (`home/news.tsx`)

- `ol.ledger.time-rail` with `--rail-x: 52px` and `--rule-x: 52px`. Items are `.tr-item`. A `.hour-rule` ("16:00 UTC") is inserted whenever the UTC hour changes between consecutive items, including before the first *(from C)*.
- The newest story leads: headline 17/24 w600 ink-hi, clamped to 2. The others: 14/20 w400 ink-2.
- The mono time stays ink-3. The source becomes a `lnk` with ↗.
- A coin chip appears only when the item already carries a coin id; there is no text matching.
- **Fixes:** reads like an RSS widget, no emphasis on the newest story.

### 6.16 Hub bands (`src/app/page.tsx`, `home/bands.tsx`)

- Each band `<section>` adds `band-ground`. The band gap stays as it is.
- `content-visibility: auto` stays on below-fold bands (the ground sits inside the band box, so containment does not clip it).

### 6.17 Token identity bar (`token/token-header.tsx`, `identity-hero.tsx`, `identity-chips.tsx`, `workspace.tsx`)

- `tile-hero edge-gold` (the page's keyline). The pairs container gets `vsep` with `--vsep-gap: 24px` (each pair is a plain `dl` wrapper).
- **Name:** `.name-2t` "Bonk" + `.tk` "BONK". "/USDC" moves into line 2 as `BONK/USDC` in mono ink-3, next to the short address and Copy. Age stays `num-13` with no underline. Chips use D19 at 20px; the Trending chip is neutral (gold budget).
- **Hero:**
  - `.legend` "Market cap" (or "FDV") above;
  - `.fig-bracket` around `Figure size={40} hero` (`.fig-unit` at 0.5em);
  - under it, `.chg-chip[data-tone]` with the 24h change plus "24h" in 13 ink-3.
- **Pairs:** value over label (4.3, foundation CSS). Values `num-17` ink, labels 13/400 ink-3, no underline.
  - **Price:** keeps the subscript zero and the SOL line. Add a 24h `RangeBar` only if the snapshot already carries a 24h high and low; otherwise nothing.
  - **Liquidity:** `.scale --scale-w: 97px`.
  - **Volume:** tick histogram with 1px ticks in ink-3 on a 1px ink-4 baseline.
  - **Holders:** keeps its `SplitBar` (3px).
  - **Top 10:** value in ink, or warn when the existing risk rule fires. `Ruler` 121px, 0 to 100, no zones, no labels, needle cut `raised`. No gold.
- **Actions:** Watch `.btn-quiet .edge-lit`. Share stays `btn-gold`.
- **Gold:** slash, keyline and Share make 3.
- **Fixes:** five identical underlined pairs that read as links, gold spent everywhere.

### 6.18 Why it moved (`token/catalyst-feed.tsx`, `the-read.tsx`)

- Pane M1 (`tile-flush`). Head `PaneHead lead` (no tone): "Why it moved"; "13 events" in `.tools` as 13 ink-3.
- **Summary:**
  - subhead "Summary" 15/600 ink (not a legend);
  - sentence 1 as `.lede` ("<b>Bonk is down 5.4% in 24 hours</b>, to $181M market cap.");
  - the remaining readings 15/22 ink-2, with figures and bold spans in ink, as a `ledger` with `--rule-x: 0`;
  - **no keylines**, except the risk sentence, which keeps `box-shadow: inset 2px 0 0 var(--color-warn)`. The four unrelated tones are removed.
- **Catalysts:**
  - subhead "Catalysts" 15/600 ink + count ink-3, as a `ledger` with `--rule-x: 38px`;
  - each item: `.idx-plate[data-cat]` "01" (same index as the chart lane, `--cat` = family colour), title 15/600 ink, meta 13 ink-3 with figures ink-2;
  - the volume strip becomes `TickRuler` with ink-3 ticks 12px tall on a 1px ink-4 baseline, and the latest bar in ink;
  - "Show 12" is a `txt-btn`.
- **Bottom:** the honest failure moves into a `RegNote` with `margin-top: auto` (the pane body becomes `flex flex-col`), so the empty 80px becomes a deliberate footer.
- **Fixes:** a wall of same-size prose, unrelated tones, a barely visible tick strip, the empty bottom.

### 6.19 Chart pane (`token/chart-panel.tsx`, `chart/price-chart.tsx`, `token/lane-catalysts.tsx`)

- The frame becomes `tile-dial` with `--tone: transparent` (the page's dial; radius 14). The plot sits in `well reg-plus` with a 6px inset, radius 8 and `--reg-inset: 12px`; the marks sit behind the series, because the LWC background is transparent.
- **Toolbar** (one primary):
  - Range (1D/7D/30D/90D) is the one standard `Segmented` track;
  - MC/Price and Line/Candles are `Segmented variant="quiet"`;
  - Catalysts and Levels are `.preset` (neutral, never gold);
  - Expand is `btn-quiet sm .edge-lit`.
- **Takeaway:** `.lede.sm` ("<b>Up 1.2%</b> over 7 days"). High and Low move onto the plot (7.4), with an `sr-only` copy kept in the header.
- **Series:** Line mode is a `BaselineSeries` against the range's first open (7.6), the default. Candles unchanged.
- **Lane:**
  - a `.reg-l` frame around the 44px lane;
  - chips are `.idx-plate[data-cat]` plus a label (26px, radius 6, `wchip.plate`);
  - a label truncates at `max-width: 160px` but **never its index** ("02 SOL −7.4%" keeps "02");
  - when chips collide, `chip-layout.ts` stacks them to a second row; when even that collides, the plate renders alone with the full title in `aria-label` and the tooltip.
- **Guides:** catalyst guides (hover or pin only) are `.vguide`. The last-24h band becomes `.band-24h` (7.5).
- The TradingView attribution logo stays (licence).
- **Fixes:** the transparent unstyled frame, four equal control groups, a stock plot, cramped lane chips.

### 6.20 Bottom tabs and tables (`token/tabs-bottom.tsx`, `tables.tsx`, `holders-panel.tsx`, `trading-zones.tsx`, `tabs-trades.tsx`)

- `tile-frame` (recessed). `tabs-detail` with D6. "Expand" uses `.edge-lit` plus a D18 keycap.
- **Top holders:**
  - `gtable ticked cumulative` with the gauge: `--p` = share ÷ the top holder's share; the header tooltip says so;
  - the Share cell is `<span class="cum-off">4.2%</span><span class="cum">Top 7: 38.1%</span>`, computed on the server from loaded shares;
  - hovering or focusing row N lights rows 1 to N; nothing dims;
  - address labels come from data only: an address equal to a pool address in the loaded pools reads "Pool, Meteora", the incinerator address reads "Burn", and anything else stays the mono address.
- **Trading zones:**
  - bars in a `well` (radius 8, padding 12) with a 2px gap, 6px tall, radius 1, ink-3 fill; the zone containing today's price is ink-hi;
  - a 1px ink-hi horizontal guide at today's price spans the bars, labelled with an `.end-flag` reading "Now $181M" *(from C)*;
  - hovering a level lights every level above it, and a `.cum` span shows "X% of 30-day volume traded above this price", precomputed from the loaded profile;
  - price-axis labels `num-13` ink-3 with D5-style 1×6 ticks.
- **Pools, Large trades, Attention tab:** row rules, gauges where a share exists, failures in `RegNote` ("Large trades didn't load.").
- **Fixes:** slabs that read as selection, bare addresses, flat zones.

### 6.21 Token rail (`token/rail-parts.tsx`, `pulse.tsx`, `risk-sheet.tsx`, `.rail`)

- **Flow** (featured): head `.lead` (start-mark), title 17/24 ink-hi, sub "main pool, Meteora".
  - The window strip becomes `well-bezel` (the page's bezel), with D2 separators between unselected cells and the selected cell per 6.3.
  - Trades and Traders rows: counts ink-2, the words "buys", "sells", "buyers", "sellers" in 13 ink-3, `SplitBar height={3}` with a 2px gap carrying the colour, the percentage at each end in 13 ink-3.
- **Other sections** keep the quiet 15/20 head.
- **Safety:**
  - lead line `.lede.sm` ("<b>No red flags,</b> 2 things to watch.");
  - checks are neutral; only `danger` or `caution` keep their keyline;
  - the GeckoTerminal score shows `62` `num-17` with "/100" in ink-3, over a `.scale-row` "0 [scale 121px] 100";
  - "Issues only" becomes a `.preset`.
- **Tokenomics:** a **2×2 grid of `seat` cells**: circulating with its `.scale --scale-w: 100%`, total supply, pools, main DEX. No orphan cells, no underlines, values `num-17` ink, labels 13/400 ink-3. All content stays.
- **Holders (rail):** the summary verdict plus the existing rows in a `ledger`.
- **Sell size:** `.scale` bars (`--scale-w: 121px`). Fill ink-3; warn at 5% impact and above; down at 15% and above (only when the data says so). The impact figure carries the tone.
- **Links footer:** 14px `lnk` with ↗ in a `vsep` row.
- **Fixes:** five equal sections, the orphan Tokenomics row, generic bars, gold on Safety.

### 6.22 Token phone tabs and states

`tabs-phone.tsx` uses the same materials. Big figures step down one size on phones (48 → 40, 40 → 32, 32 → 22). Skeletons match the new shapes.

### 6.23 Wallet layout (`wallet/wallet-view.tsx`)

This fixes the roughly 560px, 450px and 150px voids. Every module stays and each figure keeps one home.

| Breakpoint | Rows |
|---|---|
| ≥1280 | 1: Identity (12). 2: Value + facts (3) \| Bag board (6) \| Today (3). 3: Holdings (12). 4: Post-mortem (12, cards in 2 columns) |
| 1024 to 1279 | 1: Identity. 2: Bag board (12). 3: Value + facts (6) \| Today (6). 4: Holdings. 5: Post-mortem |
| <1024 | Identity, Bag board, Today, Value + facts, Holdings, Post-mortem |

Panes use `align-self: start`, so no pane ends with more than 48px of blank surface.

### 6.24 Wallet identity (`wallet/wallet-header.tsx`)

- `tile-hero edge-gold` (the page's keyline).
- Grid `auto minmax(0,1fr) auto auto`, with `vsep` on the stats group.
- **Monogram:** a 40px `well` plate (radius 10) with mono initials, not a fake avatar.
- **Address:** mono 17px, the head in ink, the tail in ink-3; then Copy, Solscan ↗ and "As of".
- **Hero:**
  - `.legend` "Total value";
  - `.fig-bracket` around `Money size={48} hero` (`fig-cur`, `fig-sep`, `fig-cents`);
  - under it, `.chg-chip` with the 24h % plus `Signed kind="usd"` `num-15` full tone ("−$7,011").
- **Stats** (value over label, moved here so the strongest numbers sit in the identity): Realized PnL and Unrealized PnL, each `num-22` in full tone, **rendered only when known**.
- **Coverage** at the far right: "6 of 3,015" (`num-15` ink-2) over "token balances priced" (13 ink-3). This keeps the honest coverage line and fills the old 450px gap.
- **Fixes:** three islands and a void, the strongest numbers buried in a side column.

### 6.25 Value pane merged with Wallet facts (`wallet-view.tsx`, `facts.tsx`)

- Pane M1, quiet head "Value", sub "at CoinGecko prices".
- **Lead:** SOL balance `num-32` ink-hi with a "SOL" `.fig-unit`, and "$78.4K" `num-15` ink-2 under it.
- **Below it, the coverage funnel** (`facts.tsx` rendered inside this pane; its separate pane is removed):
  - rows: held, checked, priced, worth $1, thin, no CoinGecko price;
  - each step is indented 12px more than the one above, on a 1px ink-4 rail with a 7px horizontal tick (D20 geometry, `--rail-x` per step);
  - value `num-15` ink, label 13/400 ink-3, no underlines;
  - "Tokens held" has its value in ink-hi;
  - thin liquidity keeps "$826 on paper".
- The old Value KeyStat "Tokens priced" is removed, because the funnel now carries it.
- **Fixes:** equal KeyStats, the column ending early, the duplicated priced count, underlines.

### 6.26 Bag board (`wallet/bag-board.tsx`, `bag-readout.tsx`, `wallet.module.css`)

- `tile-dial` with `--tone: transparent` (the page's dial). The treemap sits in `well reg-plus` (6px inset, radius 8). Cells (`.face`) are radius 4, with the `.btile` edge ring and top sheen copied into the module (6.7 values) and heat from `heatFill`.
- **Dominated form** *(from C)*: when the largest position is at least 80% of the drawn value:
  1. The dominant position renders as a **full-width band** 112px tall with its heat fill: symbol 17/600, name 13 ink-2, then at the right "$78.4K" `num-22` plus `Signed` and "99.9% of the wallet".
  2. Below it: "The rest" 15/600 ink, then "The other 12 positions, $1.34K, drawn at their own scale" 13/400 ink-3. Then the remainder treemap, using the same algorithm over the remaining positions.
  3. If fewer than 2 remaining positions are drawable, the remainder renders as compact ledger rows (name, value, share) instead of a treemap.
- The footnotes ("Size is value, colour is the 24h move", "Too small to draw here: …" inside `RegNote`, "Left out: …") stay word for word. The pane height fits its content.
- **Fixes:** the 660×420 flat slab, invisible positions, the 150px blank.

### 6.27 Today (`wallet/today.tsx`)

- **Distribution:** five buckets on `grid-template-columns: repeat(5, minmax(0, 1fr))`, labelled "Up 20%+", "Up", "Flat", "Down", "Down 20%+" (ranges kept in each bucket's tooltip). Labels on one row; counts in tone `num-15` under them. Below 360px of container, short labels ("+20%").
- **What moved your bags:**
  - the verdict becomes `.lede.sm` with its first clause in `<b>`;
  - `DivergingBar` gains a centre tick (1×10, ink-4), quarter ticks (1×5, ink-4), a 1px ink-4 baseline and a 3px fill;
  - rows whose |impact| is under 3% of the largest fold into one summary row, "6 more positions, +$212 net" (`Signed kind="usd" muted`), so there are no empty tracks;
  - the symbol column is `min-width: 8ch`, names wrap to 2 lines, headers have no underline;
  - only the top mover's % keeps full tone.
- **Fixes:** the label wrap, 7 of 8 empty tracks, "ETHE…".

### 6.28 Holdings (`wallet/holdings-table.tsx`, `wallet/fmt.ts`)

- `tile-frame` (recessed), full width, head `PaneHead lead`, then `gtable ticked`. The gauge `--p` is the share of the wallet, so row 01 no longer looks selected. The Share column is `num-14`.
- Avg buy and PnL merge into one "Cost / PnL" stacked cell, empty when unknown (no dash). The column is dropped if no row has either. When only some rows have values, the header carries the coverage ("PnL" + `num-13` ink-3 "5 of 13").
- **Bug:** decode HTML entities in token names before render with `decodeEntities()` in `wallet/fmt.ts` (`&amp; &lt; &gt; &quot; &#39;`). Use it wherever wallet token names render: holdings, bag board, Today, post-mortem.
- The thin-liquidity footnote and Coverage stay.
- **Fixes:** row 01 looking selected, the sparse right side, the entity bug.

### 6.29 Exit-liquidity post-mortem (`wallet/post-mortem.tsx`)

- It gets its own full-width row: pane M1, head "Were you exit liquidity?", body `grid lg:grid-cols-2 gap-2` of `seat p-4` evidence cards.
- The repeated "Bought more than 60 days ago…" paragraph is printed **once**, as the section's `.lede.sm` under the head. Cards carry only the "Older entry" `wchip`.
- Orange appears only on the evidence figure (the sell amount); "while you were buying" text is ink-2.
- "Couldn't be checked" goes in `RegNote`. "Copy this card" is a `txt-btn`. Solscan links stay.
- **Fixes:** repeated blocks, orange used as body text, the void.

### 6.30 `/w` landing and not-found (`src/app/w/page.tsx`, `not-found.tsx`)

The input card is `tile-hero` with no keyline. `CommandInline` sits in a `well` 44px tall (a rectangle with radius 10, not a pill). The recent wallets list is a `ledger`.

### 6.31 Global audit issues, mapped

| Audit issue | Fixed by |
|---|---|
| Material monotony | 2.4 (8 materials), 2.7 assignment |
| Hero material spent | `tile-hero` capped at 4 on the hub; podium and featured movers moved off it; `tile-dial` added |
| Typographic monotony | 4.1 polarity, 4.2 roles, ink-hi budget, ink-quiet, light hero weights, legends |
| One header formula | Band head (6.4), lead pane head (D4), quiet pane head, instrument legends (D14) |
| One data mark | D7 ruler, D8 scale, D9 days, D21 segbar, D3b gauge, 7.x chart kit |
| Depth fills as glitches | D3b row-rule gauge |
| Empty areas | 6.11, 6.13, 6.18, 6.21, 6.23 to 6.27, 6.29 |
| Truncation | 6.9, 6.11, 6.14, 6.27, 6.28 |
| No accent | 5.1 keyline per page, tone start-marks, 11% dial wash, `.chg-chip`, gold Trending #1, end flags |
| Underline noise | 4.4 |
| Invisible detail | 2.3 visibility floor, 9 visibility check |
| Fonts | Tokens only; weights, raise and tracking tokenised in 4.1 |
| Stale screenshots | 10.0: every package captures fresh 1440, 1280 and 375 screenshots into `docs/screenshots/v4.1/` |

### 6.32 Bugs fixed in this round

1. Narratives % overflow (6.14).
2. `&amp;` in Holdings (6.28).
3. Insight timestamp indent (6.8, 6.9).
4. Most bought triangle sparkline (6.10).
5. Lane chip "02" collapse (6.19).
6. Tokenomics orphan row (6.21).
7. Today label wrap (6.27).

---

## 7. Charts and data marks

All lines are solid. There are no dots, circles, dashes or point markers.

### 7.1 Theme constants (`src/lib/theme.ts`)

```ts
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
```

### 7.2 Sparklines (`ui/viz.tsx` `Sparkline`)

New props, all additive:
- `fade?: boolean = true`;
- `area?: "tone" | "ink" | false` (default `"tone"` at 6 points or more, as today);
- `stroke?: number = 1.5`;
- `color?: string`;
- `days?: boolean` (D9, only at 150 points or more);
- `endFlag?: ReactNode` (7.3);
- `minPoints?: number`: below it, render nothing.

```tsx
<defs>
  {/* userSpaceOnUse so a flat line (zero-height bbox) still renders */}
  <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>
    <stop offset="0" stopColor="currentColor" stopOpacity={area === "ink" ? 0.10 : 0.20} />
    <stop offset="1" stopColor="currentColor" stopOpacity={area === "ink" ? 0.02 : 0.04} />
  </linearGradient>
  <linearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0">
    <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
    <stop offset="0.35" stopColor="currentColor" stopOpacity="1" />
  </linearGradient>
</defs>
{area ? <path d={areaPath} fill={`url(#${id}f)`} /> : null}
<path d={line} fill="none" stroke={fade ? `url(#${id}s)` : "currentColor"} strokeWidth={stroke}
      strokeLinejoin="round" strokeLinecap="butt" vectorEffect="non-scaling-stroke" />
```

Time gaps still break the path.

### 7.3 End flag, in a reserved gutter *(from B)*

The SVG draws into the first grid column; the flag sits in its own gutter, so it never covers the line. The last point's y in px is written to `--y`.

```tsx
<span className="sparkwell" style={{ "--y": `${lastY}px`, "--flag-tone": color } as CSSProperties}>
  <svg … />
  <span className="end-flag">{endFlag}</span>
</span>
```

```css
.sparkwell { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 6px; align-items: start; }
.end-flag { position: relative; transform: translateY(calc(var(--y, 0px) - 50%)); height: 24px; padding: 0 8px 0 13px;
  display: inline-flex; align-items: center; white-space: nowrap; pointer-events: none;
  font: 500 13px/1 var(--font-num); font-variant-numeric: tabular-nums lining-nums;
  color: var(--flag-tone, var(--color-ink)); background: color-mix(in oklab, var(--flag-tone, var(--color-ink-2)) 16%, var(--color-well));
  clip-path: polygon(7px 0, 100% 0, 100% 100%, 7px 100%, 0 50%); border-radius: 0 6px 6px 0; }
@container (width < 400px) { .sparkwell .end-flag { display: none; } }   /* the price then shows under the figure */
```

- **Use:** #01 Gainer and #01 Loser 7d wells (last price); the Trading zones "Now" label.
- **Never:** Markets, majors, seats, rows, the token price chart (LWC keeps its own axis label).

### 7.4 High and low on the token chart (Robinhood)

An HTML overlay in `price-chart.tsx` places High and Low at their bars:
- position with `series.priceToCoordinate()` and `timeScale().timeToCoordinate()` over the visible range (already tracked in `visible-range.ts`);
- recompute on `subscribeVisibleTimeRangeChange` and resize, throttled with rAF.

```css
.extreme { position: absolute; display: flex; align-items: center; gap: 6px; pointer-events: none; white-space: nowrap; z-index: 2;
  font: 500 13px/18px var(--font-num); font-variant-numeric: tabular-nums; color: var(--color-ink-3); transform: translateY(-100%); }
.extreme::before { content: ""; width: 8px; height: 1px; background: var(--color-ink-3); }
.extreme b { font-weight: 500; color: var(--color-ink-2); }
.extreme[data-side="lo"] { transform: translateY(4px); }
.extreme[data-flip] { flex-direction: row-reverse; translate: -100% 0; }   /* within 120px of the right edge */
```

The labels read `High <b>$197.2M</b>` and `Low <b>$176.3M</b>`, naming the visible span. They are removed from the header line.

### 7.5 Guides and the 24h band

```css
.vguide { position: absolute; top: 0; bottom: 0; width: 1px; translate: -0.5px 0; pointer-events: none; z-index: 2;
  background: linear-gradient(in oklab, rgb(239 235 228 / 0), rgb(239 235 228 / 0.18) 50%, rgb(239 235 228 / 0)); }
.band-24h { position: absolute; top: 0; bottom: 0; pointer-events: none;
  background: linear-gradient(rgb(255 255 255 / 0), rgb(255 255 255 / 0.035) 18%, rgb(255 255 255 / 0.035) 82%, rgb(255 255 255 / 0)); }
```

The catalyst guide appears only on lane hover or pin, and the lane index chip labels it.

### 7.6 Lightweight Charts options (`chart/price-chart.tsx`)

- **Line mode** is a `BaselineSeries` against the range's first open (already drawn as `CHART.ref`) *(from C)*:

  ```ts
  chart.addSeries(BaselineSeries, {
    baseValue: { type: "price", price: firstOpen * k },
    topLineColor: CHART.up, bottomLineColor: CHART.down,
    topFillColor1: CHART.baseUpTop, topFillColor2: CHART.baseUpBottom,
    bottomFillColor1: CHART.baseDownTop, bottomFillColor2: CHART.baseDownBottom,
    lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false,
  });
  ```

  Any remaining area series use `bottomColor: up ? CHART.upAreaEnd : CHART.downAreaEnd`, so the fill never vanishes.
- **Grid:** `grid: { horzLines: { color: CHART.grid, style: 0 }, vertLines: { visible: false } }`.
- **Crosshair:** `crosshair: { vertLine: { color: CHART.crossV, style: 0, width: 1, labelBackgroundColor: CHART.labelBg }, horzLine: { color: CHART.crossH, style: 0, width: 1, labelBackgroundColor: CHART.labelBg } }`. `style: 0` is `LineStyle.Solid`; the library default is dashed, so it must be set.
- **Volume:** histogram at `upVol` / `downVol` with `scaleMargins: { top: 0.82, bottom: 0 }`.
- **Text:** `layout.fontSize: 13`, `textColor: CHART.text`.
- **Price lines** (levels): `lineStyle: 0`.
- The scrub readout is `.glass`.

### 7.7 Gridline and tick weights (all meet the visibility floor)

| Mark | Weight and colour |
|---|---|
| Chart horizontal grid | 1px, `rgb(255 255 255 / 0.045)` (large-area, repeated) |
| Ruler majors | 1×9px, ink-3 |
| Ruler minors | 1×5px, ink-4 |
| Ruler baseline | 1px, ink-4 |
| Scale quarter ticks | 1×7px, ink-4 |
| Scale baseline | 1px, ink-4 |
| Day ticks | 1×6px, ink-4 (the last one 1×8px, ink-3) |
| Diverging bar centre / quarters | 1×10 / 1×5, ink-4 |
| Needles | 2×19px, ink-hi with a 1px surface cut-out |
| Volume tick strips | 1px ticks, ink-3, on a 1px ink-4 baseline |
| Table header ticks | 1×6px, ink-4 |
| Row rules | `--hair`, `--line-hair` (0.07 at 1x, 0.12 at 2x) |
| Row gauge | 2px, `rgb(239 235 228 / 0.34)` or a 60% tone mix |

Nothing is drawn under 1px CSS except `--hair` at 2x (one device pixel). No tick is shorter than 5px, so none reads as a dot.

### 7.8 Bars

| Bar | Spec |
|---|---|
| `SplitBar` | Default `height = 3`, a 2px gap in the host colour, outer radius 2. The numbers beside it are ink-2 |
| `Meter` | Bonding chip and legacy uses only. Track `rgb(255 255 255 / 0.07)`, height 4 |
| `DistributionBar` / `ShareBar` | Become `SegBar` (D21) |
| `TickRuler` | Past bars ink-3, the latest bar ink, baseline ink-4 |
| `DivergingBar` | Axis and ticks per 6.27 |
| `ZoneMeter` | Status bar (48×4) only |

---

## 8. Motion

Fast data, slow light. Nothing animates on scroll, on a timer or in an idle loop. There is no `transition: all`.

| Motion | Duration and curve | Property |
|---|---|---|
| Row and card hover overlay | 120ms linear | `background-color` (`--ov-2`) |
| Instrument and dial edge light, arcs | 320ms `--ease-light` | `--edge`, `--arc-a` (registered `@property` for `--edge`; arcs snap) |
| Press on M2, M3, M4 | 120ms `--ease-light` | `transform: translateY(1px)` |
| Tab indicator, segmented thumb, needles, scale fills | 360ms (thumb 300ms) `--ease-instrument` | `transform`, `translate`, `width` (absolutely positioned indicator only) |
| Gauges on lens or data change | 240ms `--ease-highlight` | `transform: scaleX(var(--p))` |
| Heat on lens switch | 240ms `--ease-highlight`, stagger `min(i, 20) × 12ms` | `background-color` |
| Cumulative highlight, Term underline | 120ms linear | `background-color`, `text-decoration-color` |
| Tooltips and popovers | 150ms `--ease-out`, 250ms hover delay | opacity, transform |
| Palette | `--spring-snappy` | opacity, transform |
| First paint | Existing `[data-enter]` stagger only | opacity, transform |

Rules:
- Needles, gauges and fills move only when the value or lens changes, never on first paint (no "calibration sweep").
- The LCP figures (hub SOL price, token market cap, wallet total) never enter `[data-enter]` and never start at opacity 0.
- `@property` and masks apply only to interactive M2/M3 elements and `.edge-lit` controls, 8 or fewer per page.
- `backdrop-filter` only on fixed or floating layers, 3 or fewer at once.

Reduced motion extends the v4 global rule:

```css
@media (prefers-reduced-motion: reduce) {
  :root { --dur-light: 0ms; --dur-needle: 0ms; --dur-press: 0ms; }
  .tile-hero, .tile-dial, .seat { transition: none; }
  .tile-hero:active, .tile-dial:active, .btn:active { transform: none; translate: none; }
  .ruler-needle, .tab-underline, .seg .thumb, .scale > i, .gtable .gt-row::before { transition: none !important; }
}
```

Reduced transparency makes glass solid (M6). Without `@property` support, the edge light snaps instead of fading.

---

## 9. Taste-rule checklist and QA

Run at 1440×900, 1280×800 and 375×812 on `/`, `/t/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` and `/w/CyaE1VxvBrahnPWkqm5VsdCvyS2QmNht2UFrKJHga54o`, on both a 1x and a 2x display. Every v4 section 10 check still applies. **Do not call a package done until every in-browser check below has actually run on its routes.**

- [ ] **13px floor.** Nothing renders under 13px, including `.fig-unit`, `.fig-cur`, `.fig-cents`, `.fig-pct`, ruler labels, flags and plates (all `max(13px, …)`). This browser check must return `[]`:
  `[...document.querySelectorAll('body *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13)`
- [ ] **Every mark visible.**
  - `rg -n "ink-5|#34322f" src` returns nothing.
  - In the browser, no tick, baseline or track line is darker than ink-4:
    `[...document.querySelectorAll('.ruler-scale line')].filter(l => { const c = getComputedStyle(l).stroke.match(/\d+/g).map(Number); return c[0] < 93; })` returns `[]`.
  - Look at every detail at 100% zoom on 1x and 2x. **Delete any that can't be seen.**
- [ ] **No dots.** No status dots, bullets, "·", circles, or dotted or dashed lines. Ticks are at least 5px tall; ruler zones abut.
  - `rg -n "·|•|●|dotted|dashed|border-dashed|border-dotted|strokeDasharray|rounded-full|border-radius:\s*50%|<circle|createSeriesMarkers" src` returns nothing.
  - `rg -n "LineStyle\.(Dashed|Dotted|LargeDashed|SparseDotted)|lineStyle:\s*[1-4]|style:\s*[1-4]" src/components/chart` returns nothing.
- [ ] **No glow, neon or blobs.**
  - No blurred shadow in a hue. The gold keyline is 1px with no blur.
  - Edge peaks are 0.32 or less at rest; arcs are 0.36 at rest and 0.48 on hover.
  - Washes are linear and vertical, 11% or less.
  - `rg -n "radial-gradient" src` returns nothing outside `/lab`.
  - `rg -n "0 0 [1-9][0-9]*px rgb\((?!0 0 0)" -P src` returns nothing.
- [ ] **No gradient text.** `rg -n "background-clip:\s*text|bg-clip-text|text-fill-color" src` returns nothing.
- [ ] **No serif.** `rg -n "serif" src | rg -v "sans-serif|font-serif:.*sans"` returns nothing.
- [ ] **No generic icons.** `rg -n "lucide|heroicons|react-icons" package.json src` returns nothing.
- [ ] **Uppercase only in `.legend`.** `rg -n "uppercase" src` matches `.legend` in `globals.css` only. Legends per viewport (must be ≤ 5):
  `[...document.querySelectorAll('.legend')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).length`
  Every legend must sit inside `.tile-hero` or `.tile-dial`:
  `[...document.querySelectorAll('.legend')].filter(e => !e.closest('.tile-hero, .tile-dial')).length === 0`
- [ ] **Restraint asserts** (run in the browser on each route):

  ```js
  ({ gold: document.querySelectorAll('.edge-gold').length, dial: document.querySelectorAll('.tile-dial').length,
     hero: document.querySelectorAll('.tile-hero').length, plus: document.querySelectorAll('.reg-plus').length,
     bracket: document.querySelectorAll('.fig-bracket').length, bezel: document.querySelectorAll('.well-bezel').length,
     lead: document.querySelectorAll('.pane-head.lead').length, rulers: document.querySelectorAll('.ruler').length,
     masked: document.querySelectorAll('.tile-hero, .tile-dial, .edge-lit').length,
     goldEdgeApplied: [...document.querySelectorAll('.edge-gold')].every(e => getComputedStyle(e, '::before').backgroundImage.includes('227, 173, 75')) })
  ```

  | Route | gold | dial | hero | plus | bracket | bezel | lead | rulers | masked | goldEdgeApplied |
  |---|---|---|---|---|---|---|---|---|---|---|
  | `/` | 1 | 2 | 4 | 0 | 0 | 1 | 2 | 3 (deck, two lane scales) | ≤ 8 | true |
  | `/t` | 1 | 1 | 1 | 1 | 1 | 1 | ≤ 3 | 1 | ≤ 8 | true |
  | `/w` | 1 | 1 | 1 | 1 | 1 | 0 | 1 | 0 | ≤ 8 | true |

  Skeletons are excluded.
- [ ] **Device budget.** At most 6 distinct counted devices (3.0) in any viewport; spot-check the movers band and the token first viewport.
- [ ] **Gold per viewport ≤ 3.** Slash, keyline, Share or Trending #1. Focus and selection count only while active.
- [ ] **Not equal.** In each Gainers and Losers lane, #01, #02 and #04 have three different computed backgrounds, three figure sizes (40, 22, 15) and two colour strengths.
- [ ] **No horizontal scroll at 375:** `document.documentElement.scrollWidth <= innerWidth` on all three routes.
- [ ] **Data honesty.**
  - Every new mark comes from data already loaded: lane scale (log scale captioned), day ticks only at 150 or more points, the 7d chip only at 12 or more points, cumulative hover from loaded shares, address labels only from known pools and burn, the remainder treemap labelled "drawn at their own scale", the heat scale stated in the readout, the Narratives log-scale caption.
  - A missing value draws nothing. Failures stay worded as failures, inside `RegNote`.
  - No buy/sell volume split; trade and trader splits are labelled.
  - Featured slots come from data (largest move, largest holding). Zero is never green. HTML entities are decoded.
- [ ] **No pill hero search.** The search trigger is 36px tall, radius 10; `/w` uses a 44px well input.
- [ ] **Rounded tiles kept**, with concentric radii (2.6). No `corner-shape`.
- [ ] **Not a clone.** No layout copied: no TitanGate marquee, Prägen Hätlen steel-blue palette or bracket nav, Santal 180px grid, Liquid rust wash or featured card as is, Axiom avatar rings, Hyperliquid or Kraken order-book layout, Fey window chrome. Each technique sits on Tell's own composition.
- [ ] **Performance.**
  - CSS only: no images, no WebGL, no grain, no new canvas.
  - Masks on 8 or fewer elements per page; `@property` transitions only on hover.
  - `backdrop-filter` only on fixed layers. Sparkline gradients are per instance, with no filters.
  - `content-visibility: auto` stays on below-fold bands.
  - Server components stay server components (`Ruler`, `ScaleBar`, `SegBar`, flags, cumulative spans and dominated treemaps render on the server).
  - Lighthouse performance on `/` and LCP on `/t` are no worse than v4 (±3).
- [ ] **Accessibility.**
  - Text contrast is AA: ink-3 ≥ 4.6:1 on every surface (scoped to `#8f8a84` inside M2/M3); ink-quiet only on large text.
  - `prefers-contrast: more` and `forced-colors` handled.
  - Rulers and scale bars carry `role="img"` and a full `aria-label`; decorative parts are `aria-hidden`.
  - Focus rings are visible on every new interactive surface. Cumulative readouts work with keyboard focus (`:focus-within`).
- [ ] **Fonts stay tokens.** No `font-family` literal outside `@theme`.

---

## 10. Build packages (file-disjoint)

### 10.0 Order: visible changes first

A partial build has to look distinguished, so ship in this order and do not ship all component changes blind.

1. **Phase 1, foundation alone** (blocking), in this internal order:
   1. Tokens and materials (2.1 to 2.4), `.edge-gold`, the visibility floor.
   2. The row rule and row-rule gauge (D3b; every `--p` row converts automatically), `.ledger`, `.pair`/`.spec` value-over-label, the `Term` underline.
   3. `Ruler`, `ScaleBar`, `SegBar`, `IdxPlate`, `Legend`, `Lede`, `RegNote`, the `Sparkline` props (`fade`, `area`, `days`, `endFlag`, `minPoints`, `stroke`, `color`), `Signed muted` / `pctSmall` / compact, `Money` hero parts.
   4. `.btile`, band head, pane-head lead, tabs D6.
   5. Chrome (top bar, status bar, palette, controls, keycaps).
   6. Micro-details last (`reg-plus`, `reg-l`, `fig-frame`, `fig-bracket`, `time-rail`, `vguide`, `extreme`).
2. **Phase 2, home movers band first** (the user's direct complaint):
   - `tile-dial` on #01, the lane scale, seats, ledger rows (6.9);
   - majors finish (6.8);
   - Markets on the gauge (6.6), Board L-tile sparklines (6.7).
   - **Capture fresh screenshots** (`docs/screenshots/v4.1/home-movers-{1440,375}.png`, `home-{1440,1280,375}.png`) and stop for the user's sign-off before Phase 3.
3. **Phase 3, in parallel:** the rest of home, token, wallet. Each package works visible-first: its main instrument and featured surface, then its tables, then rows, then micro-details.

Every package captures fresh screenshots at 1440×900, 1280×800 and 375×812 into `docs/screenshots/v4.1/{page}-{w}.png` and runs section 9 on its own routes. **Nobody starts, stops or restarts the dev server at http://localhost:3000.**

**Every package must preserve:**
- every data module and every sentence of honest wording (failures, coverage, method footnotes, "As of", sources);
- each figure's single home;
- the lens (`data-win`, `--f-1h` / `--f-24h`, 5m/1h/6h/24h windows);
- every `"use cache"` loader and `<Suspense>` boundary exactly as it is: params awaited inside Suspense, no `Date.now()` in server render outside the existing `io()` pattern, client islands no larger than today;
- all `aria-*`, roles, `sr-only` text and focus behaviour;
- spec 0.1 (no avatar rings, the `tcard` recipe, honest failures);
- 375px with no horizontal page scroll.

### 10.1 Foundation: `src/app/globals.css`, `src/components/ui/*`, `src/components/site/*`, plus `src/lib/theme.ts`, `src/app/lab/**` and `docs/v4-foundation-api.md`

No other package touches these. Page packages report missing primitives to foundation.

**Change:**
1. **Tokens** (2.1, 2.2): ladder and ink (with `--color-seat`, `--color-lift`, `--color-ink-quiet`, `--color-up-mute`, `--color-down-mute`; ink-5 deleted and migrated to ink-4), `--hair`, `--line-hair*`, `--ring-pane`, `--ov-*`, `--mat-*`, `--shadow-float`, `--shadow-modal`, `--gold-keyline`, motion tokens, `@property --edge`, the prefers-contrast block. Delete the stray 2dppx `--mat-frame` line. Mirror `COLORS`, `CHART` (7.1), `HEAT_CAP` and the continuous `heatFill` (5.3) in `theme.ts`.
2. **Materials** (2.4): rewrite `tile`, `tile-flush`, `tile-frame` (recessed), `tile-hero` (with `--tile-r`, `--edge-top`, scoped ink-3), `well`. Add `tile-dial`, `seat`, `well-bezel`, `.band-ground`, `.glass`, `.edge-gold`, and the forced-colors rule.
3. **Details** (section 3):
   - `.rule-spec`, `.vsep` (+ `.stack-sm`);
   - `.ledger`, the D3b row rule, gauge and `.cumulative`; remove the old row `::before` slab;
   - `.pane-head.lead[data-tone]`, `.gtable.ticked` (without the stray `0 0 0 0 #000`), D6 tabs and navlink;
   - `.ruler*` (SVG ticks, abutting zones, `.ruler-caption`), `.scale`, `.scale-row`, `.days`, `.reg-plus`, `.reg-l`, `.fig-bracket`, `.legend`, `.idx`, `.idx-plate`, `.band-head .idx`, `.fig-frame`;
   - `.edge-lit`, `kbd`, `.wchip`/`.fact` rings, `.wchip.plate`, `.chg-chip`, `.time-rail`, `.hour-rule`, `.segbar`.
4. **Charts CSS** (7): `.sparkwell`, `.end-flag`, `.extreme`, `.vguide`, `.band-24h`.
5. **Existing class updates:** `.btile` (6.7), `.band-head` (6.4), `.statusbar`, `.sb-sep` (6.2), `.topbar::before`, `.search-trigger` (6.1), `.seg` (+ `.primary`, `.quiet`), `.win`, `.btn-quiet`, `.btn-gold`, `.preset`, `.avatar::after`, `.palette`, `.term`, `.term-tip` (6.3), `.tile-frame .gt-head` (opaque well), `Meter` track.
6. **Type** (section 4): weight tokens and polarity selectors, `num-*` utilities including the new `num-28` (no `font-stretch`), `.fig-*` parts with `--fig-raise`, `.name-2t`, `.lede`, `.pair`/`.spec` value-over-label, the Term underline.
7. **Components:**
   - **`primitives.tsx`:**
     - `PaneHead` gains `lead?: boolean` and `tone?: "up" | "down"`; `Section` passes them through;
     - `BandHead` gets the spec rule, the flat sub and an `aside` that accepts `<b>` figures;
     - `Tile` gains `variant: "dial" | "seat"`;
     - new `Legend({ children, win? })`, `IdxPlate({ n, on?, cat? })`, `Spec({ label, value, tone?, viz? })` (renders `dl.spec`), `Lede({ lead, children, size?: "md" | "sm" })`, `RegNote({ children })`, `ChangeChip({ value, label = "7d" })` (renders nothing for null).
   - **`figure.tsx`:**
     - `Figure`, `Money` and `Price` with `hero` at size ≥ 32 emit `fig-cur`, `fig-sep` and `fig-cents`; at 28 to 31, `fig-sep`;
     - `Signed` gains `muted?`, `pctSmall?` (emits `.fig-pct`) and compact formatting at |v| ≥ 10,000% (full value in `aria-label`);
     - `FigureSize` adds 28.
   - **`viz.tsx`:**
     - `Sparkline` props per 7.2 and 7.3;
     - new `Ruler({ value, min = 0, max = 100, majors, minorStep, labels?: "ends" | "majors" | false, zones?, marks?, fluid?, scale?: "linear" | "log", cut?: "raised" | "pane" | "well", width?, ariaLabel })`;
     - new `ScaleBar({ value, max, width = 97, fill?, scale?, ariaLabel })`;
     - new `SegBar({ segments: { value, color, label }[], height? })`;
     - `SplitBar` default 3; `DivergingBar` axis and ticks; `TickRuler` restyle; `Meter` height 4;
     - `ZoneMeter` kept for the status bar only;
     - `Term` underline on hover only (`underline` prop kept for compatibility).
   - **`controls.tsx`:** `Segmented` gains `variant?: "track" | "quiet"`; `CategoryTabs` uses D6 with 360ms `--ease-instrument`.
   - **`site/*`:** top bar 6.1, status bar 6.2 with `groupStamps(items)`, palette 6.3.
8. **`/lab/numerals`:** add a row showing `--num-hero-wght` at 400, 460 and 500 and `--fig-raise` at −0.25, −0.3 and −0.35em for each face already loaded, so the tuning lines can be set after the font choice. Do not choose a font.
9. Append a "v4.1" section to `docs/v4-foundation-api.md` listing every new class, prop, component and token.

**Must preserve:**
- every existing export signature (additive props only);
- old class names (`panel`, `tnum`, `kstat`, `pair`, `tk`, `meter`, `wchip.gold`), so unmigrated pages still render;
- lens rules in `@layer utilities`;
- `kbd` hidden below 1024px where pages hide it;
- the `prefers-reduced-transparency` and `@supports` fallbacks for glass;
- the reduced-motion global;
- server-safety of `primitives`, `figure` and `viz`.

**Done when:**
- `/lab/fonts` and `/lab/numerals` still render;
- the three pages render with the new materials, gauges instead of slabs, and no layout regressions **before** the page packages start;
- the 13px, visibility, gradient-text and uppercase checks pass.

### 10.2 Home: `src/app/page.tsx`, `src/components/home/**`

**Order:** 6.9 Gainers/Losers (dial, lane scale, seats, ledger rows, de-dup), 6.8 majors, 6.6 Markets, 6.7 Board, then **screenshots and sign-off**, then 6.5 deck, 6.10 podium, 6.11 New pools, 6.12 Launchpads, 6.13 Attention, 6.14 Narratives, 6.15 News, 6.16 bands. Fix bugs 1, 3 and 4 (6.32).

**Uses:** `tile`, `tile-flush`, `tile-frame`, `tile-hero`, `tile-dial`, `seat`, `well`, `well-bezel`, `.edge-gold`, `.band-ground`, `.vsep`, `.ledger`, `gtable ticked` with `--p` gauges, `PaneHead lead tone`, `Legend`, `IdxPlate`, `Spec`, `Lede`, `SegBar`, `Ruler`, `ScaleBar`, `RegNote`, `ChangeChip`, `Sparkline fade area days endFlag minPoints`, `Signed muted pctSmall`, `.name-2t`, `.fig-frame`, `.fact`, `.wchip.gold`, `.wchip.plate`, `.time-rail`, `.hour-rule`, `.btile .rank`, `Segmented primary`.

**Must preserve:**
- the desk lock and 12-column hub grid (`--deck-h`, 10 Markets rows at 1440×900);
- the `PhoneSeg` radio logic and `group-has` selectors;
- the `data-pools-few` behaviour;
- lens variants on every 1h/24h figure;
- `CoinLink` stretched-link labels;
- the movers Method text, `KEY_NOTE`, `failureCopy` and Provenance wording;
- the "Also in the news" rule (never shown as a cause);
- the New pools bar footnote, the Launchpads verdict;
- every skeleton, updated to the new shapes (dial, seats, rows, one podium tile);
- `eager` avatars in the first viewport;
- the Board order fixed by 24h volume;
- `content-visibility` on bands; the SOL figure kept out of `[data-enter]`.

**Done when:**
- restraint asserts on `/`: gold 1, dial 2, hero 4, bezel 1, plus 0, bracket 0, rulers 3, masked ≤ 8;
- legends ≤ 5 per viewport;
- Gainers #01, #02 and #04 differ in material, size, colour strength and chart;
- no truncated New pools names at 1440;
- Narratives fits its pane at 1280 and 1440;
- no sparkline under its `minPoints`;
- the insight time never wraps to an indent;
- no horizontal scroll at 375.

### 10.3 Token: `src/app/t/**`, `src/components/token/**`, `src/components/chart/**`

**Order:** 6.17 identity bar, 6.19 chart pane (dial, plot well, toolbar, BaselineSeries, High/Low), 6.20 bottom tables (gauges, cumulative, zones), 6.18 feed, 6.21 rail, 6.22 phone. Remove gold from Top 10, Safety, Levels and the Trending chip. Fix bugs 5 and 6 (6.32).

**Uses:** `tile-hero edge-gold`, `tile-dial` (`--tone: transparent`), `tile-frame`, `tile-flush`, `well reg-plus`, `well-bezel`, `seat`, `.vsep`, `Pair` (value over label), `.fig-bracket`, `Legend`, `ChangeChip`/`.chg-chip`, `Ruler`, `ScaleBar`, `.scale-row`, `SplitBar`, `Segmented` (track) and `variant="quiet"`, `.preset`, `.edge-lit`, `PaneHead lead`, `Lede`, `IdxPlate cat`, `RegNote`, `.reg-l`, `gtable ticked cumulative`, `.ledger`, `.end-flag`, `.extreme`, `.vguide`, `.band-24h`, `CHART` from `theme.ts`.

**Must preserve:**
- the 300 / fluid / 360 workspace, its breakpoints, the locked desk at 1440×900 and 1280×800, and the 1024–1399 "Why it moved" tab;
- `#c=<id>` catalyst pins and the shared 01…N index between feed and lane; the J/K, C/T/L, D/W/M/Q and E keys;
- the scrub-to-rewrite header behaviour;
- the MC/Price toggle and the 24h band semantics;
- the TradingView attribution logo; `crosshairMarkerVisible: false`; the dynamic import with `ssr: false` behind the same-size well;
- the 5m/1h/6h/24h lens (`LensProvider`);
- every risk sentence, every "weren't checked" failure verbatim, "(est.)" markers, "Issues only";
- the bonding chip per 0.1;
- `SinceLastLook` and Watch logic; the mobile Watch/Share bar; phone tabs; the live document title.

**Done when:**
- restraint asserts on `/t`: gold 1, dial 1, hero 1, bezel 1, plus 1, bracket 1, rulers 1;
- gold per viewport ≤ 3;
- the crosshair is solid; Line mode is the baseline series; the fill never fades to zero;
- High and Low sit on the plot;
- no label is underlined at rest;
- no lane chip loses its index.

### 10.4 Wallet: `src/app/w/**`, `src/components/wallet/**`

**Order:** 6.23 layout, 6.24 identity, 6.26 bag board (dial, dominated form), 6.28 Holdings (gauge, `decodeEntities`), 6.25 Value plus funnel, 6.27 Today, 6.29 post-mortem, 6.30 landing.

**Uses:** `tile-hero edge-gold`, `tile-dial` (`--tone: transparent`), `tile-frame`, `tile`, `well reg-plus`, `seat`, `.vsep`, `Spec`, `Legend`, `.fig-bracket`, `Money hero` (currency, separators, cents), `ChangeChip`/`.chg-chip`, `Signed kind="usd"` and `muted`, `PaneHead lead`, `gtable ticked` with `--p` gauges, `DivergingBar` (new ticks), `.time-rail` geometry, `RegNote`, `.ledger`, `heatFill`. Treemap faces copy the `.btile` edge ring and sheen into `wallet.module.css`.

**Must preserve:**
- every coverage and honesty sentence ("Priced 6 of 3,015 token balances", "Too small to draw here…", "Left out: …", "$826 on paper", "24h change of what you hold", never called PnL);
- PnL rendered only when non-null;
- value sorting and the rank index; the thin-liquidity footnote;
- the "Were you exit liquidity?" framing and the "couldn't be checked" wording;
- Solscan links, Copy, "Copy this card";
- RPC failure and empty notices (inside `RegNote`);
- `wallet.module.css` scoping (local styles only, no new globals);
- skeletons updated to the new grid;
- the `/w` landing, not-found and recent wallets on the new materials.

**Done when:**
- restraint asserts on `/w`: gold 1, dial 1, hero 1, plus 1, bracket 1;
- no pane ends with more than 48px of blank surface at 1440×900 or 1280×800;
- a 98%-SOL wallet shows the dominant band plus a labelled remainder at its own scale;
- no HTML entity renders as text;
- row 01 no longer reads as selected.

### 10.5 Foundation class quick reference (for page packages)

| Class or component | What it is | Where it is allowed |
|---|---|---|
| `tile`, `tile-flush` | M1 matte pane | Ordinary panes |
| `tile-frame` | M1F recessed frame (well fill, frame hairline) | Tables, table tabs |
| `tile-hero` | M2 machined instrument | 4 or fewer per page (2.7) |
| `tile-dial` + `--tone`, `--tile-r`, `--arc` | M3 featured dial, 11% wash, corner arcs | 2 or fewer per page |
| `.edge-gold` | Gold keyline on the M2/M3 ring | 1 per page |
| `seat` | M4 nested card | #02–#03, evidence cards, Tokenomics cells |
| `well`, `well-bezel` | M5 engraved display; bezel-set variant | Plots, charts; bezel 1 per page |
| `.glass` | M6 floating layer | Palette, tooltips, scrub readout, stuck top bar |
| `.ledger` + `--rule-x` | M7 rows with inset hairlines | Lists |
| `gtable ticked cumulative` + `--p` on rows | Table rules, header ticks, row-rule gauge, cumulative hover | Tables |
| `.vsep` (+ `.stack-sm`) | Fading separators between plain wrapper children | Stat strips |
| `PaneHead lead tone` | 17px ink-hi title with a 32×2 start-mark | 3 or fewer per page |
| `Legend` / `.legend` | Engraved caps label | Inside M2/M3 only, 5 or fewer per viewport |
| `Ruler` | Graduated meter with needle | Fear and greed, movers lane scale, Top 10 only |
| `ScaleBar` / `.scale`, `.scale-row` | Row meter with quarter ticks | Rows, small bounded readings |
| `SegBar` / `.segbar` | Segmented share bar | Dominance, launchpad share |
| `.days` (via `Sparkline days`) | Day graduations | Majors and #01 only, 150 points or more |
| `.reg-plus` | Plus registration marks | One plot well per page |
| `RegNote` / `.reg-l` | L-cornered honest failure or empty note | Failures, empty states, catalyst lane |
| `.fig-bracket` | Bracketed hero figure | Token MC, wallet total |
| `.fig-frame` | Overhanging hairlines around a figure | #01 movers figure |
| `IdxPlate` / `.idx-plate`, `.idx` | Index numerals | Plates on #01–#03 and catalysts; `.idx` on rows |
| `ChangeChip` / `.chg-chip` | Tinted change chip | #01 movers (7d), token MC 24h, wallet total 24h |
| `Lede` / `.lede(.sm)` | Two-tone same-weight sentence | Conclusion lines |
| `.name-2t` | Two-tone name and ticker | Featured names, identities |
| `Spec` / `.pair` | Value over label stacks | Identity bars, footers, podium |
| `Sparkline fade area days endFlag minPoints stroke color` | Sparkline kit | Per 7.2 and 7.3 |
| `Signed muted pctSmall` | Muted direction, small %, compact ≥10,000% | Per 5.2 |
| `Money/Figure/Price hero` | Raised currency and cents, dim commas at 32px+ | Hero figures |
| `.time-rail`, `.tr-item`, `.hour-rule` | Time rail with ticks and hour rules | News, wallet funnel |
| `.edge-lit` | Lit control ring | Search, Watch, Filter, Expand |
| `Segmented variant="quiet"`, `.seg.primary` | Toolbar hierarchy | One primary per screen |
| `.end-flag`, `.extreme`, `.vguide`, `.band-24h` | Chart labels and guides | Per section 7 |
| `.btile .rank`, `.btile .sub` | Board tile rank and sub-line | Board L and M tiles |
| `heatFill`, `HEAT_CAP`, `CHART`, `COLORS` | Theme constants | `src/lib/theme.ts` |

### 10.6 Standalone briefs

Each package's self-contained brief is saved under the workflow scratchpad, `refine/foundation.md`, `refine/token.md`, `refine/home.md` and `refine/wallet.md`. Each one carries the shared rules, the budgets, the sections it needs from this file, and its package section.
