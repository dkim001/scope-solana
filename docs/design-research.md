# Design research and system (v2)

Version 1 was rejected. It looked generic and AI-made: a serif headline, a big rounded search box with a pill button, a neutral grey-black page with no accent, and a landing-page layout for what should be a tool. v2 is built from what the reference products actually do, measured from their live CSS on 2 December 2026.

## What the references actually use

| Product | Font | Canvas | Surfaces and lines | Text | Accent | Notable |
|---|---|---|---|---|---|---|
| **Axiom** (axiom.trade) | Geist Variable | `#06070b` | Cards ~12px radius, borders around 6% white | `#fcfcfc`; nav `#c8c9d1` at 14px/500, −0.21px | `#526fff` | Hero at 76px/500, −2.66px. Pill buttons, blue fill with dark text. |
| **Fomo** (fomo.family) | Aeonik (paid) | `#060510` | Input `#12111a`, 8px radius; lines `rgba(203,208,235,0.10)` (blue-tinted) | `#f7f7f7`; muted `#9899a3`; **body at 500 weight** | `#516af6` | 14px/500 tables, logo + name/ticker cells on two lines, sortable headers. Stat chips in the header. Price at 36px/500. The chart line takes the direction's color. Text tabs with an underline. Search sits in the section header. |
| **Liquid** (liquid.trade) | Saans (paid) | `#0a0a0a` | Chart panel at 24px radius, `rgba(255,255,255,0.055)` border | `#fafafa`; label `#a1a1aa` at 14/500, value 20/600 | White pill, plus a teal-green up color | Market tables split editorially, with a title and description on the left and the table on the right. Stats strips with hairlines above and below. Odometer-style price digits. |
| **Robinhood** | Capsule Sans (proprietary) | white / dark | Section title, then a full-width rule | Label above value in a 4-column grid | **The accent follows the day's direction** (green up, orange-red down) | A plain-language "Snapshot" paragraph in **regular sans body text**. Range tabs are text with an underline. |
| **CoinMarketCap** | Inter | `#0d1421` | Stats rail in a bordered card with label/value rows | | `#3861fb` | **Three columns**: identity and stats rail, chart in the center, live feed on the right. "Why is BONK's price down today?" sits right under the price. Top-bar search with a `/` key hint. |
| **CoinGecko** | Inter | white / dark | Left rail of stats rows with hairline dividers | | green | Left rail for identity, price, 24h range bar and stats; right side has tabs and the chart. An incident banner (treasury drained) sits above the chart. |
| **Hyperliquid** | (system) | `#0f1a1f` | Flush panels separated by 1px gaps, no cards | | teal | Stats strip under the market name, with a tabbed bottom panel for positions and history. |

**Where they agree:**
- A blue-black canvas (`#06070b` to `#0d1421`), not neutral grey.
- Cool, blue-tinted greys for muted text and lines.
- One periwinkle or royal-blue accent (`#516af6`, `#526fff`, `#3861fb`).
- Medium weight (500) as the working weight.
- Tight negative letter-spacing on large numbers.
- Logo + name/ticker table cells.
- Stats as label-over-value pairs.
- Text tabs with an underline indicator.
- Search in the top bar with a keyboard hint, not a giant hero input.

## What reads as AI-made (and v1 did most of these)
- A centered hero with a big rounded search box and a pill submit button.
- A serif or italic serif headline for flavor.
- A neutral `#0a0a0a` page with grey text and no accent.
- A generic "How it works" row of three steps.
- Tags and badges on everything.
- Every section built the same way (label, sentence, content) with the same spacing.
- No real grid; everything centered or full-width.
- Friendly narration copy in place of data.

## v3 system (current)

The founder rejected v2 as "too basic" and asked for an original palette. The changes:

- **Palette: graphite and gold.** It's ours, not Fomo's or Axiom's blue.

  | Role | Value |
  |---|---|
  | Canvas | `#0b0b0c` |
  | Panel | `#121214`, with a lit 4.5% top edge and a faint vertical falloff |
  | Raised | `#1a1a1d` |
  | Lines | white at 7% and 13% |
  | Text | `#f4f2ee`, `#aaa69f`, `#7e7a73` |
  | **Accent: muted gold `#e3ad4b`** | Used only for selection, active tabs, the single primary action and brand touches. It nods to the amber finance terminal. |
  | Up | `#3ecf8e` |
  | Down | `#ff5f5a` |
  | Caution | orange `#f2913d`, so it never competes with the gold |

  Catalyst colors: liquidity sky, wallet flow rose, attention lavender, risk red, market steel.
- **Type:**
  - Mona Sans for words, at 500 by default and 600 for titles.
  - **Martian Mono, condensed to 87.5% width, for every number** (the `tnum` utility). It gives crisp terminal numerals with real character.
  - 13px is the smallest text anywhere.
- **Less prose, more visuals.** Every module answers with a number plus a visual, built from `components/ui/viz.tsx`: Sparkline, SplitBar, RangeBar, DivergingBar, Meter, Delta. Jargon is explained by `<Term>` hover definitions (Hyperliquid's dotted-underline pattern) instead of paragraphs. The Simple/Pro switch is gone.
- **Token page:**
  - Header: identity, price, 5m/1h/6h/24h moves, a 24h range bar, and a stat strip with hover definitions.
  - **Pulse modules:** buy/sell pressure, trade impact, whale flow.
  - The "What happened" summary, then the chart with catalyst labels and support, resistance and holder break-even lines, then tabs for large trades, top holders and trading zones.
  - Rail: the "Why it moved" feed, Attention, Risk, Holders.
- **Home is an information hub:**
  - A market strip: SOL, fear and greed, crypto market cap, breadth, launches, most searched.
  - Highlight cards.
  - A richer trending table with a 24h path sparkline and buyer/seller split.
  - New launches.
  - Attention: most searched on CoinGecko, plus attention-vs-price signals.
  - Narratives and news.
- **Honesty:** every attention metric is labelled by its source. CoinGecko search trends are never presented as X mentions, since X data would need the X API.

The v2 notes below are kept for reference.

## v2 system (superseded)


**Type.** Geist only, no serif anywhere.
- Working weight is 500; paragraphs use 400.
- Scale:
  - 13: column headers, labels
  - 14: table cells, buttons, nav
  - 15: body
  - 18: secondary values
  - 22: stat values
  - 28: section titles
  - 40: price
  - 64: home headline
- Letter-spacing: −0.02em at 18px and up, −0.035em at 40px and up.
- Tabular numerals everywhere numbers appear. Geist Mono only for addresses.

**Color.**

| Role | Value |
|---|---|
| Canvas | `#07080c` |
| Panel | `#0d0f15` |
| Panel hover / input | `#141720` |
| Lines | `rgba(203,208,235,0.08)`, strong `0.14` |
| Text | `#f5f6f8` |
| Text secondary | `#a4a8b8` |
| Text tertiary | `#7c8194` |
| **Accent** | `#5b6cff` |
| Up | `#3fc68c` |
| Down | `#f2665c` |
| Warn | `#f0b44c` |

Catalyst types: liquidity sky `#5fb3f9`, wallet flow amber `#f0b44c`, attention lavender `#b197fc`, risk coral `#f2665c`, market slate `#8b93a7`.

**Shape.**
- Panels: 14px radius, 1px line border, panel fill.
- Inputs and segmented controls: 8px radius.
- Buttons: pill. Primary uses the accent fill with near-black text (Axiom). Secondary is outlined.
- No shadows and no glows.

**Layout.**
- Top bar, 56px tall: wordmark, then Markets and Wallets, then a command search with a `/` hint and live results showing logo, market cap and 24h. On the right sits the Simple/Pro switch.
- Token page at 1280px and up has three columns:
  - **Left rail (320px):** identity, a 40px price, a change line colored by direction, key stats as label/value rows, and the risk summary.
  - **Center:**
    - the **Before you trade** strip (size, levels, flow, risk);
    - the chart panel, with catalyst chips and key-level lines;
    - the Read, as plain sans body text in the Robinhood "Snapshot" style;
    - tabs for Large trades, Holders and Trading zones.
  - **Right (360px):** the live **Why it moved** feed.
- Two columns at 1024px. Stacked on phones, with Story/Risk/Holders tabs and a sticky action bar.

**Simple / Pro.** Simple mode, the default, shows a one-line "what this means" under each number. Pro mode hides those lines and tightens spacing. The choice is stored locally.
