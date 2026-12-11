"use client";

import clsx from "clsx";
import Link from "next/link";
import { Suspense, use, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Sheet, useIsPhone } from "@/components/site/sheet";
import { fmtCompactUsd, Price, Signed } from "@/components/ui/figure";
import { MiniCandles, type Candle } from "@/components/ui/mini-candles";
import { Segmented } from "@/components/ui/primitives";
import { Term } from "@/components/ui/viz";
import { loadTrendDepth } from "./trending-actions";

/**
 * The rebuilt Solana trending table (v5, sophistication.md 4): one line per
 * row, real 24h hourly candles, quiet controls on one row with the title, and
 * at most one quiet item at the end of a row (a screening signal in plain grey
 * text, or the faces of the KOLs who bought). Four windows (5m, 1h, 6h, 24h:
 * GeckoTerminal's own trending lists; 5m and 6h only with a key). Columns are
 * the viewer's choice (Columns menu) and each list remembers its sort; both
 * are kept in this browser only. Tokens with a strong screening signal are
 * hidden by default and counted ("4 hidden by screening"), with a Show control.
 *
 * Every figure comes from the server: the first render carries candles and
 * screening for the default view; rows another tab or window brings into view
 * get theirs from the loadTrendDepth server function (the same cached reads).
 * One read runs at a time: the rows on screen first, then, after the first
 * paint, the first rows of the other windows, so a switch rarely waits. KOL
 * faces stream in from a promise, so the table never waits for the wallet sweep.
 */

export type TrendWin = "5m" | "1h" | "6h" | "24h";
type Stats = { change: number | null; volume: number | null; buyers: number | null; buys: number; traders: number | null };

export type TrendSignal = { label: string; detail: string; strength: "strong" | "weak" };

/** The part of a row that needs per-pool calls (candles, token info) and the screening that reads them. */
export type TrendDepth = {
  candles: Candle[];
  /** "not-loaded": not requested yet; the table asks for it when the row comes into view */
  candleStatus: "ok" | "unavailable" | "not-loaded";
  screen: { level: "clear" | "caution" | "likely-rug"; signals: TrendSignal[]; unchecked: string[] };
  /** The logo from GeckoTerminal token info, for rows whose list entry had none */
  infoImage?: string | null;
};

/** One tracked KOL wallet, with the face to draw (null: initials). */
export type TrendKol = { name: string; avatar: string | null; initials: string };

/** Tracked KOL wallets that bought each mint in the last 24h. */
export type TrendKols = { status: "ok" | "needs-key" | "unavailable"; byMint: Record<string, TrendKol[]> };

export type TrendRow = TrendDepth & {
  pool: string;
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  venue: string;
  launchpad: "Pump.fun" | "LetsBonk" | null;
  priceUsd: number | null;
  cap: number | null;
  capKind: "MC" | "FDV";
  liquidity: number | null;
  ageHours: number | null;
  w: Record<TrendWin, Stats>;
  rank: Record<TrendWin, number | null>;
  /** Passes the bar for the Gainers and Most bought lists */
  bar: boolean;
};

export type TrendMeta = {
  asOf: number;
  /** Each window's trending list: loaded, failed, or not read (keyless skips 5m and 6h) */
  lists: Record<TrendWin, "ok" | "unavailable" | "not-read">;
  method: string;
  bar: { liquidity: number; volume24h: number };
  kolSource: string;
  /** Whether token info (holders, GT score, authorities) was read */
  tokenInfo: boolean;
  message: string | null;
};

type Tab = "trending" | "gainers" | "bought";
type ColKey = "price" | "change" | "chart" | "cap" | "volume" | "liquidity" | "traders" | "age";
type SortKey = Exclude<ColKey, "chart"> | "buyers";
type Sort = { key: SortKey; dir: "desc" | "asc" } | null;
type Liq = 0 | 10_000 | 50_000 | 250_000;
type Pad = "any" | "Pump.fun" | "LetsBonk" | "other";
type Bp = "md" | "lg" | "xl" | "wide";

const SHOWN = 20;
/** Rows per loadTrendDepth call (its own cap). */
const BATCH = 24;
const WINS: TrendWin[] = ["5m", "1h", "6h", "24h"];
const WIN_HOURS: Record<TrendWin, number> = { "5m": 5 / 60, "1h": 1, "6h": 6, "24h": 24 };

const TABS: { id: Tab; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "gainers", label: "Gainers" },
  { id: "bought", label: "Most bought" },
];

/* ---------- Columns: the viewer's choice, fitted to the width ---------- */

/** Column order, which is also the priority when the width can't hold them all. */
const COLUMNS: { key: ColKey; label: string }[] = [
  { key: "price", label: "Price" },
  { key: "change", label: "Change" },
  { key: "chart", label: "24h chart" },
  { key: "cap", label: "Market cap" },
  { key: "volume", label: "Volume" },
  { key: "liquidity", label: "Liquidity" },
  { key: "traders", label: "Traders" },
  { key: "age", label: "Age" },
];
const COL_KEYS = COLUMNS.map((c) => c.key);
const DEFAULT_COLS: ColKey[] = ["price", "change", "chart", "cap", "volume"];

const BPS: Bp[] = ["md", "lg", "xl", "wide"];
/**
 * Minimum track per column at each breakpoint (cell padding included). The
 * budget is the frame's content width there minus the token column's minimum
 * and the end column: 768px leaves 372px, 1024px 564px, 1280px 788px and
 * 1440px 868px. Columns are kept in order while they fit; the chart needs lg.
 */
const MINW: Record<Bp, Record<ColKey, number>> = {
  md: { price: 92, change: 76, chart: Infinity, cap: 92, volume: 92, liquidity: 92, traders: 84, age: 64 },
  lg: { price: 100, change: 80, chart: 152, cap: 100, volume: 100, liquidity: 100, traders: 88, age: 64 },
  xl: { price: 112, change: 88, chart: 168, cap: 108, volume: 108, liquidity: 108, traders: 96, age: 64 },
  wide: { price: 112, change: 88, chart: 168, cap: 108, volume: 108, liquidity: 108, traders: 96, age: 64 },
};
const BUDGET: Record<Bp, number> = { md: 372, lg: 564, xl: 788, wide: 868 };
const TOKEN_TRACK: Record<Bp, string> = { md: "minmax(0,2.2fr)", lg: "minmax(0,2.2fr)", xl: "minmax(0,2.4fr)", wide: "minmax(0,2.4fr)" };
const END_TRACK: Record<Bp, string> = { md: "minmax(128px,1.1fr)", lg: "minmax(140px,1.1fr)", xl: "minmax(152px,1.1fr)", wide: "minmax(152px,1.1fr)" };
const GROW: Record<ColKey, string> = { price: "1fr", change: "0.8fr", chart: "", cap: "1fr", volume: "1fr", liquidity: "1fr", traders: "0.9fr", age: "0.6fr" };
/** Phones: one track; each row is a two-line card (PhoneCard), not grid cells. */
const PHONE_TRACKS = "minmax(0,1fr)";
/** Phones: the card's second line holds at most this many of the enabled columns (the chart counts as one). */
const PHONE_STATS = 3;
const PHONE_COLS: ColKey[] = ["chart", "cap", "volume", "liquidity", "traders", "age"];

/** Static class names per breakpoint (Tailwind reads them from this file). */
const SHOW: Record<"sm" | Bp, [on: string, off: string]> = {
  sm: ["flex", "hidden"],
  md: ["md:flex", "md:hidden"],
  lg: ["lg:flex", "lg:hidden"],
  xl: ["xl:flex", "xl:hidden"],
  wide: ["min-[90rem]:flex", "min-[90rem]:hidden"],
};
const COLS_FROM_VARS = "[--cols:var(--c-sm)] md:[--cols:var(--c-md)] lg:[--cols:var(--c-lg)] xl:[--cols:var(--c-xl)] min-[90rem]:[--cols:var(--c-wide)]";

type Layout = { cls: Record<ColKey, string>; vars: CSSProperties; fit: Record<Bp, Set<ColKey>> };

function layoutFor(enabled: ReadonlySet<ColKey>): Layout {
  const fit = {} as Record<Bp, Set<ColKey>>;
  const vars: Record<string, string> = { "--c-sm": PHONE_TRACKS };
  for (const bp of BPS) {
    let left = BUDGET[bp];
    const on = new Set<ColKey>();
    for (const k of COL_KEYS) {
      const w = MINW[bp][k];
      if (enabled.has(k) && w <= left) {
        on.add(k);
        left -= w;
      }
    }
    fit[bp] = on;
    const tracks = COL_KEYS.filter((k) => on.has(k)).map((k) => (k === "chart" ? `${MINW[bp][k]}px` : `minmax(${MINW[bp][k]}px,${GROW[k]})`));
    vars[`--c-${bp}`] = [TOKEN_TRACK[bp], ...tracks, END_TRACK[bp]].join(" ");
  }
  const cls = {} as Record<ColKey, string>;
  for (const k of COL_KEYS) {
    // Phones draw the card instead of cells.
    cls[k] = [SHOW.sm[1], ...BPS.map((bp) => SHOW[bp][fit[bp].has(k) ? 0 : 1])].join(" ");
  }
  return { cls, vars: vars as CSSProperties, fit };
}

/** The breakpoint the viewport is at, from the same widths as the classes above (48, 64, 80 and 90rem). */
const BP_QUERIES: [Bp, string][] = [
  ["wide", "(min-width: 90rem)"],
  ["xl", "(min-width: 80rem)"],
  ["lg", "(min-width: 64rem)"],
  ["md", "(min-width: 48rem)"],
];

function readBp(): "sm" | Bp {
  for (const [bp, q] of BP_QUERIES) if (window.matchMedia(q).matches) return bp;
  return "sm";
}

function subscribeBp(l: () => void) {
  const lists = BP_QUERIES.map(([, q]) => window.matchMedia(q));
  for (const m of lists) m.addEventListener("change", l);
  return () => {
    for (const m of lists) m.removeEventListener("change", l);
  };
}

const serverBp = (): "sm" | Bp => "sm";

/* ---------- Saved choices (this browser only) ---------- */

type Prefs = { cols: ColKey[]; sort: Partial<Record<Tab, Sort>> };

const PREF_KEY = "scope.trending.v1";
const prefListeners = new Set<() => void>();
let prefCache: string | null | undefined;

function readPrefs(): string {
  if (prefCache === undefined) {
    try {
      prefCache = window.localStorage.getItem(PREF_KEY);
    } catch {
      prefCache = null;
    }
  }
  return prefCache ?? "";
}

function writePrefs(p: Prefs) {
  prefCache = JSON.stringify(p);
  try {
    window.localStorage.setItem(PREF_KEY, prefCache);
  } catch {
    // Storage blocked: the choice still holds for this visit.
  }
  for (const l of prefListeners) l();
}

function subscribePrefs(l: () => void) {
  prefListeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== PREF_KEY) return;
    prefCache = e.newValue;
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    prefListeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

const serverPrefs = () => "";
const SORT_KEYS: SortKey[] = ["price", "change", "cap", "volume", "liquidity", "traders", "age", "buyers"];

function parsePrefs(raw: string): Prefs {
  const out: Prefs = { cols: DEFAULT_COLS, sort: {} };
  if (!raw) return out;
  try {
    const j = JSON.parse(raw) as { cols?: unknown; sort?: Record<string, unknown> };
    if (Array.isArray(j.cols)) out.cols = COL_KEYS.filter((k) => (j.cols as unknown[]).includes(k));
    for (const t of TABS) {
      const s = j.sort?.[t.id] as { key?: unknown; dir?: unknown } | null | undefined;
      if (s && SORT_KEYS.includes(s.key as SortKey) && (s.dir === "asc" || s.dir === "desc")) out.sort[t.id] = { key: s.key as SortKey, dir: s.dir };
    }
  } catch {
    // A damaged entry falls back to the defaults.
  }
  return out;
}

/* ---------- Depth reads: one at a time, the rows on screen first ---------- */

type DepthPatch = Record<string, Partial<TrendDepth>>;

function depthQueue(apply: (patch: DepthPatch) => void) {
  const asked = new Set<string>();
  let busy = false;
  let now: string[] = [];
  let later: string[] = [];
  const pump = () => {
    if (busy) return;
    const fresh = (l: string[]) => l.filter((m) => !asked.has(m));
    const first = fresh(now);
    const batch = (first.length ? first : fresh(later)).slice(0, BATCH);
    if (!batch.length) return;
    for (const m of batch) asked.add(m);
    busy = true;
    const failed = (got: Record<string, TrendDepth>): DepthPatch =>
      Object.fromEntries(batch.filter((m) => !got[m]).map((m) => [m, { candleStatus: "unavailable" as const }]));
    loadTrendDepth(batch)
      .then((got) => apply({ ...failed(got), ...got }))
      .catch(() => apply(failed({})))
      .finally(() => {
        busy = false;
        pump();
      });
  };
  return {
    /** Rows the current view shows without depth: read next. */
    setNow(list: string[]) {
      now = list;
      pump();
    },
    /** The other windows' first rows: read when nothing on screen is waiting. */
    setLater(list: string[]) {
      later = list;
      pump();
    },
  };
}

/* ---------- Formatting ---------- */

const buyersOf = (s: Stats) => s.buyers ?? s.buys;

function utcClock(ms: number): string {
  if (!ms) return "";
  return new Date(ms).toISOString().slice(11, 16);
}

function compactMoney(v: number | null): string {
  return v == null || !Number.isFinite(v) ? "" : fmtCompactUsd(v);
}

function fmtAge(h: number | null): string {
  if (h == null || !Number.isFinite(h)) return "";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  if (h < 48) return `${Math.floor(h)}h`;
  if (h < 24 * 60) return `${Math.floor(h / 24)}d`;
  if (h < 24 * 730) return `${Math.floor(h / (24 * 30))}mo`;
  return `${Math.floor(h / (24 * 365))}y`;
}

function ageWords(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} minutes`;
  if (h < 48) return `${Math.floor(h)} hours`;
  return `${Math.floor(h / 24)} days`;
}

function byRank(rows: TrendRow[], w: TrendWin): TrendRow[] {
  return rows.filter((r) => r.rank[w] != null).sort((a, b) => (a.rank[w] ?? 0) - (b.rank[w] ?? 0));
}

const NoData = () => <span className="text-label text-ink-3">No data</span>;

/* ---------- Table ---------- */

export function TrendingTable({ rows: initial, meta, kols }: { rows: TrendRow[]; meta: TrendMeta; kols: Promise<TrendKols> }) {
  const [depth, setDepth] = useState<DepthPatch>({});
  const [queue] = useState(() => depthQueue((patch) => setDepth((d) => ({ ...d, ...patch }))));
  const rows = useMemo(() => initial.map((r) => (depth[r.mint] ? { ...r, ...depth[r.mint] } : r)), [initial, depth]);
  const wins = useMemo(() => WINS.filter((w) => meta.lists[w] !== "not-read"), [meta.lists]);
  const [tab, setTab] = useState<Tab>("trending");
  const [win, setWin] = useState<TrendWin>("24h");
  const [showScreened, setShowScreened] = useState(false);
  const [minLiq, setMinLiq] = useState<Liq>(0);
  const [pad, setPad] = useState<Pad>("any");

  // Columns and per-list sort, saved in this browser; the server renders the defaults.
  const rawPrefs = useSyncExternalStore(subscribePrefs, readPrefs, serverPrefs);
  const prefs = useMemo(() => parsePrefs(rawPrefs), [rawPrefs]);
  const enabled = useMemo(() => {
    const s = new Set(prefs.cols);
    // Most bought is ranked by buyers, so its buyers column (in the volume slot) always shows.
    if (tab === "bought") s.add("volume");
    return s;
  }, [prefs.cols, tab]);
  const layout = useMemo(() => layoutFor(enabled), [enabled]);
  const bp = useSyncExternalStore(subscribeBp, readBp, serverBp);
  // A saved sort applies only while its column is on screen, so the order never changes without an arrow showing why.
  const sort = useMemo<Sort>(() => {
    const s = prefs.sort[tab] ?? null;
    if (!s) return null;
    if (s.key === "buyers" && tab !== "bought") return null;
    if (s.key === "volume" && tab === "bought") return null;
    const col: ColKey = s.key === "buyers" ? "volume" : s.key;
    const visible = bp === "sm" ? col === "change" : layout.fit[bp].has(col);
    return visible ? s : null;
  }, [prefs.sort, tab, bp, layout]);

  const view = useMemo(() => {
    const passes = (r: TrendRow) =>
      (minLiq === 0 || (r.liquidity ?? 0) >= minLiq) &&
      (pad === "any" || (pad === "other" ? r.launchpad == null : r.launchpad === pad));
    let list: TrendRow[];
    if (tab === "trending") {
      list = byRank(rows, win);
    } else if (tab === "gainers") {
      list = rows.filter((r) => r.bar && r.w[win].change != null).sort((a, b) => (b.w[win].change ?? 0) - (a.w[win].change ?? 0));
    } else {
      list = rows.filter((r) => r.bar && buyersOf(r.w[win]) > 0).sort((a, b) => buyersOf(b.w[win]) - buyersOf(a.w[win]));
    }
    list = list.filter(passes);
    const shown: TrendRow[] = [];
    let hidden = 0;
    for (const r of list) {
      if (shown.length >= SHOWN) break;
      if (r.screen.level === "likely-rug" && !showScreened) {
        hidden++;
        continue;
      }
      shown.push(r);
    }
    const screenedShown = shown.filter((r) => r.screen.level === "likely-rug").length;
    if (sort) {
      const val = (r: TrendRow): number | null => {
        const s = r.w[win];
        switch (sort.key) {
          case "price":
            return r.priceUsd;
          case "change":
            return s.change;
          case "cap":
            return r.cap;
          case "volume":
            return s.volume;
          case "liquidity":
            return r.liquidity;
          case "traders":
            return s.traders;
          case "age":
            return r.ageHours;
          case "buyers":
            return buyersOf(s);
        }
      };
      shown.sort((a, b) => {
        const x = val(a);
        const y = val(b);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return sort.dir === "desc" ? y - x : x - y;
      });
    }
    // The same ticker on two different mints (copycats reuse trending symbols): the row adds the mint's first characters.
    const seenTicker = new Map<string, number>();
    for (const r of shown) seenTicker.set(r.symbol.trim().toUpperCase(), (seenTicker.get(r.symbol.trim().toUpperCase()) ?? 0) + 1);
    const dupTickers = new Set([...seenTicker].filter(([k, n]) => k && n > 1).map(([k]) => k));
    return { shown, hidden, screenedShown, dupTickers };
  }, [rows, tab, win, showScreened, minLiq, pad, sort]);

  // Rows this view shows whose candles and screening the first render left out: read next.
  useEffect(() => {
    queue.setNow(view.shown.filter((r) => r.candleStatus === "not-loaded").map((r) => r.mint));
  }, [queue, view.shown]);

  // After the first paint, the other windows' first rows, so switching rarely waits on a read.
  useEffect(() => {
    const later: string[] = [];
    const seen = new Set<string>();
    for (const w of ["1h", "6h", "5m", "24h"] as TrendWin[]) {
      if (meta.lists[w] !== "ok") continue;
      for (const r of byRank(initial, w).slice(0, SHOWN + 6)) {
        if (r.candleStatus !== "not-loaded" || seen.has(r.mint)) continue;
        seen.add(r.mint);
        later.push(r.mint);
      }
    }
    if (!later.length) return;
    const t = window.setTimeout(() => queue.setLater(later), 2500);
    return () => window.clearTimeout(t);
  }, [queue, initial, meta.lists]);

  const chartsMissing = useMemo(() => view.shown.filter((r) => r.candleStatus === "unavailable").length, [view.shown]);

  // The body keeps the tallest height this list and these filters have shown, so switching
  // the window never moves the page below; a new tab or filter lets it settle to its own rows.
  const floorKey = `${tab}|${minLiq}|${pad}|${showScreened}`;
  const [floor, setFloor] = useState({ key: floorKey, rows: view.shown.length });
  let reserve = floor.rows;
  if (floor.key !== floorKey || view.shown.length > floor.rows) {
    reserve = view.shown.length;
    setFloor({ key: floorKey, rows: reserve });
  }

  const filtersOn = (minLiq !== 0 ? 1 : 0) + (pad !== "any" ? 1 : 0) + (showScreened ? 1 : 0);
  const listDown = meta.lists[win] !== "ok";
  const barText = `${compactMoney(meta.bar.liquidity)}+ liquidity and ${compactMoney(meta.bar.volume24h)}+ 24h volume`;
  // No window in the descriptor: "5m" and "24h" differ in width, and a line that rewraps moves the table on a switch.
  // The window shows in its control and in every windowed column head.
  const descriptor =
    tab === "trending"
      ? "GeckoTerminal's trending list, in its order, screened for rugs."
      : tab === "gainers"
        ? `Biggest gains on the trending lists, ${barText}.`
        : `Most unique buyers on the trending lists, ${barText}.`;

  const toggleSort = (key: SortKey) => {
    const cur = parsePrefs(readPrefs());
    const s = cur.sort[tab] ?? null;
    const next: Sort = s && s.key === key ? (s.dir === "desc" ? { key, dir: "asc" } : null) : { key, dir: "desc" };
    writePrefs({ ...cur, sort: { ...cur.sort, [tab]: next } });
  };

  const toggleCol = (k: ColKey) => {
    const cur = parsePrefs(readPrefs());
    const on = new Set(cur.cols);
    if (on.has(k)) on.delete(k);
    else on.add(k);
    writePrefs({ ...cur, cols: COL_KEYS.filter((c) => on.has(c)) });
  };

  const resetCols = () => writePrefs({ ...parsePrefs(readPrefs()), cols: DEFAULT_COLS });

  const reset = () => {
    setMinLiq(0);
    setPad("any");
    setShowScreened(false);
  };

  const c = layout.cls;
  const buyersCol = tab === "bought";
  // Phones: the enabled columns in order, the first few, on the card's second line.
  const phoneCols = PHONE_COLS.filter((k) => enabled.has(k)).slice(0, PHONE_STATS);

  return (
    <div className="min-w-0">
      {/* Head: title and grey descriptor, controls on the same row (shared .section-head). */}
      <div className="section-head">
        <div className="sh-text">
          <h2 id="trending-title">Trending on Solana</h2>
          <p className="desc">{descriptor}</p>
        </div>
        {/* Phones: the list tabs, then the window, then Filters and Columns, each a full-width row of 44px controls. */}
        <div className="tools max-md:w-full">
          <div role="group" aria-label="List" className="pills max-md:w-full max-md:gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className="pill max-md:h-11 max-md:flex-1 max-md:justify-center max-md:px-2 max-md:text-[15px]"
              >
                {t.label}
              </button>
            ))}
          </div>
          <Segmented
            label="Window"
            options={wins.map((w) => ({ value: w, label: w }))}
            value={win}
            onChange={setWin}
            // Phones: the track is 44px and each option's tap area spans its full height (the 3px inset is visual only).
            className="max-md:h-11 max-md:w-full max-md:[&>button]:-my-[3px] max-md:[&>button]:text-[15px]"
          />
          <Menu label="Filters" count={filtersOn} className="max-md:min-w-0 max-md:flex-1">
            <FiltersBody showScreened={showScreened} setShowScreened={setShowScreened} minLiq={minLiq} setMinLiq={setMinLiq} pad={pad} setPad={setPad} reset={reset} />
          </Menu>
          <Menu label="Columns" className="max-md:min-w-0 max-md:flex-1">
            <FilterGroup label="Show columns">
              {COLUMNS.map((col) => (
                <Choice
                  key={col.key}
                  on={prefs.cols.includes(col.key)}
                  onClick={() => toggleCol(col.key)}
                  // Phones always show the price and the change on the card's first line.
                  className={col.key === "price" || col.key === "change" ? "max-md:hidden" : undefined}
                >
                  {col.label}
                </Choice>
              ))}
            </FilterGroup>
            <p className="mt-4 text-label text-ink-3 max-md:text-body">
              Saved in this browser.{" "}
              <span className="max-md:hidden">When the window is too narrow for every column, the later ones are left out first.</span>
              <span className="md:hidden">
                Phones show the price and the {win} change on each row&apos;s first line and the first {PHONE_STATS} columns chosen here on the second.
              </span>
            </p>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={resetCols} className="rounded-[6px] px-1 text-label font-medium text-ink-2 hover:text-ink max-md:h-11 max-md:px-3 max-md:text-[15px]">
                Default columns
              </button>
            </div>
          </Menu>
        </div>
      </div>

      {/* Table (shared .gtable: quiet 40px head, one faint rule per row, a hover plate) */}
      <div
        className={clsx("gtable min-w-0 [--row-h:64px] [--rule-x:60px] max-md:[--row-h:68px] max-md:[--rule-x:48px]", COLS_FROM_VARS)}
        style={layout.vars}
        role="table"
        aria-label={`${TABS.find((t) => t.id === tab)?.label}, ${win}`}
        aria-describedby="trending-foot"
      >
        <div role="row" className="gt-head static bg-transparent max-md:h-11">
          <span role="columnheader" className="max-md:hidden">
            Token
          </span>
          <HeadCell k="price" sort={sort} onSort={toggleSort} className={c.price}>
            Price
          </HeadCell>
          <HeadCell k="change" sort={sort} onSort={toggleSort} className={c.change} title={`Price change over ${win}`}>
            {win}
          </HeadCell>
          <span role="columnheader" className={clsx(c.chart, "items-center")} title="The last 24 hours in hourly candles, whatever the window">
            24h, hourly
          </span>
          <HeadCell k="cap" sort={sort} onSort={toggleSort} className={c.cap}>
            Market cap
          </HeadCell>
          {buyersCol ? (
            <HeadCell k="buyers" sort={sort} onSort={toggleSort} className={c.volume}>
              Buyers {win}
            </HeadCell>
          ) : (
            <HeadCell k="volume" sort={sort} onSort={toggleSort} className={c.volume}>
              Volume {win}
            </HeadCell>
          )}
          <HeadCell k="liquidity" sort={sort} onSort={toggleSort} className={c.liquidity} title="USD in this pool">
            Liquidity
          </HeadCell>
          <HeadCell k="traders" sort={sort} onSort={toggleSort} className={c.traders} title={`Unique wallets that bought or sold over ${win}`}>
            Traders {win}
          </HeadCell>
          <HeadCell k="age" sort={sort} onSort={toggleSort} className={c.age} title="Time since the pool was created">
            Age
          </HeadCell>
          <span role="columnheader" className="hidden md:flex md:pr-4">
            <span className="sr-only">Signal or KOLs</span>
          </span>
          {/* Phones: one header for the card rows; the change over the window is the one sort a card can show. */}
          <span role="columnheader" aria-sort={sort?.key === "change" ? (sort.dir === "desc" ? "descending" : "ascending") : "none"} className="flex items-center justify-between !px-0 md:hidden">
            <span className="text-ink-3">Token</span>
            <button
              type="button"
              onClick={() => toggleSort("change")}
              className={clsx("inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-[8px] pl-3", sort?.key === "change" && "text-ink-hi")}
            >
              {sort?.key === "change" ? <span aria-hidden className="sort !m-0">{sort.dir === "asc" ? "↑" : "↓"}</span> : null}
              Price and {win} change
            </button>
          </span>
        </div>

        <div style={reserve > 0 ? { minHeight: `calc(var(--row-h) * ${reserve})` } : undefined}>
          {meta.message ? (
            <p className="px-4 py-10 text-body text-ink-3 max-md:px-0">{meta.message}</p>
          ) : listDown && tab === "trending" ? (
            <p className="px-4 py-10 text-body text-ink-3 max-md:px-0">
              {meta.lists[win] === "not-read"
                ? `GeckoTerminal's ${win} trending list is read only with a CoinGecko API key.`
                : `GeckoTerminal's ${win} trending list didn't load. The next refresh tries again.`}
            </p>
          ) : view.shown.length === 0 ? (
            <div className="flex flex-wrap items-center gap-4 px-4 py-10 text-body text-ink-3 max-md:px-0">
              <span>{view.hidden ? `All ${view.hidden} tokens here carry a strong screening signal.` : "No token on this list passes the filters."}</span>
              <button type="button" onClick={view.hidden ? () => setShowScreened(true) : reset} className="preset max-md:h-11">
                {view.hidden ? "Show them" : "Reset filters"}
              </button>
            </div>
          ) : (
            <div role="rowgroup">
              {view.shown.map((r, i) => (
                <Row
                  key={r.mint}
                  r={r}
                  win={win}
                  cls={c}
                  phoneCols={phoneCols}
                  buyersCol={buyersCol}
                  last={i >= view.shown.length - 3}
                  dup={view.dupTickers.has(r.symbol.trim().toUpperCase())}
                  kols={kols}
                  kolSource={meta.kolSource}
                />
              ))}
            </div>
          )}
          {view.shown.length > 0 && view.shown.length < reserve ? (
            <p className="px-4 py-5 text-label text-ink-3 max-md:px-0">
              {filtersOn
                ? "No more tokens on this list pass the filters."
                : tab === "trending"
                  ? `The other pools read from GeckoTerminal's ${win} trending list are SOL, stablecoins, wrapped or tokenized assets, or second pools of a token above${view.hidden ? ", or hidden by screening" : ""}.`
                  : `End of the list: ${view.shown.length} ${view.shown.length === 1 ? "token clears" : "tokens clear"} the bar over ${win}.`}
            </p>
          ) : null}
        </div>
      </div>

      {/* Foot: what was hidden, how screening works, and the source. */}
      <div id="trending-foot" className="mt-6 flex min-h-(--ctl-h) flex-wrap items-center gap-x-6 gap-y-3 px-4 text-label text-ink-3 max-md:mt-4 max-md:gap-y-2 max-md:px-0">
        {view.hidden > 0 ? (
          <span className="flex items-center gap-3">
            <span>
              <span className="num text-ink-2">{view.hidden}</span> hidden by screening
            </span>
            <button type="button" onClick={() => setShowScreened(true)} className="preset max-md:h-11">
              Show
            </button>
          </span>
        ) : showScreened && view.screenedShown > 0 ? (
          <span className="flex items-center gap-3">
            <span>
              <span className="num text-ink-2">{view.screenedShown}</span> screened {view.screenedShown === 1 ? "token" : "tokens"} shown, dimmed
            </span>
            <button type="button" onClick={() => setShowScreened(false)} className="preset max-md:h-11">
              Hide
            </button>
          </span>
        ) : null}
        <Term tip={<ScreenTip meta={meta} chartsMissing={chartsMissing} />} side="top" className="max-md:min-h-11 max-md:items-center">
          How screening works
        </Term>
        <span className="md:ml-auto">
          GeckoTerminal via CoinGecko
          {meta.asOf ? (
            <>
              , <span className="num text-ink-2">{utcClock(meta.asOf)}</span> UTC
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}

function ScreenTip({ meta, chartsMissing }: { meta: TrendMeta; chartsMissing: number }) {
  return (
    <span className="block space-y-2">
      <span className="block">{meta.method}</span>
      {!meta.tokenInfo ? <span className="block">Token info (holders, GT score, authorities) wasn&apos;t read for this list, so those checks are marked not checked.</span> : null}
      {chartsMissing > 0 ? (
        <span className="block">
          Charts for {chartsMissing} {chartsMissing === 1 ? "token" : "tokens"} in this view didn&apos;t load, so their chart checks are marked not checked.
        </span>
      ) : null}
    </span>
  );
}

function HeadCell({
  k,
  sort,
  onSort,
  className,
  title,
  children,
}: {
  k: SortKey;
  sort: Sort;
  onSort: (k: SortKey) => void;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  const on = sort?.key === k;
  return (
    <span role="columnheader" aria-sort={on ? (sort!.dir === "desc" ? "descending" : "ascending") : "none"} className={clsx("items-center justify-end", className)}>
      <button type="button" onClick={() => onSort(k)} title={title} className="relative inline-flex h-8 items-center whitespace-nowrap rounded-[6px]">
        {on ? (
          <span aria-hidden className="sort absolute right-full !ml-0 !mr-1">
            {sort!.dir === "asc" ? "↑" : "↓"}
          </span>
        ) : null}
        {children}
      </button>
    </span>
  );
}

function Row({
  r,
  win,
  cls,
  phoneCols,
  buyersCol,
  last,
  dup,
  kols,
  kolSource,
}: {
  r: TrendRow;
  win: TrendWin;
  cls: Record<ColKey, string>;
  phoneCols: ColKey[];
  buyersCol: boolean;
  last: boolean;
  dup: boolean;
  kols: Promise<TrendKols>;
  kolSource: string;
}) {
  const s = r.w[win];
  const screened = r.screen.level === "likely-rug";
  const ticker = r.symbol.trim().toUpperCase();
  const name = r.name.trim() || ticker || "Unknown token";
  const dim = screened ? "opacity-50 transition-opacity group-hover:opacity-90" : undefined;
  const sinceLaunch =
    r.ageHours != null && r.ageHours < WIN_HOURS[win] ? `Since launch: the pool is ${ageWords(r.ageHours)} old, shorter than the ${win} window` : undefined;
  const num = "items-center justify-end num num-15 sec";
  return (
    <Link
      role="row"
      href={`/t/${r.mint}`}
      prefetch={false}
      className="gt-row group max-md:after:right-0 max-md:active:bg-(--ov-3)"
      data-screened={screened ? "" : undefined}
    >
      <span role="cell" className={clsx("hidden min-w-0 items-center gap-3 md:flex", dim)}>
        <TokenIcon src={r.image ?? r.infoImage ?? null} label={r.symbol || r.name} size={32} />
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-medium leading-5 text-ink">{name}</span>
          <span className="flex min-w-0 items-center gap-2 text-label text-ink-3">
            {ticker && ticker !== name.toUpperCase() ? <span className="truncate text-ink-2">{ticker}</span> : null}
            {dup ? <span className="num shrink-0" title={r.mint}>{`mint ${r.mint.slice(0, 4)}`}</span> : null}
            <span className="truncate">{r.venue}</span>
          </span>
        </span>
      </span>
      <span role="cell" className={clsx(cls.price, "items-center justify-end text-ink", dim)}>
        <Price v={r.priceUsd} size={15} />
      </span>
      <span role="cell" className={clsx(cls.change, "items-center justify-end", dim)} title={sinceLaunch}>
        {s.change != null ? <Signed value={s.change} className="num-15" /> : <NoData />}
      </span>
      <span role="cell" className={clsx(cls.chart, "items-center justify-start", dim)}>
        <Chart r={r} width={128} height={36} />
      </span>
      <span role="cell" className={clsx(cls.cap, num, dim)} title={r.liquidity != null ? `Liquidity in this pool: ${compactMoney(r.liquidity)}` : undefined}>
        {r.cap != null && r.capKind === "FDV" ? (
          <span className="mr-1.5 text-label text-ink-3" title="Fully diluted value: CoinGecko has no market cap for this token">
            FDV
          </span>
        ) : null}
        {r.cap != null ? compactMoney(r.cap) : <NoData />}
      </span>
      <span role="cell" className={clsx(cls.volume, num, dim)}>
        {buyersCol ? (
          <span title={s.buyers != null ? `Unique buying wallets over ${win}` : "Buy transactions (GeckoTerminal sent no wallet counts)"}>{buyersOf(s).toLocaleString("en-US")}</span>
        ) : s.volume != null ? (
          compactMoney(s.volume)
        ) : (
          <NoData />
        )}
      </span>
      <span role="cell" className={clsx(cls.liquidity, num, dim)}>
        {r.liquidity != null ? compactMoney(r.liquidity) : <NoData />}
      </span>
      <span role="cell" className={clsx(cls.traders, num, dim)} title={s.traders != null ? `Unique wallets that bought or sold over ${win}` : undefined}>
        {s.traders != null ? s.traders.toLocaleString("en-US") : <NoData />}
      </span>
      <span role="cell" className={clsx(cls.age, num, dim)} title={r.ageHours != null ? `Pool created ${ageWords(r.ageHours)} ago` : undefined}>
        {r.ageHours != null ? fmtAge(r.ageHours) : <NoData />}
      </span>
      <span role="cell" className="hidden min-w-0 items-center justify-end md:flex md:pr-4">
        <RowEnd r={r} up={last} kols={kols} kolSource={kolSource} />
      </span>
      {/* Phones: the whole row is one two-line card (the Link), drawn instead of the cells above. */}
      <span role="cell" className={clsx("flex min-w-0 items-center gap-3 !px-0 !py-3 md:hidden", dim)}>
        <TokenIcon src={r.image ?? r.infoImage ?? null} label={r.symbol || r.name} size={36} />
        <span className="flex min-w-0 flex-1 flex-col gap-1 text-left">
          <span className="flex min-w-0 items-center gap-3">
            {/* The venue (or the mint, for a repeated ticker) wraps out of sight when the name leaves no room for all of it. */}
            <span className="flex h-5 min-w-0 flex-1 flex-wrap items-baseline gap-x-2 overflow-hidden">
              <span className="max-w-full truncate text-[15px] font-medium leading-5 text-ink">{name}</span>
              {dup ? (
                <span className="num shrink-0 text-label text-ink-3">{`mint ${r.mint.slice(0, 4)}`}</span>
              ) : r.venue ? (
                <span className="shrink-0 whitespace-nowrap text-label text-ink-3">{r.venue}</span>
              ) : null}
            </span>
            <Price v={r.priceUsd} size={15} className="shrink-0 text-ink" />
            <span className="min-w-16 shrink-0 text-right">
              {s.change != null ? <Signed value={s.change} className="num-15" /> : <NoData />}
            </span>
          </span>
          {/* The note is whole or absent: when the figures leave too little room it wraps out of sight instead of being cut to "Thin liq…". */}
          <span className="flex h-5 min-w-0 flex-wrap items-center gap-x-2.5 overflow-hidden text-label text-ink-3">
            {phoneCols.map((k) => (
              <PhoneStat key={k} k={k} r={r} s={s} buyersCol={buyersCol} />
            ))}
            <span className="ml-auto flex h-5 shrink-0 items-center justify-end">
              <PhoneNote r={r} kols={kols} />
            </span>
          </span>
        </span>
      </span>
    </Link>
  );
}

/** One figure on a phone card's second line: a quiet key and the value. Missing figures are left off. */
function PhoneStat({ k, r, s, buyersCol }: { k: ColKey; r: TrendRow; s: Stats; buyersCol: boolean }) {
  const v = (key: string, value: string) => (
    <span className="shrink-0 whitespace-nowrap">
      {key} <span className="num text-ink-2">{value}</span>
    </span>
  );
  switch (k) {
    case "chart":
      return (
        <span className="flex shrink-0 items-center">
          <Chart r={r} width={52} height={20} />
        </span>
      );
    case "cap":
      return r.cap != null ? v(r.capKind, compactMoney(r.cap)) : null;
    case "volume":
      if (buyersCol) {
        return (
          <span className="shrink-0 whitespace-nowrap">
            <span className="num text-ink-2">{buyersOf(s).toLocaleString("en-US")}</span> {s.buyers != null ? "buyers" : "buys"}
          </span>
        );
      }
      return s.volume != null ? v("Vol", compactMoney(s.volume)) : null;
    case "liquidity":
      return r.liquidity != null ? v("Liq", compactMoney(r.liquidity)) : null;
    case "traders":
      return s.traders != null ? (
        <span className="shrink-0 whitespace-nowrap">
          <span className="num text-ink-2">{s.traders.toLocaleString("en-US")}</span> traders
        </span>
      ) : null;
    case "age":
      return r.ageHours != null ? v("Age", fmtAge(r.ageHours)) : null;
    default:
      return null;
  }
}

/** Phone wording for the screening labels, short enough to sit beside three figures; the token page and desktop keep the full label. */
const PHONE_SIGNAL: Record<string, string> = {
  "One-way chart": "One-way chart",
  "Down 80%+ from high": "Down 80%+",
  "Tiny fees for its size": "Tiny fees",
  "Thin liquidity": "Thin liquidity",
  "Bot-like volume": "Bot-like volume",
  "New but already large": "New, large",
  "Community reports": "Reported",
  "Low GT score": "Low GT score",
  "Mint/freeze authority on": "Authority on",
};

/** Phones: the one quiet note at the end of the second line, a screening signal or the KOLs who bought (no tooltip: the row is a link). */
function PhoneNote({ r, kols }: { r: TrendRow; kols: Promise<TrendKols> }) {
  const lead = r.screen.signals[0];
  if (lead) {
    return (
      <span title={lead.label} className={clsx("whitespace-nowrap", lead.strength === "strong" ? "text-ink-2" : "text-ink-3")}>
        {PHONE_SIGNAL[lead.label] ?? lead.label}
        {r.screen.signals.length > 1 ? <span className="num ml-1.5 text-ink-3">+{r.screen.signals.length - 1}</span> : null}
      </span>
    );
  }
  return (
    <Suspense fallback={null}>
      <PhoneKols mint={r.mint} kols={kols} />
    </Suspense>
  );
}

function PhoneKols({ mint, kols }: { mint: string; kols: Promise<TrendKols> }) {
  const list = use(kols).byMint[mint] ?? [];
  if (!list.length) return null;
  // One face and the count: narrow enough to sit beside three figures on most phones.
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <KolFace k={list[0]} size={18} />
      <span>
        <span className="num text-ink-2">{list.length}</span> {list.length === 1 ? "KOL" : "KOLs"}
      </span>
    </span>
  );
}

/** The token's logo; the monogram only when there is no logo or it fails to load. */
function TokenIcon({ src, label, size }: { src: string | null; label: string; size: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const show = src && broken !== src ? src : null;
  const letters = (label || "?").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 2) || "?";
  return (
    <span className="avatar" style={{ width: size, height: size, borderRadius: Math.round(size * 0.24), fontSize: 13 }}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={show}
          alt=""
          width={size}
          height={size}
          decoding="async"
          loading="lazy"
          ref={(el) => {
            // A logo that failed before hydration never fires onError: check once on mount.
            if (el && el.complete && el.naturalWidth === 0) setBroken(show);
          }}
          onError={() => setBroken(show)}
        />
      ) : (
        <span aria-hidden>{letters}</span>
      )}
    </span>
  );
}

function Chart({ r, width, height }: { r: TrendRow; width: number; height: number }) {
  if (r.candleStatus === "ok" && r.candles.length >= 3) {
    const young = r.ageHours != null && r.ageHours < 24;
    return (
      <span title={young ? `Since launch: ${r.candles.length} traded hours` : `${r.candles.length} traded hours in the last 24h, hourly candles`} className="inline-flex">
        <MiniCandles candles={r.candles} width={width} height={height} />
      </span>
    );
  }
  if (r.candleStatus === "not-loaded") return <span aria-label="Loading chart" className="skeleton block rounded-[4px]" style={{ width, height: Math.max(12, height - 12) }} />;
  return <span className="text-label text-ink-3">{r.candleStatus === "ok" ? "Too new" : "Not loaded"}</span>;
}

function RowEnd({ r, up, kols, kolSource }: { r: TrendRow; up: boolean; kols: Promise<TrendKols>; kolSource: string }) {
  const lead = r.screen.signals[0];
  if (lead) {
    return (
      <Term
        underline={false}
        align="right"
        side={up ? "top" : "bottom"}
        className="min-w-0"
        tip={
          <span className="block space-y-2">
            <span className="block text-ink">{r.screen.level === "likely-rug" ? "Strong signal, hidden by default" : "Weak signal, shown"}</span>
            {r.screen.signals.map((x) => (
              <span key={x.label} className="block">
                <span className="text-ink">{x.label}</span> ({x.strength}). {x.detail}.
              </span>
            ))}
            <span className="block">Heuristics on CoinGecko onchain data, not a verdict.</span>
          </span>
        }
      >
        <span className={clsx("block truncate text-label", lead.strength === "strong" ? "text-ink-2" : "text-ink-3")}>
          {lead.label}
          {r.screen.signals.length > 1 ? <span className="num ml-1.5 text-ink-3">+{r.screen.signals.length - 1}</span> : null}
        </span>
      </Term>
    );
  }
  return (
    <Suspense fallback={null}>
      <KolFaces mint={r.mint} up={up} kols={kols} kolSource={kolSource} />
    </Suspense>
  );
}

/** Streams in after the table: the KOL wallet sweep is never on the table's critical path. */
function KolFaces({ mint, up, kols, kolSource }: { mint: string; up: boolean; kols: Promise<TrendKols>; kolSource: string }) {
  const list = use(kols).byMint[mint] ?? [];
  if (!list.length) return null;
  const names = list.slice(0, 6).map((k) => k.name).join(", ") + (list.length > 6 ? ` and ${list.length - 6} more` : "");
  return (
    <Term underline={false} align="right" side={up ? "top" : "bottom"} className="min-w-0" tip={`Tracked KOL wallets (KOL list from ${kolSource}) that bought in the last 24h: ${names}.`}>
      <span className="inline-flex items-center gap-2">
        <span className="flex items-center gap-1">
          {list.slice(0, 3).map((k, i) => (
            <KolFace key={`${k.name}-${i}`} k={k} />
          ))}
        </span>
        <span className="whitespace-nowrap text-label text-ink-3">
          <span className="num text-ink-2">{list.length}</span> {list.length === 1 ? "KOL" : "KOLs"}
        </span>
      </span>
    </Term>
  );
}

function KolFace({ k, size = 22 }: { k: TrendKol; size?: number }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="avatar" style={{ width: size, height: size, borderRadius: Math.round(size * 0.27), fontSize: 13 }}>
      {k.avatar && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={k.avatar} alt="" width={size} height={size} decoding="async" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <span aria-hidden>{Array.from(k.initials || k.name || "?")[0]?.toUpperCase()}</span>
      )}
    </span>
  );
}

/* ---------- Menus ---------- */

function Menu({ label, count = 0, className, children }: { label: string; count?: number; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Phones open the menu as the site's bottom sheet (scroll lock, scrim, Escape, drag to dismiss); it renders closed on the server.
  const phone = useIsPhone();
  useEffect(() => {
    if (!open || phone) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, phone]);

  return (
    <div ref={ref} className={clsx("relative", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        className="dd max-md:h-11 max-md:w-full max-md:justify-center max-md:pl-[34px] max-md:text-[15px]"
      >
        {label}
        {count > 0 ? <span className="num text-ink-hi">{count}</span> : null}
      </button>
      {open && !phone ? (
        <div role="dialog" aria-label={label} className="glass absolute right-0 z-40 mt-2 w-[min(320px,calc(100vw-32px))] rounded-[14px] p-4 shadow-[var(--shadow-float)]">
          {children}
        </div>
      ) : null}
      {open && phone ? (
        <Sheet title={label} onClose={() => setOpen(false)}>
          {children}
        </Sheet>
      ) : null}
    </div>
  );
}

function FiltersBody({
  showScreened,
  setShowScreened,
  minLiq,
  setMinLiq,
  pad,
  setPad,
  reset,
}: {
  showScreened: boolean;
  setShowScreened: (v: boolean) => void;
  minLiq: Liq;
  setMinLiq: (v: Liq) => void;
  pad: Pad;
  setPad: (v: Pad) => void;
  reset: () => void;
}) {
  return (
    <>
      <FilterGroup label="Screening">
        <Choice on={!showScreened} onClick={() => setShowScreened(false)}>
          Screened only
        </Choice>
        <Choice on={showScreened} onClick={() => setShowScreened(true)}>
          All tokens
        </Choice>
      </FilterGroup>
      <FilterGroup label="Minimum liquidity">
        {([0, 10_000, 50_000, 250_000] as Liq[]).map((v) => (
          <Choice key={v} on={minLiq === v} onClick={() => setMinLiq(v)}>
            {v === 0 ? "Any" : compactMoney(v)}
          </Choice>
        ))}
      </FilterGroup>
      <FilterGroup label="Launchpad">
        {(["any", "Pump.fun", "LetsBonk", "other"] as Pad[]).map((v) => (
          <Choice key={v} on={pad === v} onClick={() => setPad(v)}>
            {v === "any" ? "Any" : v === "other" ? "Other" : v}
          </Choice>
        ))}
      </FilterGroup>
      <div className="mt-4 flex items-center justify-between gap-4 text-label text-ink-3">
        <span>Launchpad read from the mint address.</span>
        <button type="button" onClick={reset} className="shrink-0 rounded-[6px] px-1 font-medium text-ink-2 hover:text-ink max-md:h-11 max-md:px-3 max-md:text-[15px]">
          Reset
        </button>
      </div>
    </>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-4 first:mt-0">
      <div className="text-label text-ink-3">{label}</div>
      <div className="mt-2 flex flex-wrap gap-1.5 max-md:gap-2">{children}</div>
    </div>
  );
}

function Choice({ on, onClick, className, children }: { on: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={clsx(
        "h-8 rounded-[8px] px-3 text-label font-medium transition-colors max-md:h-11 max-md:px-4 max-md:text-[15px]",
        on ? "bg-[var(--ctl-fill-on)] text-ink-hi" : "text-ink-2 hover:bg-[var(--ctl-fill)] max-md:bg-(--ctl-fill)",
        className,
      )}
    >
      {children}
    </button>
  );
}
