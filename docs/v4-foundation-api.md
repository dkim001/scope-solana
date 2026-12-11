# Tell v4 foundation API (for page engineers)

What exists in the foundation right now, checked against the code on 2026-12-02. The design spec (`docs/design-v4.md`) is still the source of truth for *how pages should look*; this file is the source of truth for *what you can import and which classes exist*. Deviations from spec 11.2 are marked **Deviation**.

Hard rules that the foundation already enforces and you must keep: nothing under 13px, no dots/bullets/"·", no dashed or dotted lines, no circles, no glow, no serif, no generic icons, no placeholder text ("n/a", "--"). Honest failure states stay worded ("Didn't load", "Not checked"). A missing value renders nothing.

---

## 1. Tokens (`src/app/globals.css`, `@theme static`)

Every token is emitted as a CSS variable (`static`), so `var(--color-…)` works in inline styles even if no utility uses it.

| Group | Tokens | Utilities |
|---|---|---|
| Surfaces | `bg #09090a`, `pane #111113` (aliases `panel`, `surface`), `raised #17171a`, `well #0c0c0e`, `hover #1c1c20`, `press #222226` | `bg-pane`, `bg-raised`, `bg-well`, `bg-hover`… |
| Lines (1px, solid) | `line-faint`, `line`, `line-strong`, `line-hot` | `border-line`, `shadow-[inset_0_-1px_0_var(--color-line)]` |
| Ink | `ink-hi` (one hero figure per page), `ink`, `ink-2`, `ink-3` (smallest text colour), `ink-4` (**never text**: ticks, tracks) | `text-ink`, `text-ink-3`… |
| Gold | `accent`, `accent-hi` (alias `accent-soft`), `accent-ink`, `accent-line` | at most 3 gold elements per viewport |
| Semantic | `up #3dbf7f`, `down #ec5b56`, `warn #f2873b` | `text-up`… |
| Catalyst | `cat-liquidity`, `cat-flow`, `cat-attention`, `cat-risk`, `cat-market` | rings and text only |
| Fonts | `--font-sans` (SF Pro, Inter fallback), `--font-num` (Archivo, the single switch for the number face), `--font-mono` (Geist Mono: addresses, keycaps, clock, index numerals; never prices) | `font-sans`, `font-mono` |
| Word scale | `label 13/18`, `cell 14/20`, `body 15/22`, `lead 17/24`, `tab 18/24`, `title 22/28`, `heading 28/32`, `display 40/44`, `hero 48/52`, each with letter-spacing | `text-label` … `text-hero` |
| Radius | `xs 3`, `sm 6`, `md 8`, `ctl 10`, `lg 14` (every tile), `xl 18` (palette), `pill` (v3 alias, unused) | `rounded-lg` is **14px**, `rounded-ctl` is 10px |
| Shadows | `float`, `modal` (neutral black only) | `shadow-float`, `shadow-modal` |
| Easing | `ease-std`, `ease-out`, `ease-highlight`, `ease-strong`, `ease-nav`, `ease-out-quart` (v3) | `ease-highlight`… |

`:root` (not utilities): materials `--mat-pane`, `--mat-instrument`, `--mat-frame` (via `--frame-line`), `--mat-well`; rings `--ring-selected`, `--ring-focus`; durations `--dur-hover 100` `--dur-fast 150` `--dur-fade 160` `--dur-row 180` `--dur-state 240` `--dur-move 320` `--dur-roll 360` `--dur-wipe 520` `--dur-enter 600` `--dur-flash 900`; `--spring-snappy` + `--spring-snappy-dur`; desk metrics `--row-h 52`, `--deck-h 116`, `--idbar-h 88` (48/96/80 at 1024px+ wide and 859px or less tall). `@property --p` (number 0..1) is registered for fills. A `prefers-contrast: more` set brightens up/down/ink-3/lines.

Base layer: body is 15/22 sans ink on bg, with 36px bottom padding at 1024px+ (room for the status bar). `:focus-visible` draws `--ring-focus`. `kbd` is styled globally (22px keycap, mono 13).

## 2. CSS classes and utilities

`@utility` classes accept Tailwind variants (`md:tile`, `hover:…`). Others live in `@layer components`.

**Numbers**
- `num` (alias `tnum`): Archivo, tabular + lining, weight 500. Always pair with a size:
- `num-13` `num-14` `num-15` `num-17` (width 102%) `num-22` (104%) `num-32` `num-40` `num-48` (106%, weight 600).
- `fig-unit` (K/M/B/T, `max(13px, .62em)` ink-2), `fig-frac` (dimmed `.32`), `fig-lead` (dimmed `$0.0`), `zsub` (the zero-count `<sub>`, `max(13px,.72em)`, drops about 8px below the baseline at 40px, so leave room under a hero Price).
- v3 compat: `.tnum.text-display/hero/heading` get weight 600 and 106%; `.tnum.text-title` 104%.

**Surfaces**
- `tile` (T1 pane), `tile-hero` (T2 instrument), `tile-flush` (T3, flex column, clips), `tile-frame` (T4 black-glass hairline, transparent), `well` (T5, radius 8), `panel` (v3 alias of T1). Hover, `aria-selected`/`aria-current="true"` and focus states are built into tile/tile-hero for `a`, `button` and `[data-interactive]`.
- `glass` (functional layer only: palette, tooltips, dropdowns; falls back to solid with reduced transparency).
- `cell-grid` (collapsed hairline grid; children get 14/16/12 padding and right+bottom hairlines).
- `pane-head` (48px min, bottom hairline) with `pane-title` (`.sub` ink-3, `.count` num), `.verdict` (13px ink-2 line), `.tools` (pushed right).
- `pane-body` (flex 1; scrolls inside `.desk-locked`).
- `rail` with `> section > header h3 (span)` sticky 48px heads; scrolls inside `.desk-locked`.
- `tcard` (New pools card per 0.1: 40px `.media`, `.name`, `.ticker`, `.meta` (`.addr` mono), `.facts` as one num-13 line, `.right` column). Min height 76.

**Desk**
- `desk` (12px padding, 8px gap grid); `desk-locked` (fills `100dvh - 52 - 36` at 1024px+ and 720px+ tall, else scrolls).
- `hub-desk` (12 columns; children `.deck`, `.markets` span 7, `.board-pane` span 5; `.markets .col-liq/.col-spark` hide under 1280; column stack under 1024).
- `token-ws` (300 / fluid / 360; `.identity`, `.feed`, `.main` with `[data-expanded="true"]`; `.pair-holders`/`.pair-top10` and `.feed` hide under 1400; block under 1024).

**Tables**
- `gtable` with `--cols` (grid-template-columns). `.gt-head` (sticky 36px; `[aria-sort]` brighter; `.sort` mono glyph), `.gt-row` (min-height `--row-h`; `aria-selected` gold keyline; depth fill via `--p` 0..1 and optional `--tone` on the row), `.p` (primary num 14 ink), `.s` (secondary num 13 ink-3), `.dim`, `.sorted` (tinted column), `.compact` (44px rows), `.idx` (mono index).
- Every cell except the first is right-aligned: give a left-aligned Token column `text-left` if it is not first.

**Stats**
- `kstat` (`dl`: `dt` label, `dd` value, `dd.viz`, `dd.sub`, `dd[data-tone=up|down|warn]`).
- `pair` (`dt`, `dd[data-tone=warn|down]`, `.line2`, `.viz` 96×14).
- `tk` (`b[data-tone]`, `span` label, `.bar > i` with `--p`).

**Controls**
- `seg` (`.sm`, `.primary`; `--n` and `--i` drive the CSS thumb `.thumb`).
- `win` (4-cell window strip; `button[aria-pressed]`, `.k` mono label, `.v` value; disabled at .45).
- `tabs-cat` (18px) and `tabs-detail` (14px), `button[aria-selected]`, `.count`; `tab-underline` (uses `--x`, `--w`). Both scroll horizontally without a scrollbar.
- `preset` (32px toggle, `[aria-pressed="true"]` raised with gold ring, `.count`).

**Chips and checks**
- `fact` (outlined; `b[data-tone=warn|down]`), `wchip` (`.gold` for "Trending #N" only; `[data-tone=up|down|warn|ink]`; `> img` 16px), `check` (`[data-level=danger|caution]` keyline; `.t`, `.v`, `.why`).

**Buttons and links**
- `btn` (`.sm`), `btn-primary` (ink), `btn-gold` (the one Share button), `btn-quiet`.
- `lnk` (ink-2 to ink), `go` (mono glyph after a link; nudges on `.lnk:hover`; also works standalone), `txt-btn` (13px quiet text action; `[data-done="true"]` turns ink).

**Data marks**
- `meter` (track; `> i` fill via `--p` and `--fill`; `> i[data-tiny]` 2px rect), `dist-labels`.

**Board**
- `board` (auto-fill grid), `btile` (`.l` 3×2, `.m` 2×2, `.s` 2×1, `.xs`; background from `--f-24h`, or `--f-1h` when `html[data-w="1h"]`; `.sym`, `.chg`; stagger via `--i`), `board-readout`.

**Chrome**
- `topbar` (`[data-stuck="true"]` glass + scroll-edge fade), `.topbar nav`, `.topbar .right`, `wordmark` + `.slash`, `navlink` (`aria-current="page"` underline; focus ring wins over it), `search-trigger` (`.long`/`.short` swap under 640), `sol-readout` (hook class; hidden under 768).
- `statusbar` (fixed, 1024px+ only), `sb-item` (`.v` num ink-2), `sb-sep` (1px hairline, never a dot), `sb-clock`, `sb-push`, `sb-hint`, `sb-p1` (hides under 1152), `sb-p2` (under 1280), `sb-p3` (under 1440).
- `palette-scrim`, `palette` (with `.glass`; `.scopes`, `.list`, `.group`, `.row[aria-selected]`, `.preview`, `footer`).
- `band-head` (sticky at 52px; `.idx`, `h2 .sub`, `.aside`).

**Motion**
- `disclosure[data-open]` (grid-rows), `row-in`, `wipe`, `flash-up` / `flash-down` (+ `flash-2` alternate), `roll` (see Roll), `[data-enter]` with `--i` (runs only once `html.ready` is set by MarkReady), `[data-win]` lens variants (section 6).
- Reduced motion turns every animation and transition off.

**Kept from v3**: `hairline-b`, `hairline-t`, `scrollbar-none`, `skeleton` (#141416 to #1b1b1e), `rise`, `tight`, `tighter`, `radius-pill`, `ease-out-quart`, the `text-*` sizes.

## 3. `src/lib/theme.ts`

For canvas and SVG attributes only (HTML should use CSS vars).
- `COLORS` (`bg pane raised well hover inkHi ink ink2 ink3 ink4 accent up down warn`, `cat.{liquidity,flow,attention,risk,market}`, `ramp[4]` brightest first).
- `CHART` (Lightweight Charts colours: up/down, areas, volume, text, grid, crosshair, label bg, ref, level, separator).
- `HEAT_STEPS`, `HEAT_MIX`, `heatFill(change, "1h" | "24h")`: returns a CSS colour string (`color-mix` on `--color-pane`); null gives plain pane.

## 4. Components

### `@/components/ui/primitives` (server-safe, no hooks)

| Export | Props | Notes |
|---|---|---|
| `Section` | `{ title, verdict?, aside?, children?, className?, id?, flush?, variant?: "pane"\|"hero"\|"frame", count?: number }` | A tile with a `pane-head`. Children get `p-4` unless `flush`. `aside` renders in `.tools`. |
| `Stat` | `{ label: string, value, sub?, tone?: "up"\|"down"\|"warn", className? }` | `kstat`, value num-22. |
| `KeyStat` | `{ label, value, viz?, sub?, tone?, lead?, className? }` | `lead` makes the value num-32. |
| `Pair` | `{ label, value, line2?, viz?, tone?: "warn"\|"down", className? }` | Identity bar pair, value num-17. |
| `TokenAvatar` | `{ src?, symbol, size?=40, className?, graduation?, completed?, eager?=false }` | Plain rounded square, radius `round(size × 0.24)`, monogram fallback. **Deviation (spec 0.1):** `graduation`/`completed` draw nothing. Show bonding as `<WordChip>Bonding 93% <Meter …/></WordChip>`. `eager` is an addition for first-viewport avatars. |
| `Tag` | `{ children, tone?: "up"\|"down"\|"warn"\|"neutral"\|"info", className? }` | Deprecated neutral `wchip`; tone colours the text (info gives ink). |
| `FactChip` | `{ label: string, value, tone?: "warn"\|"down", className? }` | `fact`. |
| `WordChip` | `{ children, gold?, logo?: string\|null, className? }` | `wchip`; `gold` only for "Trending #N". |
| `SafetyCheck` | `{ title: string, value?, level: "danger"\|"caution"\|"ok", why?, className? }` | `check`. |
| `Segmented<T>` | `{ options: {value: T, label: string}[], value, onChange, size?: "sm"\|"md", className?, primary?, label? }` | `seg`, `role="group"`, `aria-pressed`. Needs a client parent (takes a handler). `primary`: at most one per screen. |
| `Kbd` | `{ children, className? }` | `<kbd>`. Hide keycaps below 1024 (`max-lg:hidden`). |
| `Coverage` | `{ children }` | "How this is measured" `<details>` with `txt-btn` summary. |
| `ExternalLink` | `{ href, children, className?, arrow?=true }` | `lnk` + mono `↗` in `.go`, new tab. |
| `ShareBar` | `{ segments: {value, color?, label}[], height?=10, labels?=false }` | DistributionBar look, no merging. |
| `DistBar` | `{ segments: DistSegment[], height?=12, labels?=true, merge?=true, className?, ariaLabel? }` | Shared renderer (addition). `type DistSegment = { label: string; value: number; color?: string; display?: ReactNode }`. |
| `Tile` | `{ variant?: "pane"\|"hero"\|"flush"\|"frame", as?: "section"\|"div"\|"article"\|"a", href?, className?, children?, id?, style?, title?, role?, tabIndex?, aria-*, data-* }` | `as="a"` with `href` renders `next/link`. |
| `PaneHead` | `{ title, sub?, count?: number, tools?, className?, as?: "h2"\|"h3" }` | Two-tone title. `as` is an addition. |
| `Well` | `{ className?, children?, style? }` | T5. |
| `CellGrid` | `{ cols: 2..6, mobileCols?: 1\|2 (default 2), className?, children? }` | `cols` applies from 640px, `mobileCols` below. |
| `BandHead` | `{ index: string, title: string, sub?: string, aside?, id?, className? }` | Hub bands 01, 02. |
| `StatusItem` | `{ label: string, children, priority?: 1\|2\|3, className? }` | `sb-item` with `sb-p{n}`; value in `.v`. |

### `@/components/ui/figure` (server-safe)

`type FigureSize = 13 | 14 | 15 | 17 | 22 | 32 | 40 | 48` (maps to `num-N`). Every component renders nothing for null/NaN, and figures carry an `aria-label` with the full value (`role="img"`).
- `Figure({ value, size, hero?, className? })`: compact USD (`$187.6M`); the unit is `fig-unit` when `hero` or `size >= 22`. `hero` also sets `text-ink-hi`.
- `Money({ value, size, hero?, cents?=true, className? })`: full USD; fraction dimmed on hero. `cents` is an addition.
- `Price({ v, sig?=4, size?=14, hero?, className? })`: below $0.001 writes `$0.0<sub>5</sub>2128`; otherwise `fmtPrice`.
- `Signed({ value, digits?=1, suffix?, kind?: "pct"\|"usd"\|"compact" = "pct", colored?=true, className? })`: U+2212 minus; zero after rounding is `0.0%` in ink-3 (never green). `kind` and `colored` are additions (`usd` gives `−$1,432`, `compact` gives `+$212K`).
- Helpers: `fmtCompactUsd(v)` (`""` when not finite), `fmtAxisPrice(v, "mc"|"price")`, `priceParts(v, sig?)` returning `{lead, zeros, digits} | null`, `compactParts(v)` returning `{sign, num, unit}`, `MINUS`.

### `@/components/ui/controls` (`"use client"`)

- `CategoryTabs<T>({ tabs: TabSpec<T>[], value, onChange, variant?: "cat"\|"detail", className?, label? })`: `role="tablist"`, measured underline (no animation on first placement), `count === 0` tabs dropped, Arrow/Home/End keys. `type TabSpec<T> = { id: T; label: ReactNode; count?: number | null }`. You choose the default tab (first one with data).
- `Toggle({ pressed, onChange(pressed), children, count?, title?, className? })`: `.preset`.
- `Disclosure({ summary, openSummary?, defaultOpen?, children, className?, buttonClassName?="txt-btn" })`: grid-rows; closed content is `inert`.
- `Roll({ text, className?, ariaLabel?, dim?: "unit"\|"frac" })`: hero figures only. Pass the num classes in `className`. Plain on first render; rolls only when `text` changes at the same length.
- `useChangeFlash(value: number | null): string`: returns `"flash-up"`, `"flash-down"` (+ `" flash-2"`) or `""`; never on first render.
- `CopyButton({ value, label?="Copy", className? })`: `txt-btn`, reads "Copied" for 1.2s.
- `useHotkeys(map, enabled?=true)`: keys are `e.key` (single characters lowercased) plus `"mod+k"`; ignores fields and Alt/Shift; calls `preventDefault` on a match.
- `WindowCells({ cells: { w: Window; value: number | null }[], className? })`: the `.win` strip wired to `useLens()`; null cells are disabled.
- `useReducedMotion(): boolean` (addition).

### `@/components/ui/viz` (server-safe)

- `Tone`, `toneOf(v)`, `TimedPoint = { hoursAgo, price }`, `pathFromChanges(price, ch)` (unchanged).
- `Sparkline({ points: number[] | TimedPoint[], hoursAgo?, domainHours?, minPoints?=2, gapHours?=2, tone?, width?=96, height?=28, fluid?, className?, empty?, baseline? })`: no baseline, no endpoint mark; time gaps break the path; under 6 points draws a line only. `baseline` is ignored.
- `SplitBar({ left, right, height?=6, className?, leftColor?, rightColor? })`: null side draws nothing; both 0 draws a faint track.
- `RangeBar({ low, high, value, className? })`, `DivergingBar({ value, max, className? })`.
- `Meter({ value, max, color?, tone?: "up"\|"down"\|"warn"\|"accent"\|"ink"\|"muted", className?, height?=6 })`: default fill ink-2; `color` wins over `tone`. Use `height={4}` in pairs and chips, `tone="accent"` for bonding at 90%+.
- `Delta({ value, digits?, className?, suffix? })`: renders `Signed`. **Deviation from v3:** null now renders nothing (was "n/a").
- `Term({ children, tip, className?, align?: "left"\|"right"\|"center", side?: "top"\|"bottom", underline?=true })`: solid underline, glass tip (250ms hover delay, instant on focus/tap).
- `DistributionBar({ segments: DistSegment[], height?=12, labels?=true, merge?=true, className?, ariaLabel? })`.
- `TickRuler({ values: (number|null)[], labels?: string[], size?: "md"\|"lg", className? })`: not rendered under 12 known hours.
- `StrokeField({ items: { change, volume }[], width, height, className? })`.
- `ZoneMeter({ value, zoneKey?, width?=180, height?=10, className? })`: `zoneKey` is CoinGecko's key (`extreme_fear`, `fear`, `neutral`, `greed`, `extreme_greed`); the active zone comes from the key, never the value. Status bar size: `width={48} height={4}`.

### Site chrome (`@/components/site/*`)

- `topbar.tsx` (server): `TopBar({ active?: "markets"\|"wallets", sol?=true })`, `AppFooter()`. Pass `sol={false}` on the hub. TopBar returns a fragment (header + a zero-height sentinel), so don't put it in a grid that counts children.
- `command.tsx` (client): `CommandBar({ className? })` (the top-bar trigger + palette; already inside TopBar), `CommandInline({ autoFocus? })` (44px well input for `/w` and not-found), `useModKey(): "⌘" | "Ctrl"`.
- `statusbar.tsx` (client): `StatusBar({ left?, updatedAt?: number|null (ms), lensKeys?: "1–4"\|"1–2"\|null })`. `left` is wrapped in Suspense for you. `lensKeys` uses an EN DASH.
  - Token page: `<StatusBar left={<MarketStatusItems/>} updatedAt={r.generatedAt} lensKeys="1–4" />`
  - Wallet page: same with `lensKeys={null}`.
  - Hub: `left` = a fragment of `<span className="sb-item">…</span>` stamps with `<span aria-hidden className="sb-sep sb-p2" />` separators (put the priority of the item that follows on its separator), `lensKeys="1–2"`.
- `market-context.tsx` (server, `server-only`): `SolReadout()` (inside TopBar already), `MarketStatusItems()` (Fear and greed with a 48×4 ZoneMeter, Crypto market cap `sb-p1`, BTC dominance `sb-p2`). Both render nothing on failure.
- `ticker.tsx` (client): `useNow(periodMs?=1000)` (0 on the server), `UtcClock({ className? })`, `UpdatedAgo({ at, className? })`, `agoLabel(ms)`.
- `refresher.tsx` (client): `Refresher({ everyMs?=60000 })`, `MarkReady()`, `StuckSentinel()` (used by TopBar). **Pages mount these themselves:** `<Suspense><Refresher/><MarkReady/></Suspense>`.
- `lens.tsx` (client): `type Window = "5m"|"1h"|"6h"|"24h"`, `WINDOW_LABEL`, `LensProvider({ windows, defaultWindow?="24h", children })`, `useLens()` returning `{ w, setW, windows }` (24h and a no-op outside a provider), `LensControl({ primary?, className? })` (nothing with fewer than 2 windows). Keys 1..n switch windows. The state is `data-w` on `<html>`, synced to `?w=` and localStorage `tell:lens`.

## 5. Page skeleton

```tsx
<>
  <TopBar active="markets" sol={false} />
  <main className="desk hub-desk desk-locked">…</main>
  <AppFooter />
  <StatusBar left={…} updatedAt={…} lensKeys="1–2" />
  <Suspense><Refresher /><MarkReady /></Suspense>
</>
```
Wrap a lens page's client islands in `<Suspense><LensProvider windows={["1h","24h"]}>…</LensProvider></Suspense>`. Server data still comes from the existing `"use cache"` loaders; await params inside Suspense; no `Date.now()` in server render outside the existing `io()` pattern.

## 6. Window lens (7.3)

Render every variant on the server and tag it: `<span data-win="1h">…</span><span data-win="24h">…</span>` (a node can list several: `data-win="5m 1h"`). CSS shows only the variant matching `html[data-w]`, and 24h before the lens mounts. These rules sit in the utilities layer, so they beat `flex`/`inline-flex` on the same node. Variants fade in on a lens switch only, never on first paint. The Board uses `--f-24h` / `--f-1h` on each `.btile` instead.

## 7. Deviations from spec 11.2, in one place

1. `TokenAvatar` draws no frame (0.1). `graduation` and `completed` are accepted and ignored.
2. `.tcard` follows 0.1: 40px media, at most two text rows, `.facts` is a num-13 text line, not chips.
3. Additions that keep the spec signatures: `Signed.kind`/`colored`, `Money.cents`, `TokenAvatar.eager`, `PaneHead.as`, `DistBar` + `DistSegment.display`, `Meter.tone` values `accent|ink|muted`, `TickRuler` accepting nulls, `ZoneMeter.zoneKey` optional, `useReducedMotion`, `useModKey`, `agoLabel`, `StuckSentinel`, `compactParts`, `MINUS`, `WINDOW_LABEL`, `Disclosure.className/buttonClassName`, `CopyButton.className`.
4. Lens display rules and the v3 `.tnum.text-*` hero compat live in `@layer utilities` (not base) so they win over plain utilities. Tile hover/selected/focus states are nested inside the tile utilities for the same reason.
5. The SOL readout hides below 768px (spec says 640): between 640 and 767 the row overflows.
6. Palette: the scope tabs span the list column only (`.scopes` is column 1, `.preview` is column 2 across rows 2 and 3), because the spec's `grid-column: 1/-1` on `.scopes` overlapped the preview. Below 1024px the palette footer hides and the rows become `56px 44px 1fr`. Scope tabs mark the active tab with an inset 2px ink shadow, not a measured `.tab-underline`.
7. `Term` tips also open on `:focus` (not only `:focus-visible`), so a tap opens them on touch.
8. `Delta(null)` renders nothing (was "n/a").
9. `--font-serif` is defined as a sans guard (spec 2.1), so `rg "font-serif"` matches that one line in globals.css. That match is expected; never use the `font-serif` utility.

## 8. QA you can run on your page

- In the browser, this must return `[]`: `[...document.querySelectorAll('body *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13)`
- The section 10 `rg` checks in `docs/design-v4.md`, limited to your files.
- Streamed Suspense content may stay in hidden `S:` divs while the browser pane is backgrounded. Check with curl or `get_page_text` instead.
