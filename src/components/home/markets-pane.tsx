"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { LensControl, useLens } from "@/components/site/lens";
import { CategoryTabs, Toggle, type TabSpec } from "@/components/ui/controls";
import { Signed, fmtCompactUsd } from "@/components/ui/figure";
import { TokenAvatar } from "@/components/ui/primitives";
import { SplitBar, Term, type TimedPoint } from "@/components/ui/viz";
import { Line } from "./marks";
import { ageShort, fmtCountShort } from "./parts";

/**
 * The hub Markets pane (spec 6.1), the desk's one table island.
 *
 * Rows are the 24h trending bundle for both lens windows; useLens() picks the
 * window, so 1h|24h re-scopes the columns and the Gainers and Most bought
 * sorting with no server round trip.
 *
 * v4.1 (6.6): a recessed frame (tile-frame) holding a ticked table. Each row
 * carries --p, its window volume against the biggest row, which the
 * foundation draws as the row-rule gauge sitting on the row's inset hairline.
 * Hierarchy runs across columns: name and primary values in ink, supporting
 * values in ink-2, and the Change column is the only coloured text. Trades
 * show buys / sells in ink-2 over a 3px split bar: trade counts, never a
 * volume split. Lines draw only from 12 points (no crude three-segment
 * shapes), so the Last 24h column appears only when a row has a real series.
 * The Searched tab is the server-rendered attention board, passed in as a node.
 */

export type WinStats = {
  change: number | null;
  volume: number | null;
  /** Transactions (not people) */
  buys: number | null;
  sells: number | null;
  /** Unique wallets; null when GeckoTerminal sent no wallet counts */
  buyers: number | null;
  sellers: number | null;
};

export type MarketRow = {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  venue: string;
  ageHours: number | null;
  gtRank: number;
  launchpad: "Pump.fun" | "LetsBonk" | null;
  cap: number | null;
  capKind: "MC" | "FDV";
  liquidity: number | null;
  /** Coarse path rebuilt from GeckoTerminal's change windows, placed by true time */
  path: TimedPoint[];
  w: Record<"1h" | "24h", WinStats>;
};

type Tab = "trending" | "gainers" | "bought" | "searched";
type Preset = "liq" | "old" | "pad";
type W = "1h" | "24h";

const PRESETS: { id: Preset; label: string; title: string; test: (r: MarketRow) => boolean }[] = [
  { id: "liq", label: "Liquidity $100K+", title: "Pools holding at least $100K of liquidity", test: (r) => (r.liquidity ?? 0) >= 100_000 },
  { id: "old", label: "Older than 24h", title: "Pools opened more than 24 hours ago", test: (r) => r.ageHours != null && r.ageHours > 24 },
  { id: "pad", label: "Pump.fun and LetsBonk", title: "Tokens minted on Pump.fun or LetsBonk, read from the mint address", test: (r) => r.launchpad != null },
];

const PATH_TIP =
  "Shape from GeckoTerminal's change windows (24h, 6h, 1h, 30m, 15m and 5m), placed at their true times. It shows the direction of the day, not every move inside it.";
const CAP_TIP = "Market cap uses circulating supply. When CoinGecko has none, FDV (the price times total supply) is shown instead.";
const TRADES_TIP =
  "Buy and sell transactions in the window, buys first: trade counts, not people and never a volume split. Traders, beside it, are unique wallets: buyers plus sellers.";
const LIQ_TIP = "Dollars in the pool that buyers and sellers trade against. Thin liquidity means one trade moves the price a lot.";
const VOL_TIP =
  "Dollars traded in the pool over the window. The bar under each row is its volume against the largest in this list. Under the figure: traders, unique wallets that bought or sold (on Most bought, buyers / sellers).";
const CHANGE_TIP = "The pool's price change over the window, from GeckoTerminal. A pool younger than the window shows its change since it opened, with its age.";

/** Lines draw only from this many points: fewer is a crude shape, so the cell stays empty (spec 6.6). */
const LINE_MIN = 12;

/** Under this many hours old, a pool's change over the window is its change since it opened. */
const WINDOW_HOURS: Record<W, number> = { "1h": 1, "24h": 24 };

/* Phones have no column head, so a caption under the tabs says what the rows rank by and over which window */
const PHONE_CAPTION: Record<Exclude<Tab, "searched">, string> = {
  trending: "Change and trades",
  gainers: "Ranked by change",
  bought: "Ranked by buyers minus sellers",
};

/** Width of the fade at the right end of the phone tab row, and the row's left scroll inset */
const FADE = 32;
const INSET = 16;

/*
 * Desktop columns; Liq and the line drop below 1280px (spec 6.1). The Last 24h
 * column exists only when some row has a line to draw (LINE_MIN points).
 * Literal strings, so Tailwind sees every one.
 */
const COLS = "[--cols:40px_minmax(140px,2fr)_minmax(92px,0.9fr)_minmax(80px,1fr)_minmax(84px,1fr)_minmax(100px,1.1fr)]";
const COLS_XL = "xl:[--cols:40px_minmax(170px,2.1fr)_minmax(96px,0.9fr)_minmax(88px,1fr)_minmax(96px,1.1fr)_minmax(108px,1.1fr)_80px]";
const COLS_XL_LINE = "xl:[--cols:40px_minmax(170px,2.1fr)_104px_minmax(96px,0.9fr)_minmax(88px,1fr)_minmax(96px,1.1fr)_minmax(108px,1.1fr)_80px]";

/* ---------- Presets, kept per viewer in localStorage (try/catch; memory when blocked) ---------- */

const PRESET_KEY = "tell:hub-presets";
let presetMem: string | null = null;
const presetSubs = new Set<() => void>();

function readPresets(): string {
  if (presetMem == null) {
    try {
      presetMem = window.localStorage.getItem(PRESET_KEY) ?? "";
    } catch {
      presetMem = "";
    }
  }
  return presetMem;
}

function writePresets(v: string) {
  presetMem = v;
  try {
    window.localStorage.setItem(PRESET_KEY, v);
  } catch {
    /* storage blocked: the choice lasts for this page */
  }
  for (const f of presetSubs) f();
}

function subscribePresets(f: () => void) {
  presetSubs.add(f);
  return () => {
    presetSubs.delete(f);
  };
}

const noPresets = () => "";

/* ---------- Sorting ---------- */

function byDesc<T>(get: (r: T) => number | null) {
  return (a: T, b: T) => {
    const x = get(a);
    const y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return y - x;
  };
}

function net(s: WinStats): number | null {
  return s.buyers != null && s.sellers != null ? s.buyers - s.sellers : null;
}

function buyerShare(s: WinStats): number | null {
  return s.buyers != null && s.sellers != null && s.buyers + s.sellers > 0 ? s.buyers / (s.buyers + s.sellers) : null;
}

function sortRows(rows: MarketRow[], tab: Tab, w: W): MarketRow[] {
  if (tab === "gainers") return [...rows].sort(byDesc((r) => r.w[w].change));
  if (tab === "bought") {
    return [...rows].sort((a, b) => byDesc<MarketRow>((r) => net(r.w[w]))(a, b) || byDesc<MarketRow>((r) => buyerShare(r.w[w]))(a, b));
  }
  return rows;
}

/* ---------- Pane ---------- */

export function MarketsPane({ rows, message, searched }: { rows: MarketRow[]; message: string | null; searched: ReactNode }) {
  const { w: lens } = useLens();
  const w: W = lens === "1h" ? "1h" : "24h";
  const hasRows = rows.length > 0;
  const [picked, setTab] = useState<Tab>(hasRows ? "trending" : "searched");
  const tab: Tab = hasRows ? picked : "searched";
  const [showAll, setShowAll] = useState(false);

  const stored = useSyncExternalStore(subscribePresets, readPresets, noPresets);
  const active = useMemo(() => new Set(stored.split(",").filter((p): p is Preset => PRESETS.some((x) => x.id === p))), [stored]);
  const toggle = (id: Preset, on: boolean) => {
    const next = new Set(active);
    if (on) next.add(id);
    else next.delete(id);
    writePresets([...next].join(","));
  };

  const filtered = useMemo(() => rows.filter((r) => PRESETS.every((p) => !active.has(p.id) || p.test(r))), [rows, active]);
  const shown = useMemo(() => sortRows(filtered, tab, w), [filtered, tab, w]);
  const maxVol = useMemo(() => Math.max(0, ...rows.map((r) => r.w[w].volume ?? 0)), [rows, w]);
  const walletsKnown = rows.some((r) => r.w[w].buyers != null && r.w[w].sellers != null);
  const hasLine = useMemo(() => rows.some((r) => r.path.length >= LINE_MIN), [rows]);

  // Rows absent from the previous render enter with row-in (a refresh brought them in).
  const sig = rows.map((r) => r.mint).join(",");
  const [prev, setPrev] = useState(() => ({ sig, mints: new Set(rows.map((r) => r.mint)), fresh: new Set<string>() }));
  if (prev.sig !== sig) {
    setPrev({ sig, mints: new Set(rows.map((r) => r.mint)), fresh: new Set(rows.filter((r) => !prev.mints.has(r.mint)).map((r) => r.mint)) });
  }

  const tabs: TabSpec<Tab>[] = hasRows
    ? [
        { id: "trending", label: "Trending" },
        { id: "gainers", label: "Gainers" },
        { id: "bought", label: "Most bought" },
        { id: "searched", label: "Searched" },
      ]
    : [{ id: "searched", label: "Searched" }];
  const tabName = tabs.find((t) => t.id === tab)?.label as string;
  const sorted = tab === "gainers" ? "chg" : tab === "bought" ? "traders" : null;

  // Phones: the tab row scrolls sideways, so a picked tab is brought fully into view (clear of the fade).
  const tabsBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = tabsBox.current?.querySelector<HTMLElement>('[role="tablist"]');
    const on = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!list || !on || list.scrollWidth <= list.clientWidth + 1) return;
    // Targets are the row's own snap positions (a tab's start at the 16px inset, or the end), so snapping never pulls it back.
    const left = on.offsetLeft;
    const right = left + on.offsetWidth;
    const max = list.scrollWidth - list.clientWidth;
    let to = list.scrollLeft;
    if (right > to + list.clientWidth - FADE) to = left - INSET;
    else if (left < to + INSET) to = left - INSET;
    to = Math.max(0, Math.min(to, max));
    if (Math.abs(to - list.scrollLeft) < 1) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left: to, behavior: still ? "auto" : "smooth" });
  }, [tab]);

  return (
    <section className="markets tile-frame max-lg:order-1" aria-label="Markets">
      <header className="pane-head gap-3 pr-3 pl-4">
        <h2 className="sr-only">Markets</h2>
        <div ref={tabsBox} className="flex min-w-0 flex-1">
          <CategoryTabs
            tabs={tabs}
            value={tab}
            onChange={setTab}
            label="Markets"
            className="min-w-0 flex-1 scroll-px-4 snap-x [&>button]:snap-start [&>button:last-of-type]:snap-end max-lg:scroll-pr-8 max-lg:pr-8 max-lg:[mask-image:linear-gradient(to_right,#000_calc(100%-32px),transparent)]"
          />
        </div>
        <div className="tools gap-2">
          {tab !== "searched" && active.size > 0 ? (
            <span className="num num-13 whitespace-nowrap text-ink-3 max-sm:hidden" aria-live="polite">
              {filtered.length} of {rows.length}
            </span>
          ) : null}
          <LensControl primary className="max-lg:hidden" />
          {tab !== "searched" && hasRows ? <FilterMenu rows={rows} active={active} onToggle={toggle} /> : null}
        </div>
      </header>

      <div className="pane-body" role="tabpanel" aria-label={tabName}>
        {tab === "searched" ? (
          message ? <p className="px-4 pt-3 text-label text-ink-3">{message}</p> : null
        ) : (
          <div className={clsx("gtable ticked [--rule-x:60px] lg:[--rule-x:96px]", COLS, hasLine ? COLS_XL_LINE : COLS_XL)}>
            {tab === "bought" && !walletsKnown ? null : (
              <p className="px-4 pt-3 pb-1 text-label text-ink-3 lg:hidden">
                {PHONE_CAPTION[tab]}, last <span className="num">{w}</span>
              </p>
            )}
            {/* One-line heads; each second line lives in its cell. Ticks mark each column's origin (right for figures, left for text). */}
            <div className="gt-head max-lg:hidden [@media(min-width:1024px)_and_(max-height:859px)]:h-8">
              <span>#</span>
              <span className="tl text-left">Token</span>
              {hasLine ? (
                <span className="col-spark">
                  <Term tip={PATH_TIP} align="center">
                    Last 24h
                  </Term>
                </span>
              ) : null}
              <span className={clsx(sorted === "chg" && "sorted")} aria-sort={sorted === "chg" ? "descending" : undefined}>
                <Term tip={CHANGE_TIP} align="right">
                  Change <span className="num">{w}</span>
                </Term>
                {sorted === "chg" ? <Sort /> : null}
              </span>
              <span>
                <Term tip={CAP_TIP} align="right">
                  Cap
                </Term>
              </span>
              <span className={clsx(sorted === "traders" && "sorted")} aria-sort={sorted === "traders" ? "descending" : undefined}>
                <Term tip={VOL_TIP} align="right">
                  Volume <span className="num">{w}</span>
                </Term>
                {sorted === "traders" ? <Sort /> : null}
              </span>
              <span>
                <Term tip={TRADES_TIP} align="right">
                  Trades
                </Term>
              </span>
              <span className="col-liq" title={LIQ_TIP}>
                Liq
              </span>
            </div>

            {tab === "bought" && !walletsKnown ? (
              <p className="px-4 py-4 text-label text-ink-3">Buyer and seller counts didn&rsquo;t load for this window, so nothing can be ranked by net buyers.</p>
            ) : shown.length ? (
              <ol>
                {shown.map((r, i) => (
                  <MarketLine
                    key={r.mint}
                    r={r}
                    index={i}
                    w={w}
                    maxVol={maxVol}
                    tab={tab}
                    hasLine={hasLine}
                    fresh={prev.fresh.has(r.mint)}
                    hiddenOnPhone={!showAll && i >= 10}
                  />
                ))}
              </ol>
            ) : (
              <p className="px-4 py-4 text-label text-ink-3">No trending token matches these filters.</p>
            )}

            {!showAll && shown.length > 10 && !(tab === "bought" && !walletsKnown) ? (
              <div className="px-4 pt-1 pb-4 lg:hidden">
                <button type="button" className="btn btn-quiet sm w-full" onClick={() => setShowAll(true)}>
                  Show all <span className="num">{shown.length}</span>
                </button>
              </div>
            ) : null}
          </div>
        )}
        <div hidden={tab !== "searched"}>{searched}</div>
      </div>
    </section>
  );
}

/** The sorted column's arrow, after its one-line head. */
function Sort() {
  return (
    <span className="sort" aria-hidden>
      ↓
    </span>
  );
}

/* ---------- Filter menu ---------- */

function FilterMenu({ rows, active, onToggle }: { rows: MarketRow[]; active: Set<Preset>; onToggle: (id: Preset, on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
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
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" className="preset edge-lit" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        Filter
        {active.size ? <span className="count">{active.size}</span> : null}
      </button>
      {open ? (
        <div id={id} role="group" aria-label="Filters" className="glass absolute top-[calc(100%+8px)] right-0 z-30 grid w-[248px] gap-1 rounded-ctl p-1.5 shadow-float">
          {PRESETS.map((p) => (
            <Toggle
              key={p.id}
              pressed={active.has(p.id)}
              onChange={(on) => onToggle(p.id, on)}
              count={rows.filter(p.test).length}
              title={p.title}
              className="flex w-full items-center justify-between text-left shadow-none"
            >
              {p.label}
            </Toggle>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Row ---------- */

function MarketLine({
  r,
  index,
  w,
  maxVol,
  tab,
  hasLine,
  fresh,
  hiddenOnPhone,
}: {
  r: MarketRow;
  index: number;
  w: W;
  maxVol: number;
  tab: Tab;
  /** The table has a Last 24h column (some row has LINE_MIN points) */
  hasLine: boolean;
  fresh: boolean;
  hiddenOnPhone: boolean;
}) {
  const s = r.w[w];
  const wallets = s.buyers != null && s.sellers != null;
  const traders = wallets ? s.buyers! + s.sellers! : null;
  const trades = s.buys != null && s.sells != null ? s.buys + s.sells : null;
  const p = maxVol > 0 && s.volume != null ? Math.min(1, s.volume / maxVol) : 0;
  const [entered, setEntered] = useState(!fresh);
  const flash = useFlash(r.cap);
  const ticker = r.symbol.trim().toUpperCase();
  const age = ageShort(r.ageHours);
  // Younger than the window: the change covers only the time since the pool opened, so it says how long.
  const young = r.ageHours != null && Number.isFinite(r.ageHours) && r.ageHours < WINDOW_HOURS[w] && !!age;
  const phoneWallets = tab === "bought" && wallets;
  const youngTitle = young ? `The pool opened ${age} ago, so this is its change since it opened` : undefined;

  return (
    <li className={clsx(hiddenOnPhone && "max-lg:hidden")}>
      <Link
        href={`/t/${r.mint}`}
        prefetch={false}
        className={clsx(
          "gt-row max-lg:min-h-[72px] max-lg:before:hidden",
          hasLine
            ? "max-lg:[grid-template-columns:minmax(0,1fr)_56px_92px] max-lg:[grid-template-areas:'tok_spark_cap'_'trd_trd_trd']"
            : "max-lg:[grid-template-columns:minmax(0,1fr)_auto] max-lg:[grid-template-areas:'tok_cap'_'trd_trd']",
          !entered && "row-in",
        )}
        style={{ "--p": p } as CSSProperties}
        onAnimationEnd={(e) => {
          if (e.animationName === "row-in") setEntered(true);
        }}
      >
        <span className="idx max-lg:hidden lg:py-1">{String(index + 1).padStart(2, "0")}</span>

        <span className="flex min-w-0 items-center gap-3 text-left max-lg:[grid-area:tok] max-lg:pt-2.5 max-lg:pb-0.5 max-lg:pl-4 lg:py-1">
          <TokenAvatar src={r.image} symbol={r.symbol || r.name} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-cell font-semibold text-ink">{r.name}</span>
            <span className="flex min-w-0 items-center gap-2 text-label text-ink-3">
              {ticker && ticker !== r.name.trim().toUpperCase() ? <span className="max-w-[45%] shrink-0 truncate">{ticker}</span> : null}
              <span className="truncate">{r.venue}</span>
              {age ? <span className="num shrink-0">{age}</span> : null}
            </span>
          </span>
        </span>

        {hasLine ? (
          <span className="col-spark max-lg:block max-lg:[grid-area:spark] max-lg:self-start max-lg:px-0 max-lg:pt-3.5 lg:py-1">
            <span className="ml-auto block h-9 w-[80px] max-lg:h-6 max-lg:w-14">
              <Line points={r.path} domainHours={24} minPoints={LINE_MIN} gapHours={2} fluid height={36} area={false} stroke={1.25} className="h-full" />
            </span>
          </span>
        ) : null}

        {/* Desk: the Change column, the table's only coloured text */}
        <span className={clsx("max-lg:hidden lg:py-1", tab === "gainers" && "sorted")} title={youngTitle}>
          <Signed value={s.change} className="p" />
          {young && s.change != null ? (
            <span className="s font-sans whitespace-nowrap">since open</span>
          ) : null}
        </span>

        <span className="max-lg:[grid-area:cap] max-lg:pt-2.5 max-lg:pr-4 lg:py-1">
          {r.cap != null ? (
            <span key={flash.key} className={clsx("p", flash.cls)} onAnimationEnd={flash.done}>
              {fmtCompactUsd(r.cap)}
              {r.capKind === "FDV" ? <span className="ml-1 font-sans text-label text-ink-3">FDV</span> : null}
            </span>
          ) : null}
          {/* Phones have no Change column: the change sits under the cap */}
          <span className="block lg:hidden" title={youngTitle}>
            {young && s.change != null ? (
              <span className="s">
                <Signed value={s.change} /> <span className="text-ink-3">{age}</span>
                <span className="sr-only">, since the pool opened</span>
              </span>
            ) : (
              <Signed value={s.change} className="s" />
            )}
          </span>
        </span>

        <span className={clsx("max-lg:hidden lg:py-1", tab === "bought" && "sorted")}>
          <span className="p">{fmtCompactUsd(s.volume)}</span>
          {tab === "bought" && wallets ? (
            <Counts left={s.buyers!} right={s.sellers!} className="s" />
          ) : traders != null ? (
            <span className="s">
              {fmtCountShort(traders)}
              <span className="font-sans max-xl:hidden"> traders</span>
            </span>
          ) : null}
        </span>

        <span className="max-lg:[grid-area:trd] max-lg:px-4 max-lg:pt-0 max-lg:pb-2.5 lg:py-1">
          {/* Desk: the total in ink, buys / sells in ink-2, and only the 3px split bar in green and red */}
          {trades != null ? (
            <span className="block max-lg:hidden">
              <span className="p leading-4">{fmtCountShort(trades)}</span>
              {trades > 0 ? (
                <>
                  <Counts left={s.buys!} right={s.sells!} className="s leading-4" />
                  <span className="mt-1.5 ml-auto block w-[72px]">
                    <SplitBar left={s.buys} right={s.sells} height={3} />
                  </span>
                </>
              ) : (
                <span className="s">No trades</span>
              )}
            </span>
          ) : null}
          {/* Phones: one split line with its unit and window; Most bought shows the wallets it ranks by */}
          {phoneWallets ? (
            <PhoneSplit left={s.buyers!} right={s.sellers!} unit="buyers / sellers" w={w} />
          ) : trades != null && trades > 0 ? (
            <PhoneSplit left={s.buys!} right={s.sells!} unit="trades" w={w} />
          ) : trades === 0 ? (
            <span className="block text-left text-label text-ink-3 lg:hidden">
              No trades, last <span className="num">{w}</span>
            </span>
          ) : null}
        </span>

        <span className="col-liq dim max-lg:hidden lg:py-1">
          <span className="p">{fmtCompactUsd(r.liquidity)}</span>
        </span>
      </Link>
    </li>
  );
}

/** "61K / 44K" in ink-2 with an ink-3 slash: the bar beside it carries the colour. */
function Counts({ left, right, className }: { left: number; right: number; className?: string }) {
  return (
    <span className={clsx("num whitespace-nowrap text-ink-2", className)}>
      {fmtCountShort(left)}
      <span className="text-ink-3"> / </span>
      {fmtCountShort(right)}
    </span>
  );
}

/** A phone row's split: bar, "61K / 44K" (up / down), then the unit word and window, which never drop. */
function PhoneSplit({ left, right, unit, w }: { left: number; right: number; unit: string; w: W }) {
  return (
    <span className="flex items-center gap-3 lg:hidden">
      <span className="block min-w-0 flex-1">
        <SplitBar left={left} right={right} height={3} />
      </span>
      <Counts left={left} right={right} className="num-13 shrink-0" />
      <span className="shrink-0 text-label whitespace-nowrap text-ink-3">
        {unit} <span className="num">{w}</span>
      </span>
    </span>
  );
}

/**
 * Value flash (spec 8.1): when a refetched value differs, its text colour
 * flashes up or down once. The class is dropped when the animation ends, so a
 * re-sort or tab switch that moves the row never replays it.
 */
function useFlash(value: number | null): { key: number; cls: string; done: () => void } {
  const [prev, setPrev] = useState(value);
  const [state, setState] = useState({ key: 0, cls: "" });
  if (!Object.is(prev, value)) {
    setPrev(value);
    if (prev != null && value != null && Number.isFinite(prev) && Number.isFinite(value) && prev !== value) {
      setState((s) => ({ key: s.key + 1, cls: value > prev ? "flash-up" : "flash-down" }));
    }
  }
  return { key: state.key, cls: state.cls, done: () => setState((s) => (s.cls ? { key: s.key, cls: "" } : s)) };
}
