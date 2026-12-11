"use client";

import clsx from "clsx";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Sheet } from "@/components/site/sheet";
import { CopyButton, QuietSelect, Toggle } from "@/components/ui/controls";
import { TokenAvatar } from "@/components/ui/primitives";
import { fmtCount, fmtPct, fmtUsd } from "@/lib/format";
import { LAUNCHPAD_LABEL, SCAN_POLL_MS, STRETCH_MIN, type LaunchpadId, type ScanCard, type ScanColumn, type ScanColumnId, type ScannerData } from "./types";
import "./scanner.css";

/**
 * The live scanner board: three columns (new pools, almost graduated,
 * graduated) fed by /api/scanner every 15 seconds while the tab is visible.
 *
 * Nothing jumps: cards keep their identity (keyed by pool), new ones fade in
 * at the top, and a column freezes its order while the pointer is over it or
 * it is scrolled away from the top, counting what is waiting ("3 new"). Ages
 * tick from one shared one-second clock. Filters (minimum liquidity,
 * launchpad, hide likely rugs) are kept in this browser's localStorage.
 *
 * Under 1024px a sticky segmented switch (with each column's count) picks
 * one full-width list. Because the list is part of the page there, a column
 * holds still once the page is scrolled into it, a card that changes height
 * above the reading position is compensated so nothing under the thumb
 * moves, and a "Show 3 new" button hanging under the switch lets the
 * waiting cards in. Phones (under 768px) move the filters into a bottom
 * sheet behind one "Filters" button.
 */

/** Below this width the columns stack behind the segmented switch and scroll with the page. */
const NARROW_MQ = "(max-width: 1023px)";
/** Phones: the filters move into a bottom sheet. */
const PHONE_MQ = "(max-width: 767px)";

const STORE_KEY = "scope.scanner.filters.v1";

type LaunchpadFilter = "all" | LaunchpadId;
type Filters = { minLiq: number; launchpad: LaunchpadFilter; hideFlagged: boolean };
const DEFAULT_FILTERS: Filters = { minLiq: 0, launchpad: "all", hideFlagged: true };

const LIQ_STEPS = [0, 1_000, 5_000, 10_000, 25_000, 50_000] as const;
/** "$1K", "$25K": the steps are whole thousands, so no decimal. */
const liqStep = (v: number) => `$${(v / 1000).toLocaleString("en-US")}K`;
const LIQ_OPTIONS = LIQ_STEPS.map((v) => ({ value: String(v), label: v === 0 ? "Any liquidity" : `Liquidity ${liqStep(v)}+` }));
const LIQ_SHORT = LIQ_STEPS.map((v) => ({ value: v, label: v === 0 ? "Any" : `${liqStep(v)}+` }));
const LAUNCHPAD_OPTIONS: { value: LaunchpadFilter; label: string }[] = [
  { value: "all", label: "All launchpads" },
  ...(Object.keys(LAUNCHPAD_LABEL) as LaunchpadId[]).map((id) => ({ value: id, label: LAUNCHPAD_LABEL[id] })),
];

const COLUMNS: { id: ScanColumnId; title: string; tab: string; blurb: string }[] = [
  { id: "new", title: "New pools", tab: "New", blurb: "Every DEX and launchpad. Age at right." },
  { id: "stretch", title: "Almost graduated", tab: "Almost", blurb: `Curves ${STRETCH_MIN}%+ to graduating, furthest first.` },
  { id: "graduated", title: "Graduated", tab: "Graduated", blurb: "Last 24h, newest first. Time since at right." },
];

/* ------------------------------------------------------------------ filters, persisted */

function readFilters(): Filters {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const v = JSON.parse(raw) as Partial<Filters>;
    return {
      minLiq: LIQ_STEPS.includes(v.minLiq as (typeof LIQ_STEPS)[number]) ? (v.minLiq as number) : DEFAULT_FILTERS.minLiq,
      launchpad: LAUNCHPAD_OPTIONS.some((o) => o.value === v.launchpad) ? (v.launchpad as LaunchpadFilter) : DEFAULT_FILTERS.launchpad,
      hideFlagged: typeof v.hideFlagged === "boolean" ? v.hideFlagged : DEFAULT_FILTERS.hideFlagged,
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

function useFilters(): [Filters, (patch: Partial<Filters>) => void] {
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  useEffect(() => {
    // Read once after hydration, so the server HTML and the first client render agree.
    const stored = readFilters();
    if (stored.minLiq !== DEFAULT_FILTERS.minLiq || stored.launchpad !== DEFAULT_FILTERS.launchpad || stored.hideFlagged !== DEFAULT_FILTERS.hideFlagged) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of this browser's saved filters
      setFilters(stored);
    }
  }, []);
  const update = useCallback((patch: Partial<Filters>) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked: the choice lasts for this visit */
      }
      return next;
    });
  }, []);
  return [filters, update];
}

/* ------------------------------------------------------------------ layout queries */

/** A media query's match, false on the server and during hydration (the server HTML is the wide shape; CSS does the visual switch). */
function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (cb: () => void) => {
        const mq = window.matchMedia(query);
        mq.addEventListener("change", cb);
        return () => mq.removeEventListener("change", cb);
      },
      [query],
    ),
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Where the stacked list starts being covered: the bottom edge of the sticky switch (under the top bar).
 * A list whose top is above this line has been scrolled into.
 */
function coverLine(sw: HTMLElement | null): number {
  return sw ? sw.getBoundingClientRect().bottom : 0;
}

/** When the page is scrolled into the stacked list, bring its top back to just under the switch (tab change, filter change). */
function snapToList(sw: HTMLElement | null, grid: HTMLElement | null) {
  if (!sw || !grid) return;
  const line = coverLine(sw);
  const top = grid.getBoundingClientRect().top;
  if (top < line - 1) window.scrollTo({ top: Math.max(0, window.scrollY + top - line), behavior: "instant" });
}

/* ------------------------------------------------------------------ one shared clock */

let clockNow = 0;
let clockTimer: number | undefined;
const clockListeners = new Set<() => void>();

function subscribeClock(cb: () => void) {
  clockListeners.add(cb);
  if (clockTimer === undefined) {
    clockNow = Date.now();
    clockTimer = window.setInterval(() => {
      clockNow = Date.now();
      clockListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clockListeners.delete(cb);
    if (!clockListeners.size && clockTimer !== undefined) {
      window.clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}

/** The current time, ticking each second. On the server and during hydration it is `fallback`. */
function useNow(fallback: number): number {
  const v = useSyncExternalStore(
    subscribeClock,
    () => clockNow || fallback,
    () => 0,
  );
  return v || fallback;
}

/** "42s", "7m", "3h 12m", "2d". */
function ago(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function utc(t: number): string {
  return new Date(t).toISOString().slice(11, 19);
}

const Age = memo(function Age({ t, fallback }: { t: number; fallback: number }) {
  const now = useNow(fallback);
  return <>{ago(now - t)}</>;
});

/* ------------------------------------------------------------------ live data */

type Live = { data: ScannerData; offset: number; failed: boolean; lastTry: number };

/** Keep a column's last good cards when a refresh of it fails, and say so. */
function mergeColumn(prev: ScanColumn, next: ScanColumn): ScanColumn {
  if (next.status === "ok" || prev.status !== "ok" || !prev.cards.length) return next;
  return { ...prev, note: `${next.note ?? "The last refresh failed."} Showing the last good read.` };
}

function useLive(initial: ScannerData, paused: boolean) {
  const [live, setLive] = useState<Live>({ data: initial, offset: 0, failed: false, lastTry: 0 });
  const lastTry = useRef(0);
  const initialRef = useRef(initial);

  useEffect(() => {
    if (paused) return;
    let stopped = false;
    let timer: number | undefined;
    let ctrl: AbortController | null = null;

    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, ms);
    };

    async function tick() {
      if (stopped) return;
      if (document.visibilityState !== "visible") return schedule(SCAN_POLL_MS);
      lastTry.current = Date.now();
      ctrl?.abort();
      ctrl = new AbortController();
      try {
        const res = await fetch("/api/scanner", { cache: "no-store", signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as ScannerData;
        if (stopped) return;
        const offset = Date.now() - next.servedAt;
        setLive((prev) => ({
          data: {
            ...next,
            columns: {
              new: mergeColumn(prev.data.columns.new, next.columns.new),
              stretch: mergeColumn(prev.data.columns.stretch, next.columns.stretch),
              graduated: mergeColumn(prev.data.columns.graduated, next.columns.graduated),
            },
          },
          offset,
          failed: false,
          lastTry: lastTry.current,
        }));
      } catch (e) {
        if (stopped || (e as Error).name === "AbortError") return;
        setLive((prev) => ({ ...prev, failed: true, lastTry: lastTry.current }));
        // A failed refresh tries again sooner than the normal period.
        return schedule(5000);
      }
      if (!stopped) schedule(SCAN_POLL_MS);
    }

    // Resuming after a pause or a long time away refreshes at once; a first read with a failed column retries soon; otherwise wait one period.
    // The first snapshot can be a cached read up to two minutes old (served while CoinGecko is re-read), so an old one is replaced soon.
    const first = initialRef.current;
    const failedFirst = !lastTry.current && Object.values(first.columns).some((c) => c.status === "unavailable");
    const staleFirst = !lastTry.current && Object.values(first.columns).some((c) => c.asOf > 0 && first.servedAt - c.asOf > 25_000);
    schedule(lastTry.current && Date.now() - lastTry.current > SCAN_POLL_MS ? 0 : failedFirst || staleFirst ? 3000 : SCAN_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastTry.current > SCAN_POLL_MS) schedule(0);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      ctrl?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [paused]);

  return live;
}

/* ------------------------------------------------------------------ board */

export function ScannerBoard({ initial }: { initial: ScannerData }) {
  const [paused, setPaused] = useState(false);
  const live = useLive(initial, paused);
  const [filters, setFilter] = useFilters();
  const [tab, setTab] = useState<ScanColumnId>("new");
  const [sheet, setSheet] = useState(false);
  const narrow = useMedia(NARROW_MQ);
  const phone = useMedia(PHONE_MQ);
  const switchRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const { data } = live;

  const views = useMemo(() => {
    const out = {} as Record<ScanColumnId, { cards: ScanCard[]; flagged: number; filtered: number }>;
    for (const { id } of COLUMNS) {
      const all = data.columns[id].cards;
      let flagged = 0;
      let filtered = 0;
      const cards: ScanCard[] = [];
      for (const c of all) {
        if (filters.minLiq > 0 && (c.liquidity ?? 0) < filters.minLiq) {
          filtered++;
          continue;
        }
        if (filters.launchpad !== "all" && c.launchpad !== filters.launchpad) {
          filtered++;
          continue;
        }
        if (c.level === "likely-rug") {
          flagged++;
          if (filters.hideFlagged) continue;
        }
        cards.push(c);
      }
      out[id] = { cards, flagged, filtered };
    }
    return out;
  }, [data, filters]);

  // The switch takes its glass and hairline only once it is stuck under the top bar (an attribute, so scrolling never re-renders).
  useEffect(() => {
    const sw = switchRef.current;
    if (!narrow || !sw) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const top = parseFloat(getComputedStyle(sw).top) || 0;
      sw.dataset.stuck = String(window.scrollY > 0 && sw.getBoundingClientRect().top <= top + 0.5);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      delete sw.dataset.stuck;
    };
  }, [narrow]);

  // A new tab or a new filter starts its list from the top, under the switch, as a native segmented view does.
  const pickTab = (id: ScanColumnId) => {
    snapToList(switchRef.current, gridRef.current);
    setTab(id);
  };
  const changeFilter = (patch: Partial<Filters>) => {
    if (narrow) snapToList(switchRef.current, gridRef.current);
    setFilter(patch);
  };

  const totalFlagged = views.new.flagged + views.stretch.flagged + views.graduated.flagged;
  const loaded = COLUMNS.map((c) => data.columns[c.id]).filter((c) => c.asOf > 0);
  // The oldest column read, on this browser's clock: "Updated" never claims more freshness than the stalest column.
  const oldest = loaded.length ? Math.min(...loaded.map((c) => c.asOf)) + live.offset : 0;
  const activeFilters = (filters.minLiq > 0 ? 1 : 0) + (filters.launchpad !== "all" ? 1 : 0) + (filters.hideFlagged ? 1 : 0);
  const okCols = COLUMNS.filter((c) => data.columns[c.id].status === "ok");
  const shownAll = okCols.reduce((n, c) => n + views[c.id].cards.length, 0);
  const totalAll = okCols.reduce((n, c) => n + data.columns[c.id].cards.length, 0);

  return (
    <div className="scan-board flex flex-col gap-6 max-sm:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 max-md:flex-nowrap max-md:gap-x-3">
        <div className="flex flex-wrap items-center gap-2 max-md:hidden">
          <QuietSelect label="Minimum liquidity" options={LIQ_OPTIONS} value={String(filters.minLiq)} onChange={(v) => changeFilter({ minLiq: Number(v) })} />
          <QuietSelect label="Launchpad" options={LAUNCHPAD_OPTIONS} value={filters.launchpad} onChange={(v) => changeFilter({ launchpad: v })} />
          <Toggle
            pressed={filters.hideFlagged}
            onChange={(v) => changeFilter({ hideFlagged: v })}
            count={totalFlagged || null}
            title="Hide cards with a strong likely-rug signal (a heuristic, not a verdict)"
          >
            Hide likely rugs
          </Toggle>
        </div>
        <button type="button" className="preset h-11 shrink-0 md:hidden" aria-haspopup="dialog" aria-expanded={sheet && phone} onClick={() => setSheet(true)}>
          Filters
          {activeFilters ? <span className="count">{activeFilters}</span> : null}
        </button>
        <Status oldest={oldest} fallback={data.servedAt} failed={live.failed} paused={paused} onPause={() => setPaused((p) => !p)} />
      </div>

      <div ref={switchRef} className="scan-switch-wrap lg:hidden">
        <ColumnSwitch
          value={tab}
          onChange={pickTab}
          counts={
            Object.fromEntries(
              COLUMNS.map((c) => {
                const st = data.columns[c.id].status;
                return [c.id, st === "ok" ? views[c.id].cards.length.toLocaleString("en-US") : st === "needs-key" ? "Needs key" : "Didn't load"];
              }),
            ) as Record<ScanColumnId, string>
          }
        />
      </div>

      <div ref={gridRef} className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        {COLUMNS.map((c) => (
          <Column
            key={c.id}
            spec={c}
            col={data.columns[c.id]}
            view={views[c.id]}
            hideFlagged={filters.hideFlagged}
            onFlagged={(hide) => changeFilter({ hideFlagged: hide })}
            onClearFilters={() => changeFilter({ minLiq: 0, launchpad: "all" })}
            filterKey={`${filters.minLiq}|${filters.launchpad}|${filters.hideFlagged}`}
            fallback={data.servedAt}
            narrow={narrow}
            switchRef={switchRef}
            className={clsx(tab !== c.id && "max-lg:hidden")}
          />
        ))}
      </div>

      <p className="text-[13px] leading-[18px] text-ink-3">{kolLine(data.kols.status)}</p>

      {sheet && phone ? (
        <FilterSheet filters={filters} onChange={changeFilter} onClose={() => setSheet(false)} flagged={totalFlagged} shown={shownAll} total={totalAll} />
      ) : null}
    </div>
  );
}

function kolLine(status: ScannerData["kols"]["status"]): string {
  if (status === "ok") return "KOL counts: kolscan.io wallets that bought in 24h (two or more), CoinGecko trades.";
  if (status === "pending") return "KOL counts are still loading and appear on a later refresh.";
  if (status === "needs-key") return "KOL counts need a CoinGecko Analyst key, so none are shown.";
  return "KOL counts didn't load from CoinGecko just now, so none are shown.";
}

function Status({ oldest, fallback, failed, paused, onPause }: { oldest: number; fallback: number; failed: boolean; paused: boolean; onPause: () => void }) {
  const now = useNow(fallback);
  return (
    <div className="flex min-w-0 items-center gap-4 text-[14px] leading-5 max-md:flex-1 max-md:justify-end max-md:gap-3">
      <span className="text-ink-3 max-md:min-w-0 max-md:text-right" aria-live="off">
        {failed ? <span className="text-ink-2">Refresh failed, retrying. </span> : null}
        {oldest ? (
          <>
            Updated <span className="num text-ink-2">{ago(now - oldest)}</span> ago
          </>
        ) : (
          "Nothing loaded yet"
        )}
        {paused ? <span className="text-ink-2">, paused</span> : null}
      </span>
      <button type="button" className="preset shrink-0 max-md:h-11" aria-pressed={paused} onClick={onPause}>
        {paused ? "Resume" : "Pause"}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ phone switch and filter sheet */

/**
 * The stacked layout's column switch: three segments, each with its column's name over the count it shows,
 * 52px tall. A tablist with roving focus (arrow keys, Home, End); each tab controls its column's pane.
 */
function ColumnSwitch({ value, onChange, counts }: { value: ScanColumnId; onChange: (id: ScanColumnId) => void; counts: Record<ScanColumnId, string> }) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = Math.max(0, COLUMNS.findIndex((c) => c.id === value));
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % COLUMNS.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + COLUMNS.length) % COLUMNS.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = COLUMNS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    onChange(COLUMNS[n].id);
    ref.current?.querySelector<HTMLElement>(`[data-col="${COLUMNS[n].id}"]`)?.focus();
  };
  return (
    <div ref={ref} role="tablist" aria-label="Scanner column" className="scan-switch" onKeyDown={onKeyDown}>
      {COLUMNS.map((c) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="tab"
            data-col={c.id}
            aria-selected={on}
            aria-controls={`scan-pane-${c.id}`}
            tabIndex={on ? 0 : -1}
            className="scan-seg"
            onClick={() => onChange(c.id)}
          >
            <span className="scan-seg-l">{c.title}</span>
            <span className="scan-seg-n num">{counts[c.id]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One filter in the sheet: a labelled group of large choice buttons, the chosen one lit. */
function Choices<T extends string | number>({
  label,
  options,
  value,
  onPick,
  cols,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onPick: (v: T) => void;
  cols: 2 | 3;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="scan-sheet-k">
        {label}
      </p>
      <div className={clsx("scan-opts", cols === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" className="scan-opt" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Phones: the three filters in a bottom sheet (site/sheet.tsx). Every choice applies at once; the aside counts what the board shows. */
function FilterSheet({
  filters,
  onChange,
  onClose,
  flagged,
  shown,
  total,
}: {
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  onClose: () => void;
  flagged: number;
  shown: number;
  total: number;
}) {
  const rugId = useId();
  const isDefault = filters.minLiq === DEFAULT_FILTERS.minLiq && filters.launchpad === DEFAULT_FILTERS.launchpad && filters.hideFlagged === DEFAULT_FILTERS.hideFlagged;
  return (
    <Sheet
      title="Filters"
      aside={
        <>
          <span className="num text-ink-2">{shown.toLocaleString("en-US")}</span> of <span className="num">{total.toLocaleString("en-US")}</span> shown
        </>
      }
      onClose={onClose}
    >
      <div className="scan-sheet">
        <Choices<number> label="Minimum liquidity" cols={3} options={LIQ_SHORT} value={filters.minLiq} onPick={(v) => onChange({ minLiq: v })} />
        <Choices<LaunchpadFilter> label="Launchpad" cols={2} options={LAUNCHPAD_OPTIONS} value={filters.launchpad} onPick={(v) => onChange({ launchpad: v })} />
        <div role="group" aria-labelledby={rugId}>
          <p id={rugId} className="scan-sheet-k">
            Likely rugs
          </p>
          <p className="mb-3 text-[14px] leading-5 text-ink-3">
            Cards with a strong likely-rug signal, a heuristic and not a verdict.{" "}
            {flagged ? (
              <>
                <span className="num text-ink-2">{flagged}</span> flagged right now.
              </>
            ) : (
              "None flagged right now."
            )}
          </p>
          <div className="scan-opts grid-cols-2">
            <button type="button" className="scan-opt" aria-pressed={filters.hideFlagged} onClick={() => onChange({ hideFlagged: true })}>
              Hide them
            </button>
            <button type="button" className="scan-opt" aria-pressed={!filters.hideFlagged} onClick={() => onChange({ hideFlagged: false })}>
              Show them
            </button>
          </div>
        </div>
        <button type="button" className="scan-reset" disabled={isDefault} onClick={() => onChange({ ...DEFAULT_FILTERS })}>
          Reset filters
        </button>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ column */

function Column({
  spec,
  col,
  view,
  hideFlagged,
  onFlagged,
  onClearFilters,
  filterKey,
  fallback,
  narrow,
  switchRef,
  className,
}: {
  filterKey: string;
  spec: (typeof COLUMNS)[number];
  col: ScanColumn;
  view: { cards: ScanCard[]; flagged: number; filtered: number };
  hideFlagged: boolean;
  onFlagged: (hide: boolean) => void;
  onClearFilters: () => void;
  fallback: number;
  /** Stacked under the switch, scrolling with the page (under 1024px) */
  narrow: boolean;
  switchRef: RefObject<HTMLDivElement | null>;
  className?: string;
}) {
  // Cards present at first paint don't animate; every later arrival fades in once.
  const [firstKeys] = useState(() => new Set(col.cards.map((c) => c.pool)));
  // The frozen order while the list is held, tagged with the filters it was taken under: a filter change ends the hold.
  const [held, setHeld] = useState<{ key: string; cards: ScanCard[] } | null>(null);
  const hold = held && held.key === filterKey ? held.cards : null;
  const setHold = (cards: ScanCard[] | null) => setHeld(cards ? { key: filterKey, cards } : null);
  const listRef = useRef<HTMLOListElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const pointerIn = useRef(false);
  // The reading position on a stacked list: the first card the switch doesn't cover, and where its top sat.
  const anchor = useRef<{ pool: string; top: number } | null>(null);

  const shown = useMemo(() => {
    if (!hold) return view.cards;
    const fresh = new Map(view.cards.map((c) => [c.pool, c]));
    return hold.map((c) => fresh.get(c.pool) ?? c);
  }, [hold, view.cards]);
  const waiting = useMemo(() => {
    if (!hold) return 0;
    const held = new Set(hold.map((c) => c.pool));
    return view.cards.filter((c) => !held.has(c.pool)).length;
  }, [hold, view.cards]);

  /** Wide panes scroll inside themselves; a stacked list scrolls with the page, so its "top" is its top edge clearing the sticky switch. */
  const atTop = () => {
    const list = listRef.current;
    if (!list) return true;
    if (!narrow) return list.scrollTop <= 4;
    return list.getBoundingClientRect().top >= coverLine(switchRef.current) - 4;
  };

  const capture = () => {
    anchor.current = null;
    const list = listRef.current;
    if (!list) return;
    const line = coverLine(switchRef.current);
    for (const li of Array.from(list.children) as HTMLElement[]) {
      const r = li.getBoundingClientRect();
      if (r.bottom > line && li.dataset.pool) {
        anchor.current = { pool: li.dataset.pool, top: r.top };
        return;
      }
    }
  };

  // Stacked lists: hold the order once the page is scrolled into the list, let go back at its top.
  const onPageScroll = useEffectEvent(() => {
    const list = listRef.current;
    if (!list) return;
    if (!list.getClientRects().length) {
      // Another tab's column is showing; this one starts from its top when it comes back.
      if (hold) setHold(null);
      return;
    }
    if (!atTop()) {
      if (!hold) setHold(view.cards);
      capture();
    } else if (hold && !pointerIn.current) setHold(null);
  });

  useEffect(() => {
    if (!narrow) return;
    let raf = 0;
    const on = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          onPageScroll();
        });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, [narrow]);

  // Keep the reading position on a held stacked list: when a card above it changes height (a new signal, a KOL count, a
  // wrapped line), scroll by the same amount so the card under the thumb stays put. Safari has no scroll anchoring of its own.
  useLayoutEffect(() => {
    if (!narrow || !hold) return;
    const a = anchor.current;
    const list = listRef.current;
    if (!a || !list || !list.getClientRects().length) return;
    const el = list.querySelector<HTMLElement>(`[data-pool="${CSS.escape(a.pool)}"]`);
    if (!el) return;
    const d = el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) >= 1) window.scrollBy({ top: d, behavior: "instant" });
    capture();
  });

  const release = () => {
    setHold(pointerIn.current ? view.cards : null);
    if (narrow) sectionRef.current?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "instant" : "smooth" });
    else listRef.current?.scrollTo({ top: 0 });
  };

  const headId = `scan-${spec.id}`;
  return (
    <section ref={sectionRef} id={`scan-pane-${spec.id}`} aria-labelledby={headId} className={clsx("scan-col", className)}>
      {narrow && waiting > 0 && col.status === "ok" ? (
        // Hangs under the sticky switch while the page is scrolled into this list.
        <div className="scan-fresh-slot">
          <button type="button" className="scan-fresh" onClick={release}>
            Show <span className="num">{waiting}</span> new
          </button>
        </div>
      ) : null}
      <header className="scan-head">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={headId} className="text-[18px] leading-6 font-semibold tracking-[-0.014em] text-ink-hi max-lg:sr-only">
            {spec.title}
          </h2>
          {col.status !== "ok" ? null : waiting > 0 ? (
            <button type="button" className="txt-btn min-h-0 text-ink-2 max-lg:hidden" onClick={release} title="The list holds still while your pointer is on it or it is scrolled">
              Show <span className="num">{waiting}</span> new
            </button>
          ) : (
            <span className="text-[13px] leading-[18px] text-ink-3 max-lg:hidden">
              <span className="num text-ink-2">{shown.length}</span> shown
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] leading-[18px] text-ink-3 max-lg:mt-0 max-lg:text-[14px] max-lg:leading-5">{spec.blurb}</p>
        {col.status === "ok" ? (
          // Always present, so the list never shifts when a count comes or goes.
          <div className="mt-1.5 flex min-h-7 flex-wrap items-center gap-x-4 max-md:mt-1 max-md:min-h-11">
            {view.flagged > 0 ? (
              <button type="button" className="txt-btn max-md:min-h-11" onClick={() => onFlagged(!hideFlagged)} title="Strong likely-rug signals: a heuristic, not a verdict">
                {hideFlagged ? `${view.flagged} likely ${view.flagged === 1 ? "rug" : "rugs"} hidden, show` : `Hide ${view.flagged} likely ${view.flagged === 1 ? "rug" : "rugs"}`}
              </button>
            ) : (
              <span className="text-[13px] leading-[18px] text-ink-3">No strong rug signals</span>
            )}
            {view.filtered > 0 ? (
              <button type="button" className="txt-btn max-md:min-h-11" onClick={onClearFilters}>
                {view.filtered} hidden by filters, clear
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {col.status !== "ok" ? (
        <p className="px-5 py-6 text-[14px] leading-5 text-ink-2 max-sm:px-4">{col.note ?? "This column didn't load."}</p>
      ) : (
        <ol
          ref={listRef}
          className="scan-list"
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            pointerIn.current = true;
            if (!hold) setHold(view.cards);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            pointerIn.current = false;
            if (atTop()) setHold(null);
          }}
          onScroll={() => {
            if (narrow) return;
            if (!atTop()) {
              if (!hold) setHold(view.cards);
            } else if (!pointerIn.current && hold) setHold(null);
          }}
        >
          {shown.length ? (
            shown.map((c) => <Card key={c.pool} c={c} column={spec.id} enter={!firstKeys.has(c.pool)} fallback={fallback} />)
          ) : (
            <li className="px-5 py-6 text-[14px] leading-5 text-ink-3 max-sm:px-4">
              {col.cards.length ? "Nothing here passes your filters right now." : spec.id === "stretch" ? `No bonding curve is past ${STRETCH_MIN}% right now.` : "Nothing here right now."}
            </li>
          )}
        </ol>
      )}
      {col.status === "ok" && col.note ? <p className="px-5 pt-3 pb-4 text-[13px] leading-[18px] text-ink-3 shadow-[inset_0_1px_0_var(--color-line)] max-sm:px-4">{col.note}</p> : null}
    </section>
  );
}

/* ------------------------------------------------------------------ card */

function Fig({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      <span className="text-ink-3">{label}</span> <span className="num text-ink">{children}</span>
    </span>
  );
}

function Change({ v, className }: { v: number; className?: string }) {
  return (
    <span className={clsx("whitespace-nowrap", className)}>
      <span className={clsx("num", v > 0 ? "text-up-mute" : v < 0 ? "text-down-mute" : "text-ink-2")}>{fmtPct(v)}</span> <span className="text-ink-3">1h</span>
    </span>
  );
}

const Card = memo(function Card({ c, column, enter, fallback }: { c: ScanCard; column: ScanColumnId; enter: boolean; fallback: number }) {
  const t = column === "graduated" ? (c.graduatedAt ?? c.createdAt) : c.createdAt;
  const tTitle = t == null ? undefined : column === "graduated" && c.graduatedAt ? `Graduated at ${utc(c.graduatedAt)} UTC` : `Pool created at ${utc(t)} UTC`;
  const showName = !!c.name && c.name.trim().toLowerCase() !== c.symbol.trim().toLowerCase();
  const old = c.createdAt != null && fallback - c.createdAt >= 3_600_000;
  const where = c.curvePool
    ? c.bonding != null
      ? `${c.venue} curve`
      : c.graduatedAt != null
        ? `${c.venue} curve, completed`
        : `${c.venue} curve`
    : c.graduatedAt != null
      ? `Graduated to ${c.venue}`
      : c.quote
        ? `${c.venue} pool, paired with ${c.quote}`
        : `${c.venue} pool`;
  const strong = c.level === "likely-rug";
  const hasTrades = c.buys1h != null && c.sells1h != null;
  const wallets = [c.buyers1h != null ? `${fmtCount(c.buyers1h)} buying wallets` : null, c.sellers1h != null ? `${fmtCount(c.sellers1h)} selling` : null].filter(Boolean).join(", ");
  return (
    <li data-pool={c.pool} className={clsx("scan-card max-sm:gap-3 max-sm:px-4", enter && "scan-enter")}>
      <TokenAvatar src={c.image} symbol={c.symbol} size={40} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <Link href={`/t/${c.mint}`} prefetch={false} className="scan-link scan-name min-w-0 truncate text-[15px] leading-5 font-semibold text-ink-hi">
            {showName ? c.name : c.symbol || c.mint.slice(0, 6)}
          </Link>
          {showName ? <span className="scan-name min-w-0 shrink-[2] truncate text-[14px] leading-5 text-ink-3">{c.symbol}</span> : null}
          {c.change1h != null ? <Change v={c.change1h} className="ml-auto shrink-0 pl-2 text-[14px] leading-5 sm:hidden" /> : null}
          {t != null ? (
            <span className={clsx("num shrink-0 pl-2 text-[14px] leading-5 text-ink-2", c.change1h != null ? "max-sm:pl-0 sm:ml-auto" : "ml-auto")} title={tTitle}>
              <Age t={t} fallback={fallback} />
            </span>
          ) : null}
        </div>

        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[14px] leading-5">
          {c.cap != null ? <Fig label={c.capKind}>{fmtUsd(c.cap)}</Fig> : null}
          {c.liquidity != null ? (
            <Fig label="Liq">{fmtUsd(c.liquidity)}</Fig>
          ) : c.curvePool ? (
            // CoinGecko reports no reserve for some fresh curves: say where the token sits rather than print a blank figure.
            <span className="whitespace-nowrap text-ink-3" title="CoinGecko reports no reserve for this bonding curve yet">
              On curve
            </span>
          ) : null}
          {c.vol1h != null ? <Fig label="Vol 1h">{fmtUsd(c.vol1h)}</Fig> : null}
          {c.change1h != null ? <Change v={c.change1h} className="ml-auto max-sm:hidden" /> : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-[18px] text-ink-3">
          {hasTrades ? (
            <span className="whitespace-nowrap" title={wallets ? `Last hour: ${wallets}` : undefined}>
              <span className="num text-ink-2">{fmtCount(c.buys1h)}</span> {c.buys1h === 1 ? "buy" : "buys"}, <span className="num text-ink-2">{fmtCount(c.sells1h)}</span>{" "}
              {c.sells1h === 1 ? "sell" : "sells"} 1h
            </span>
          ) : null}
          {old && c.vol24h != null ? (
            <span className="whitespace-nowrap">
              Vol 24h <span className="num text-ink-2">{fmtUsd(c.vol24h)}</span>
            </span>
          ) : null}
          {c.kols > 0 ? (
            <span className="whitespace-nowrap text-ink-2">
              <span className="num">{c.kols}</span> {c.kols === 1 ? "KOL" : "KOLs"} bought 24h
            </span>
          ) : null}
          <CopyButton value={c.mint} label="Copy CA" className="scan-over scan-copy ml-auto lg:min-h-0" />
        </div>

        {c.bonding != null ? (
          <div className="mt-2 flex items-center gap-3 text-[13px] leading-[18px] text-ink-3" title={`${c.bonding.toFixed(2)}% of the way to graduating (CoinGecko launchpad details)`}>
            <span className="scan-bar" data-near={c.bonding >= 90} role="presentation">
              <span style={{ width: `${c.bonding}%` }} />
            </span>
            <span className="shrink-0 whitespace-nowrap">
              <span className="num text-ink-2">{Math.floor(c.bonding)}%</span> bonded
            </span>
            <span className="min-w-0 truncate">{where}</span>
          </div>
        ) : (
          <p className="mt-1 truncate text-[13px] leading-[18px] text-ink-3">{where}</p>
        )}

        {c.signals.length ? (
          <p className={clsx("mt-1.5 text-[13px] leading-[18px]", strong ? "text-ink-2" : "text-ink-3")} title={c.signals.map((s) => s.detail).join(". ")}>
            {strong ? "Likely rug signals: " : c.signals.length > 1 ? "Signals: " : "Signal: "}
            {c.signals.map((s) => s.label).join(", ")}
          </p>
        ) : null}
      </div>
    </li>
  );
});
