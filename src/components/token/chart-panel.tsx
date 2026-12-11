"use client";

import dynamic from "next/dynamic";
import clsx from "clsx";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Segmented } from "@/components/ui/primitives";
import { Toggle, useHotkeys } from "@/components/ui/controls";
import { Price, fmtAxisPrice, fmtCompactUsd, priceParts } from "@/components/ui/figure";
import { useLens, type Window } from "@/components/site/lens";
import { DESK_LANE, TOUCH_LANE, layoutLane, placeOnCandles, snapTime, type LaneItem } from "@/components/chart/chip-layout";
import { buildEntries, catalystOf, entryOf, hhmm, monDay, type FeedEntry } from "@/components/chart/catalyst-index";
import { publishVisibleSpan, requestRowScroll } from "@/components/chart/visible-range";
import type { ChartHandle } from "@/components/chart/price-chart";
import { duration } from "@/lib/format";
import type { Candle, Catalyst } from "@/lib/types";
import {
  CHART_RANGES,
  RANGE_SECONDS,
  aggregateCandles,
  barWords,
  isThin,
  isWrapper,
  spanOf,
  unpackCapLine,
  unpackLine,
  type ChartRange,
  type OhlcvResponse,
} from "@/lib/ranges";
import type { TokenReport } from "@/lib/report";
import type { TradePlan } from "@/lib/analysis/trade-plan";
import { useDeskState, type DeskScrub } from "./desk-state";
import { CatalystLane, type LaneMarker, type TradeMarker } from "./lane-catalysts";

/**
 * The chart pane (docs/design-v4.md 5.10, 7.1, 7.3; design-v4-refined.md
 * 6.19 and 7): the page's one dial (`tile-dial`, neutral tone) holding the
 * toolbar (Range is the one standard segmented track; unit and style are
 * quiet; layers are neutral presets), the takeaway as a two-tone lede, the
 * engraved plot well with its source caption (the legend line: candle width,
 * closes or candles, GeckoTerminal) and the lens band named over its end,
 * High and Low labelled on the plot over the visible span, the catalyst lane
 * and the glass scrub readout. Selection and the hero scrub go through the
 * desk state, so the feed and the identity hero follow the chart and the
 * chart follows them.
 */

// The canvas loads on the client only; a same-size SVG sparkline of the same
// candles holds the plot until it mounts, so nothing shifts.
const PriceChart = dynamic(() => import("@/components/chart/price-chart").then((m) => m.PriceChart), { ssr: false });

const RANGE_LABEL: Record<ChartRange, string> = { "1D": "1D", "7D": "7D", "30D": "30D", "90D": "90D", "1Y": "1Y", All: "All" };
/** The range in words when the data covers all of it ("Down 5.4% over 7 days"); All is worded from its first candle. */
const RANGE_WORD: Record<ChartRange, string> = { "1D": "24h", "7D": "7 days", "30D": "30 days", "90D": "90 days", "1Y": "the past year", All: "" };
const RANGE_KEY: Record<ChartRange, string> = { "1D": "d", "7D": "w", "30D": "m", "90D": "q", "1Y": "y", All: "a" };
const WINDOW_SECONDS: Record<Window, number> = { "5m": 300, "1h": 3_600, "6h": 21_600, "24h": 86_400 };
const DAY = 86_400;
/** Narrowest bar spacing Candles mode draws, px: below it, neighbouring candles are merged exactly (2 hourly into one 2-hour). */
const MIN_BAR_PX = 3.5;
const SOURCE_NAME = { coingecko: "CoinGecko", geckoterminal: "GeckoTerminal" } as const;
const NO_SERIES: { candles: Candle[]; interval: number; source: "geckoterminal" } = { candles: [], interval: 3600, source: "geckoterminal" };
/** Left edge of the source caption, px from the well's edge (the glass readout's text starts at 20px when it covers it). */
const CAPTION_X = 12;

const fam = (f: Catalyst["family"]) => `var(--color-cat-${f})`;

/**
 * The token page's phone layout (under 1024px, the same breakpoint as its stacked panes). Phones get 44px
 * controls, the touch lane, and a tap in place of every hover: a pinned catalyst shows its candle in the
 * readout, since nothing on a phone can hover. False on the server and in the first client render.
 */
const PHONE_Q = "(max-width: 1023px)";
function subscribePhone(fn: () => void): () => void {
  const m = window.matchMedia(PHONE_Q);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}
function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_Q).matches,
    () => false,
  );
}

/**
 * One range's candles. `line` is the daily series behind weekly or monthly
 * candles, which Line mode draws instead. `caps` and `capLine` are the same
 * in CoinGecko's historical market cap (listed coins on 90D, 1Y and All), so
 * the MC axis never multiplies an old price by today's supply there.
 */
type Series = { candles: Candle[]; interval: number; source: OhlcvResponse["source"]; line?: Candle[]; caps?: Candle[]; capLine?: Candle[] };

/** One point of the plot for the readout and the hero: its time, price and cap (either can be unknown). */
type Point = { time: number; price: number | null; cap: number | null; volume: number };

/**
 * The ranges this token's history supports. A CoinGecko listing has the full
 * set (its price history runs back to the listing). Otherwise a range is
 * offered once the token has traded longer than the range before it, so a
 * three-day-old token gets 1D and 7D (which shows all three days) and never a
 * 90D button that would draw the same three days.
 */
function offeredRanges(r: TokenReport): ChartRange[] {
  if (r.info?.coingeckoId) return [...CHART_RANGES];
  const start = historyStart(r);
  const now = r.candles.at(-1)?.time ?? null;
  if (start == null || now == null) return ["1D", "7D", "30D", "90D"];
  const age = now - start;
  return CHART_RANGES.filter((g, i) => {
    if (g === "1D" || g === "7D") return true;
    const prev = RANGE_SECONDS[CHART_RANGES[i - 1]] ?? 0;
    return age > prev;
  });
}

/** When this token's trading began: the oldest pool's creation, or the first candle the page has. */
function historyStart(r: TokenReport): number | null {
  let t = r.candles[0]?.time ?? Infinity;
  for (const p of r.pools) {
    const c = p.createdAt ? Date.parse(p.createdAt) / 1000 : NaN;
    if (Number.isFinite(c) && c < t) t = c;
  }
  return Number.isFinite(t) ? t : null;
}

/**
 * The pool with the longest history among pools holding real liquidity (at
 * least $5K and 5% of the deepest pool), for ranges the main pool is too young
 * to fill. Null when that is the main pool.
 */
function historyPool(r: TokenReport): string | null {
  const live = r.pools.filter((p) => p.createdAt && Number.isFinite(Date.parse(p.createdAt)) && (p.reserveUsd ?? 0) > 0);
  const top = Math.max(0, ...live.map((p) => p.reserveUsd ?? 0));
  const deep = live.filter((p) => (p.reserveUsd ?? 0) >= Math.max(5_000, top * 0.05));
  const oldest = deep.sort((a, b) => Date.parse(a.createdAt!) - Date.parse(b.createdAt!))[0];
  return oldest && oldest.address !== r.mainPool?.address ? oldest.address : null;
}

/**
 * A hero scrub that names its own change. A chart candle carries "since
 * then" (how far the live price has moved from that candle's close); a
 * catalyst carries "move" (the move around the event). The identity hero
 * prints `word` under the change, so one slot never carries two meanings.
 */
type Scrub = NonNullable<DeskScrub> & { word: string }; // word is required here, optional in the shared type

export function ChartPanel({ r, levels }: { r: TokenReport; levels: TradePlan["levels"] }) {
  const desk = useDeskState();
  const { hovered, pinned, active, setHovered, setPinned, setScrub, layers, setLayer, setMobileTab } = desk;
  const { w: lensWindow } = useLens();
  const phone = usePhone();

  // A wrapper's supply is the wrapped amount (wSOL: about 13M SOL), so price times it is not a market cap: Price only.
  const wrapped = isWrapper(r.address, r.info?.coingeckoId);
  const hasCap = !wrapped && !!r.levelSupply && r.levelSupply > 0;
  const [style, setStyle] = useState<"line" | "candles">("line");
  const [unitPick, setUnit] = useState<"mc" | "price">("mc");
  const unit = hasCap && unitPick === "mc" ? "mc" : "price";
  const k = unit === "mc" ? (r.levelSupply as number) : 1;

  const token = r.address;
  const pool = r.mainPool?.address ?? null;
  const coin = r.info?.coingeckoId ?? null;
  const hist = useMemo(() => historyPool(r), [r]);
  const offered = useMemo(() => offeredRanges(r), [r]);

  // 7D comes with the page (GeckoTerminal hourly candles). A listed token whose onchain series is thin
  // (gaps, or under half the week) asks the route for 7D too, which answers with CoinGecko's.
  const initial = useMemo<Series | null>(
    () => (r.candles.length ? { candles: r.candles, interval: r.interval, source: "geckoterminal" } : null),
    [r.candles, r.interval],
  );
  const initialThin = !!coin && (!initial || isThin(initial.candles, initial.interval, RANGE_SECONDS["7D"]));
  const seed = useCallback((): Partial<Record<ChartRange, Series>> => (initial && !initialThin ? { "7D": initial } : {}), [initial, initialThin]);

  /*
   * Range state. `range` is the button that is selected; `shown` is the range whose candles are on the plot.
   * While a range loads, the plot keeps the last range it drew (dimmed) and every label (caption, takeaway,
   * readout) keeps describing what is drawn, so nothing ever names one range over another range's candles.
   * Each range is fetched once and kept, whatever is selected when it lands; a failed range is never kept,
   * so picking it again retries.
   */
  const [range, setRange] = useState<ChartRange>("7D");
  const [shown, setShown] = useState<ChartRange>("7D");
  const [series, setSeries] = useState<Partial<Record<ChartRange, Series>>>(seed);
  const [failed, setFailed] = useState<ChartRange | null>(null);
  // A new token (client navigation between token pages) starts over.
  const [forToken, setForToken] = useState(token);
  if (forToken !== token) {
    setForToken(token);
    setSeries(seed());
    setRange("7D");
    setShown("7D");
    setFailed(null);
  }
  if (series[range] && shown !== range) setShown(range);
  const display: ChartRange = series[range] ? range : shown;
  const data: Series = series[display] ?? initial ?? NO_SERIES;
  const loading = !series[range] && failed !== range && !!(initial || series[shown]);

  const cur = useRef({ token, range, shown });
  useLayoutEffect(() => {
    cur.current = { token, range, shown };
  });
  const inflight = useRef(new Map<string, Promise<void>>());
  const load = useCallback(
    (g: ChartRange): Promise<void> => {
      const key = `${token}:${g}`;
      const running = inflight.current.get(key);
      if (running) return running;
      const qs = new URLSearchParams({ token, range: g, ...(pool ? { pool } : {}), ...(hist ? { hist } : {}), ...(coin ? { coin } : {}) });
      const job = fetch(`/api/ohlcv?${qs}`)
        .then((res) => (res.ok ? (res.json() as Promise<OhlcvResponse>) : null))
        .then((d) => {
          if (cur.current.token !== token) return;
          if (!d?.candles?.length || !(d.interval > 0)) throw new Error("empty");
          const line = d.line?.points.length ? unpackLine(d.line) : undefined;
          const capLine = d.line?.points.length ? unpackCapLine(d.line) : undefined;
          const caps = d.caps?.length ? d.caps : undefined;
          setSeries((m) => ({
            ...m,
            [g]: { candles: d.candles, interval: d.interval, source: d.source, ...(line ? { line } : {}), ...(caps ? { caps } : {}), ...(caps && capLine ? { capLine } : {}) },
          }));
        })
        .catch(() => {
          if (cur.current.token !== token) return;
          // 7D still has the page's own candles: keep those rather than failing the default view.
          if (g === "7D" && initial) {
            setSeries((m) => ({ ...m, "7D": initial }));
            return;
          }
          if (cur.current.range !== g) return;
          setFailed(g);
          setRange(cur.current.shown);
        })
        .finally(() => inflight.current.delete(key));
      inflight.current.set(key, job);
      return job;
    },
    [token, pool, hist, coin, initial],
  );
  useEffect(() => {
    if (!series[range]) void load(range);
  }, [range, series, load]);
  // Pointing at the range buttons fetches the rest one after another (never a burst against the API's
  // rate limit), so the switch itself is instant. A range picked meanwhile joins its request in flight.
  const prefetched = useRef("");
  const prefetch = useCallback(() => {
    if (prefetched.current === token) return;
    prefetched.current = token;
    const todo = offered.filter((g) => !series[g]);
    void todo.reduce((p, g) => p.then(() => (cur.current.token === token ? load(g) : undefined)), Promise.resolve());
  }, [offered, series, load, token]);

  const pickRange = useCallback((v: ChartRange) => {
    setFailed(null);
    setRange(v);
  }, []);

  /* ---------------------------------------------------------------- candle width for the plot's size */

  // Candles mode merges neighbouring candles exactly when bars would be under MIN_BAR_PX apart (phones):
  // 168 hourly candles on a 260px plot become 56 three-hour candles. Line mode draws every close, and for
  // weekly or monthly candles it draws the daily closes they were built from.
  const plotRef = useRef<HTMLDivElement>(null);
  const [plotW, setPlotW] = useState(0);
  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setPlotW(Math.round(e.contentRect.width / 16) * 16));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const factor = style === "candles" && plotW && data.interval < 7 * DAY ? Math.ceil((data.candles.length * MIN_BAR_PX) / Math.max(120, plotW - 76)) : 1;
  /** The price series as drawn (the catalyst lane, trades and bands are placed on its times). */
  const drawn = useMemo<Series>(() => {
    if (style === "line") return data.line ? { candles: data.line, interval: DAY, source: data.source } : data;
    return factor > 1 ? { ...data, ...aggregateCandles(data.candles, data.interval, factor) } : data;
  }, [data, style, factor]);
  /** The same in CoinGecko's historical market cap, merged the same way, when the route sent it. */
  const capDrawn = useMemo<Series | null>(() => {
    if (!data.caps?.length) return null;
    if (style === "line") return data.capLine ? { candles: data.capLine, interval: DAY, source: data.source } : { candles: data.caps, interval: data.interval, source: data.source };
    return { ...(factor > 1 ? aggregateCandles(data.caps, data.interval, factor) : { candles: data.caps, interval: data.interval }), source: data.source };
  }, [data, style, factor]);
  /**
   * What the canvas plots. MC draws CoinGecko's historical caps where they exist (k 1, the candles are caps);
   * otherwise price times the report's supply (k), which the caption names as today's supply.
   */
  const capHist = unit === "mc" && !!capDrawn;
  const plot: Series = capHist && capDrawn ? capDrawn : drawn;
  const kPlot = capHist ? 1 : k;

  /* ---------------------------------------------------------------- catalysts on this series */

  const entries = useMemo(() => buildEntries(r.catalysts), [r.catalysts]);
  const times = useMemo(() => drawn.candles.map((c) => c.time), [drawn.candles]);
  const { barOf, hiddenCount } = useMemo(() => {
    const { placed, hidden } = placeOnCandles(r.catalysts, times, drawn.interval);
    return { barOf: new Map(placed.map((p) => [p.id, p.bar])), hiddenCount: hidden.length };
  }, [r.catalysts, times, drawn.interval]);
  /** Where an entry's marker goes on this series: its strongest event that has a bar here. */
  const markerBar = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) {
      if (barOf.has(e.anchor.id)) {
        m.set(e.id, barOf.get(e.anchor.id)!);
        continue;
      }
      const best = e.members.filter((c) => barOf.has(c.id)).sort((a, b) => b.weight - a.weight)[0];
      if (best) m.set(e.id, barOf.get(best.id)!);
    }
    return m;
  }, [entries, barOf]);

  const activeEntry = entryOf(entries, active);
  const pinnedEntry = entryOf(entries, pinned);

  /* ---------------------------------------------------------------- chart handle and relayout */

  const [handle, setHandle] = useState<ChartHandle | null>(null);
  const [tick, setTick] = useState(0);
  const handleRef = useRef<ChartHandle | null>(null);
  const onReady = useCallback((h: ChartHandle | null) => {
    handleRef.current = h;
    setHandle(h);
  }, []);
  const onLayout = useCallback(() => {
    setTick((t) => t + 1);
    publishVisibleSpan(handleRef.current?.visible() ?? null);
  }, []);
  useEffect(() => () => publishVisibleSpan(null), []);

  // Phones lay the lane out on 44px hit boxes 8px apart whenever the visible markers fit at that pitch;
  // a crowded lane keeps the desk's 30px pitch (each marker still 44px tall) so no marker leaves its bar.
  const { markers, laneSq } = useMemo<{ markers: LaneMarker[]; laneSq: number }>(() => {
    void tick; // positions follow pan, zoom and resize
    if (!handle || !layers.catalysts) return { markers: [], laneSq: DESK_LANE.sq };
    const byId = new Map(entries.map((e) => [e.id, e]));
    const items: LaneItem[] = [];
    for (const e of entries) {
      const bar = markerBar.get(e.id);
      if (bar == null) continue;
      const x = handle.barX(bar);
      if (x == null) continue;
      items.push({ id: e.id, x, label: e.label });
    }
    const w = handle.width();
    const inView = items.filter((i) => i.x >= 0 && i.x <= w).length;
    const geo = phone && inView * TOUCH_LANE.pitch <= w ? TOUCH_LANE : DESK_LANE;
    return { markers: layoutLane(items, w, geo).map((slot) => ({ entry: byId.get(slot.id)!, slot })), laneSq: geo.sq };
  }, [handle, tick, entries, markerBar, layers.catalysts, phone]);

  const tradeMarkers = useMemo<TradeMarker[]>(() => {
    void tick;
    if (!handle || !layers.trades) return [];
    const w = handle.width();
    const placed: TradeMarker[] = [];
    const xs: number[] = [];
    // Phones: each square's 44px hit box keeps 8px from the next one.
    const gap = phone ? TOUCH_LANE.pitch : 24;
    const edge = phone ? 22 : 11;
    // Biggest first; a trade whose square would overlap a bigger one stays in the Large trades tab.
    for (const [i, t] of r.whaleTrades.map((t, i) => [i, t] as const).sort((a, b) => b[1].usd - a[1].usd)) {
      const bar = snapTime(t.time, times, drawn.interval);
      if (bar == null) continue;
      const x = handle.barX(bar);
      if (x == null || x < edge || x > w - edge || xs.some((o) => Math.abs(o - x) < gap)) continue;
      xs.push(x);
      placed.push({ id: `${t.tx}:${i}`, at: x, side: t.kind, text: tradeText(t, r, drawn.interval, hasCap) });
    }
    return placed;
  }, [handle, tick, layers.trades, r, times, drawn.interval, hasCap, phone]);

  /* ---------------------------------------------------------------- scrub: readout and hero */

  const readoutRef = useRef<HTMLDivElement>(null);
  const scrubSrc = useRef<"hover" | "crosshair" | "trade" | null>(null);
  const hoverScrub = useRef<DeskScrub>(null);
  /** The previewed catalyst's candle, so the readout comes back to it when a scrub over the plot ends. */
  const hoverPoint = useRef<{ p: Point; interval: number } | null>(null);

  // A candle's cap: CoinGecko's historical figure when this range has one, else price times the report's supply.
  const capAt = useMemo(() => (capDrawn && hasCap ? new Map(capDrawn.candles.map((c) => [c.time, c.close])) : null), [capDrawn, hasCap]);
  const priceAt = useMemo(() => (capHist ? new Map(drawn.candles.map((c) => [c.time, c])) : null), [capHist, drawn]);
  /** A price candle as a point. */
  const pointOf = useCallback(
    (c: Candle): Point => ({ time: c.time, price: c.close, cap: capAt?.get(c.time) ?? (hasCap ? c.close * (r.levelSupply as number) : null), volume: c.volume }),
    [capAt, hasCap, r.levelSupply],
  );
  /** A plotted candle as a point: a cap candle is matched back to its price candle by time. */
  const plotPoint = useCallback(
    (c: Candle): Point => {
      if (!priceAt) return pointOf(c);
      const p = priceAt.get(c.time);
      return { time: c.time, price: p?.close ?? null, cap: c.close, volume: c.volume };
    },
    [priceAt, pointOf],
  );

  const scrubFor = useCallback(
    (p: Point, interval: number, move: number | null): Scrub => {
      const basis = !hasCap ? "Price" : r.mcIsFdv ? "FDV" : "Market cap";
      const when = whenPhrase(p.time, interval);
      const live = r.priceUsd;
      const sinceThen = live && live > 0 && p.price != null && p.price > 0 ? (live / p.price - 1) * 100 : null;
      const isMove = move != null && Number.isFinite(move);
      return {
        label: `${basis} ${when}`,
        cap: hasCap ? p.cap : null,
        price: p.price,
        change: isMove ? move : sinceThen,
        word: isMove ? "move" : "since then",
      };
    },
    [r.mcIsFdv, r.priceUsd, hasCap],
  );

  const writeReadout = useCallback(
    (p: Point | null, interval: number, text?: string) => {
      const el = readoutRef.current;
      if (!el) return;
      if (!p && !text) {
        el.dataset.on = "false";
        return;
      }
      el.replaceChildren(...(text ? [textNode(text, "text-ink")] : readoutNodes(p!, interval, r)));
      el.dataset.on = "true";
    },
    [r],
  );

  // Chart crosshair: the readout and the hero follow the hovered candle; leaving restores.
  const dataRef = useRef({ interval: plot.interval, plotPoint });
  useEffect(() => {
    dataRef.current = { interval: plot.interval, plotPoint };
  }, [plot.interval, plotPoint]);
  const onCrosshair = useCallback(
    (c: Candle | null) => {
      const interval = dataRef.current.interval;
      if (c) {
        const p = dataRef.current.plotPoint(c);
        scrubSrc.current = "crosshair";
        writeReadout(p, interval);
        setScrub(scrubFor(p, interval, null));
        return;
      }
      if (scrubSrc.current !== "crosshair") return;
      const back = hoverPoint.current;
      scrubSrc.current = back ? "hover" : null;
      writeReadout(back?.p ?? null, back?.interval ?? interval);
      setScrub(hoverScrub.current);
    },
    [scrubFor, setScrub, writeReadout],
  );

  /** The candle an event sits on: this series first, else the report's 7D series. */
  const candleFor = useCallback(
    (c: Catalyst): { candle: Candle; interval: number } | null => {
      const bar = barOf.get(c.id);
      if (bar != null) {
        const candle = drawn.candles.find((x) => x.time === bar);
        if (candle) return { candle, interval: drawn.interval };
      }
      const b7 = snapTime(c.time, r.candles.map((x) => x.time), r.interval);
      const candle = b7 == null ? undefined : r.candles.find((x) => x.time === b7);
      return candle ? { candle, interval: r.interval } : null;
    },
    [barOf, drawn, r.candles, r.interval],
  );

  // Hovering a marker or a feed row rewrites the hero to that candle; leaving restores the live values.
  // Phones can't hover, so there the pinned catalyst plays that part in the readout: a tap shows its candle, a
  // second tap clears it. A pin can stay for a long while, so it leaves the hero on the live figures (the
  // readout names the candle's time); a finger scrubbing the plot still moves the hero, as on the desk.
  const previewId = hovered ?? (phone ? pinned : null);
  useEffect(() => {
    const c = catalystOf(entries, previewId);
    const at = c ? candleFor(c) : null;
    if (c && at) {
      const p = pointOf(at.candle);
      const s = hovered ? scrubFor(p, at.interval, c.move ?? null) : null;
      hoverScrub.current = s;
      hoverPoint.current = { p, interval: at.interval };
      if (scrubSrc.current === "crosshair") return;
      scrubSrc.current = "hover";
      writeReadout(p, at.interval);
      setScrub(s);
      return;
    }
    hoverScrub.current = null;
    hoverPoint.current = null;
    if (scrubSrc.current === "hover") {
      scrubSrc.current = null;
      writeReadout(null, drawn.interval);
      setScrub(null);
    }
  }, [previewId, hovered, entries, candleFor, pointOf, scrubFor, setScrub, writeReadout, drawn.interval]);

  const [hoverTrade, setHoverTrade] = useState<TradeMarker | null>(null);
  const onTradeHover = useCallback(
    (t: TradeMarker | null) => {
      setHoverTrade(t);
      if (t) {
        scrubSrc.current = "trade";
        writeReadout(null, 0, t.text);
      } else if (scrubSrc.current === "trade") {
        const back = hoverPoint.current;
        scrubSrc.current = back ? "hover" : null;
        writeReadout(back?.p ?? null, back?.interval ?? 0);
      }
    },
    [writeReadout],
  );

  /* ---------------------------------------------------------------- pin: centre the chart on it */

  const onLaneHover = useCallback((e: FeedEntry | null) => setHovered(e ? e.id : null), [setHovered]);
  // A click or tap pins the marker, a second one unpins it (phones too: the chart stays in view, and the
  // note under the lane offers the jump to its row in the Why tab).
  const onLanePin = useCallback((e: FeedEntry) => setPinned(pinned === e.id ? null : e.id), [pinned, setPinned]);
  const readWhy = useCallback(
    (id: string) => {
      setMobileTab("why");
      requestRowScroll(id);
    },
    [setMobileTab],
  );

  // A new pin (a click, J/K, or a #c= link) scrolls the chart to it when it is out of view.
  const centred = useRef<string | null>(null);
  useEffect(() => {
    if (!pinned) {
      centred.current = null;
      return;
    }
    if (centred.current === pinned || !handle) return;
    const e = entryOf(entries, pinned);
    const c = catalystOf(entries, pinned);
    if (!e || !c) {
      centred.current = pinned;
      return;
    }
    const bar = barOf.get(c.id) ?? markerBar.get(e.id);
    if (bar == null) {
      // Not on this range's candles. The 7D series carries every catalyst, so go there.
      if (display !== "7D" && r.candles.length) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the pin to the range that holds it
        pickRange("7D");
        return;
      }
      centred.current = pinned;
      return;
    }
    if (!handle.isVisible(bar)) handle.centerOn(bar);
    centred.current = pinned;
  }, [pinned, handle, entries, barOf, markerBar, display, r.candles.length, pickRange]);

  /* ---------------------------------------------------------------- keys */

  const tradeCount = r.whaleTrades.length;
  const levelCount = levels.filter((l) => l.price > 0).length;
  // One count everywhere: the entries the lane and the feed show (a cluster counts once), not the raw events.
  const catalystCount = entries.length;
  // J/K walk the feed top to bottom: each single entry, and each event of a cluster in turn.
  const sequence = useMemo(() => entries.flatMap((e) => (e.cluster ? e.members.map((m) => m.id) : [e.id])), [entries]);
  const step = useCallback(
    (dir: 1 | -1) => {
      if (!sequence.length) return;
      const cur = pinned ?? hovered;
      let i = cur ? sequence.indexOf(cur) : -1;
      if (i < 0 && cur) {
        // A cluster id sits just before its first event.
        const e = entryOf(entries, cur);
        const first = e ? sequence.indexOf(e.members[0].id) : -1;
        if (first >= 0) i = dir > 0 ? first - 1 : first;
      }
      const next = i < 0 && !cur ? (dir > 0 ? 0 : sequence.length - 1) : Math.min(sequence.length - 1, Math.max(0, i + dir));
      setPinned(sequence[next]);
    },
    [sequence, entries, pinned, hovered, setPinned],
  );
  useHotkeys({
    ...Object.fromEntries(offered.map((g) => [RANGE_KEY[g], () => pickRange(g)])),
    ...(catalystCount ? { c: () => setLayer("catalysts", !layers.catalysts) } : {}),
    ...(tradeCount ? { t: () => setLayer("trades", !layers.trades) } : {}),
    ...(levelCount ? { l: () => setLayer("levels", !layers.levels) } : {}),
    j: () => step(1),
    k: () => step(-1),
  });

  /* ---------------------------------------------------------------- wipe on range or type change */

  const dataKey = `${display}:${plot.interval}:${plot.candles.length}:${plot.source}:${style}`;
  const lastKey = useRef(dataKey);
  useEffect(() => {
    if (lastKey.current === dataKey) return;
    lastKey.current = dataKey;
    const el = plotRef.current;
    if (!el || loading) return;
    el.classList.remove("wipe");
    void el.offsetWidth; // restart the animation
    el.classList.add("wipe");
  }, [dataKey, loading]);

  /* ---------------------------------------------------------------- overlays */

  const showCat = layers.catalysts && catalystCount > 0;
  const showTrades = layers.trades && tradeCount > 0;
  void tick; // overlay positions below read the chart, which moves on pan and zoom

  const guides: { key: string; x: number }[] = [];
  const bands: { key: string; left: number; width: number; color: string }[] = [];
  if (handle && showCat && activeEntry) {
    const w = handle.width();
    const focus = activeEntry.cluster && active === activeEntry.id ? activeEntry.members : [catalystOf(entries, active) ?? activeEntry.anchor];
    for (const c of focus) {
      const bar = barOf.get(c.id);
      const x = bar == null ? null : handle.barX(bar);
      if (x != null && x >= 0 && x <= w) guides.push({ key: c.id, x });
      if (c.startTime != null && c.endTime != null) {
        const a = handle.timeToX(c.startTime);
        const b = handle.timeToX(c.endTime);
        if (a != null && b != null) {
          const left = Math.max(0, Math.min(a, b));
          const right = Math.min(w, Math.max(a, b));
          if (right > left) bands.push({ key: c.id, left, width: right - left, color: `color-mix(in oklab, ${fam(c.family)} 8%, transparent)` });
        }
      }
    }
  }
  if (handle && hoverTrade) guides.push({ key: hoverTrade.id, x: hoverTrade.at });

  // The lens window band at the plot's right edge (v4 7.3; drawn as the refined `.band-24h`, 7.5).
  // Daily and wider candles: the lens window is inside the last bar, so there is no band to draw.
  let windowBand: { left: number; width: number } | null = null;
  if (handle && drawn.candles.length && drawn.interval < DAY) {
    const first = drawn.candles[0].time;
    const end = drawn.candles[drawn.candles.length - 1].time + drawn.interval;
    const a = handle.timeToX(Math.max(first, end - WINDOW_SECONDS[lensWindow]));
    const b = handle.timeToX(end);
    const w = handle.width();
    if (a != null && b != null) {
      const left = Math.max(0, a);
      const right = Math.min(w, b);
      if (right > left - 2 && right > 0 && left < w) windowBand = { left: Math.min(left, right - 2), width: Math.max(2, right - left) };
    }
  }

  /* ---------------------------------------------------------------- High and Low on the plot (7.4) */

  const extremes = handle && plot.candles.length > 1 ? extremesOf(handle, plot.candles, kPlot, style, unit, !phone) : null;

  /* ---------------------------------------------------------------- source caption and band label */

  // What the plot is drawn from, said once in the well's top margin (TradingView's legend line): the
  // candle width, whether the line is closes or full candles, and the source. The glass readout covers it
  // while it scrubs, so one corner never shows two things.
  // The MC axis says what it is: CoinGecko's historical market cap, or price times today's supply (which is
  // not a historical market cap; tokens burn, unlock and inflate).
  const bar = barWords(plot.interval);
  const what = style === "line" ? "closes" : "candles";
  const src = SOURCE_NAME[plot.source];
  const basisWord = r.levelLabel === "FDV" ? "FDV" : "MC";
  const captionLong = capHist
    ? `${bar.long} ${what}, CoinGecko market cap`
    : unit === "mc"
      ? `${bar.long} ${what}, ${src}, ${basisWord} at today's supply`
      : `${bar.long} ${what}, ${src}`;
  const captionShort = capHist ? `${bar.short} ${what}, CoinGecko MC` : unit === "mc" ? `${bar.short} ${what}, ${basisWord} at today's supply` : `${bar.short} ${what}, ${src}`;
  // The lens band is named over its right end ("Last 24h"), unless it would run into the caption.
  // Widths are estimated at 13px (about 7px a character), which errs on the side of hiding the label.
  const bandLabel = `Last ${lensWindow}`;
  const canvasW = handle?.width() ?? 0;
  const captionEnd = CAPTION_X + Math.ceil((canvasW < 400 ? captionShort : captionLong).length * 7.2);
  const showBandLabel = !!windowBand && windowBand.left + windowBand.width - bandLabel.length * 7.2 - 4 > captionEnd + 12;

  /* ---------------------------------------------------------------- takeaway */

  // The takeaway describes what is plotted: the cap candles in MC when they exist, else the price candles.
  const summed = useMemo<Series>(() => (capHist && data.caps ? { candles: data.caps, interval: data.interval, source: data.source } : data), [capHist, data]);
  const summary = useMemo(() => summarize(summed, display, kPlot, unit), [summed, display, kPlot, unit]);

  // 28px toggles so the summary row holds to its 32px (5.10) on the desk; phones get 44px touch targets.
  const toggleCls = "lg:h-7 lg:leading-7 max-lg:h-11";
  const toggles = (
    <>
      {catalystCount ? (
        <Toggle pressed={layers.catalysts} onChange={(v) => setLayer("catalysts", v)} count={catalystCount} title="Catalysts (C)" className={toggleCls}>
          Catalysts
        </Toggle>
      ) : null}
      {tradeCount ? (
        <Toggle pressed={layers.trades} onChange={(v) => setLayer("trades", v)} count={tradeCount} title="Large trades (T)" className={toggleCls}>
          Large trades
        </Toggle>
      ) : null}
      {levelCount ? (
        <Toggle pressed={layers.levels} onChange={(v) => setLayer("levels", v)} count={levelCount} title="Levels (L)" className={toggleCls}>
          Levels
        </Toggle>
      ) : null}
    </>
  );

  const historyFailed = r.coverage.degraded.includes("candles");
  const hasData = data.candles.length > 0;

  return (
    // On the desk the pane's height is set by the grid, so it can be a size container: under 320px tall
    // (the E split) the summary row steps aside and the lane drops to bare stems, leaving the plot room.
    // The page's one dial (2.7): neutral tone, so the wash stays clear and only the corner arcs and lit edge read.
    <section
      id="chart"
      className="tile-dial @container flex h-full min-h-0 scroll-mt-16 flex-col pb-1.5 lg:[container:chart/size]"
      style={{ "--tone": "transparent" } as CSSProperties}
      aria-label={`${r.symbol} chart`}
    >
      {/*
        Phones: two rows of 44px targets. Range is a full-width track (six options at about 54px each); the axis
        and chart-type choices share the second row, one at each end. The range row scrolls inside itself if a
        narrow screen ever can't hold it, never the page.
      */}
      <header className="pane-head flex-wrap gap-y-2 py-1.5 max-lg:gap-y-1 max-lg:px-3 max-lg:pt-3 max-lg:pb-1">
        {/* Pointing at (or tabbing into) the range control prefetches the other ranges. */}
        <div onPointerEnter={prefetch} onFocusCapture={prefetch} className="min-w-0 max-lg:w-full max-lg:overflow-x-auto">
          <Segmented
            options={offered.map((g) => ({ value: g, label: RANGE_LABEL[g] }))}
            value={range}
            onChange={pickRange}
            label="Range"
            className="max-lg:h-11 max-lg:w-full max-lg:py-0"
          />
        </div>
        <div className="ml-auto flex items-center gap-6 pr-1 max-lg:ml-0 max-lg:w-full max-lg:justify-between max-lg:px-1">
          {hasCap ? (
            <Segmented
              options={[
                { value: "mc", label: r.levelLabel === "FDV" ? "FDV" : "MC" },
                { value: "price", label: "Price" },
              ]}
              value={unit}
              onChange={setUnit}
              size="sm"
              label="Axis"
              className="quiet max-lg:h-11 max-lg:[&>button]:min-w-11"
            />
          ) : null}
          <Segmented
            options={[
              { value: "line", label: "Line" },
              { value: "candles", label: "Candles" },
            ]}
            value={style}
            onChange={setStyle}
            size="sm"
            label="Chart type"
            className="quiet max-lg:h-11 max-lg:[&>button]:min-w-11"
          />
        </div>
      </header>

      {hasData && summary ? (
        <div className="flex min-h-10 shrink-0 items-center gap-4 px-4 lg:h-9 lg:min-h-9 [@container_chart_(max-height:319px)]:hidden">
          {/* The takeaway as a two-tone lede; High and Low live on the plot, with this sr-only copy for screen readers. */}
          <p className="lede sm min-w-0 flex-1 truncate">
            {summary.lede}
            <span className="sr-only"> {summary.sr}</span>
          </p>
          <div className="flex shrink-0 items-center gap-1.5 max-lg:hidden">{toggles}</div>
        </div>
      ) : null}

      {failed ? (
        <div className="reg-l mx-1.5 mb-1.5 shrink-0 px-3 py-2" role="status">
          <p>
            Couldn&apos;t load {failed} candles. Showing {shown} instead; pick {failed} again to retry.
          </p>
        </div>
      ) : null}

      {/*
        The plot well (M5, 6px inset, radius 8). The canvas starts 22px down, leaving a top margin for the source
        caption (the legend line) and the lens band's label. v5 retired the plus-shaped registration marks (D10),
        so the well carries no marks. `isolate` keeps every overlay's z-index inside the well.
      */}
      <div
        ref={plotRef}
        className={clsx(
          "well relative isolate mx-1.5 min-h-0 flex-1 overflow-hidden max-lg:h-[300px] max-lg:flex-none",
          "transition-opacity duration-[var(--dur-fast)]",
          loading && "opacity-60",
          !hasData && "max-lg:h-[160px]",
        )}
        onPointerLeave={() => onCrosshair(null)}
      >
        {hasData ? (
          <>
            {/* The plot box: the canvas and everything placed in its coordinates. */}
            <div className="absolute inset-x-0 top-[22px] bottom-0">
              {/* Under the canvas: the lens window band and catalyst bands (the canvas is transparent). */}
              <div className="pointer-events-none absolute inset-0" aria-hidden>
                {windowBand ? (
                  <div className="band-24h transition-[left,width] duration-[var(--dur-state)]" style={{ left: windowBand.left, width: windowBand.width }} />
                ) : null}
                {bands.map((b) => (
                  <div key={`band-${b.key}`} className="absolute inset-y-0" style={{ left: b.left, width: b.width, background: b.color }} />
                ))}
              </div>
              {handle ? null : <SkeletonLine candles={plot.candles} />}
              <PriceChart
                candles={plot.candles}
                interval={plot.interval}
                style={style}
                source={plot.source}
                unit={unit}
                k={kPlot}
                levelK={k}
                levels={levels}
                showLevels={layers.levels}
                onReady={onReady}
                onLayout={onLayout}
                onCrosshair={onCrosshair}
              />
              <div className="pointer-events-none absolute inset-0 z-[2]" aria-hidden>
                {guides.map((g) => (
                  <div key={`guide-${g.key}`} className="vguide" style={{ left: Math.round(g.x) }} />
                ))}
                {extremes ? (
                  <>
                    <span className="extreme" data-side="hi" data-flip={extremes.hi.flip || undefined} style={{ left: extremes.hi.x, top: extremes.hi.y }}>
                      High <b>{extremes.hi.label}</b>
                    </span>
                    <span className="extreme" data-side="lo" data-flip={extremes.lo.flip || undefined} style={{ left: extremes.lo.x, top: extremes.lo.y }}>
                      Low <b>{extremes.lo.label}</b>
                    </span>
                  </>
                ) : null}
              </div>
              {showBandLabel && windowBand ? (
                // Over the band's right end, in the well's top margin: what the lighter stretch is.
                <span
                  className="pointer-events-none absolute -top-5 z-[2] text-label whitespace-nowrap text-ink-3 transition-[right] duration-[var(--dur-state)]"
                  style={{ right: `calc(100% - ${Math.round(windowBand.left + windowBand.width)}px)` }}
                  aria-hidden
                >
                  {bandLabel}
                </span>
              ) : null}
            </div>
            {/* The source caption (the legend line), in the margin above the canvas; the glass readout covers it while scrubbing. */}
            <p className="pointer-events-none absolute top-0.5 z-[2] text-label whitespace-nowrap text-ink-3" style={{ left: CAPTION_X }}>
              <span className="@max-[488px]:hidden">{captionLong}</span>
              <span className="hidden @max-[488px]:inline">{captionShort}</span>
            </p>
            <div
              ref={readoutRef}
              data-on="false"
              aria-hidden
              className={clsx(
                "glass pointer-events-none absolute top-2 left-2 z-[3] flex max-w-[calc(100%-92px)] flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-[10px] px-3 py-2",
                "text-label text-ink-3 opacity-0 transition-opacity duration-[var(--dur-fast)] data-[on=true]:opacity-100 [&>span]:whitespace-nowrap",
              )}
            />
          </>
        ) : (
          <div className="flex h-full items-center justify-center p-4">
            <div className="reg-l max-w-[360px] text-center">
              <p>{historyFailed ? "Price history didn't load. Reload in a minute to retry." : "No price history for this token yet."}</p>
            </div>
          </div>
        )}
      </div>

      {hasData ? (
        <CatalystLane
          markers={markers}
          trades={tradeMarkers}
          showCatalysts={showCat}
          showTrades={showTrades}
          activeEntryId={activeEntry?.id ?? null}
          pinnedEntryId={pinnedEntry?.id ?? null}
          hoveredTradeId={hoverTrade?.id ?? null}
          onHover={onLaneHover}
          onPin={onLanePin}
          onTradeHover={onTradeHover}
          touch={phone}
          sq={laneSq}
        />
      ) : null}

      {/* Phones: what the pinned marker is, with the jump to its row in the Why tab (the desk shows the feed beside the chart). */}
      {hasData && phone && showCat && pinnedEntry ? (
        <div className="flex items-center gap-3 pt-1 pr-1.5 pl-3">
          <p className="line-clamp-2 min-w-0 flex-1 text-body text-ink-2">{pinnedEntry.title}</p>
          <button type="button" className="txt-btn min-h-11 shrink-0 px-2 text-ink-2" onClick={() => readWhy(pinned ?? pinnedEntry.id)}>
            Read why
          </button>
        </div>
      ) : null}

      {/*
        Phones: the layer toggles, and the TradingView credit at the row's end. The canvas mark is hidden under
        1024px (it sat in the scrub area, see price-chart.tsx), so this 44px link carries the licence's credit.
      */}
      {hasData ? (
        <div className="flex flex-wrap items-center gap-2 px-3 pt-2 pb-1.5 lg:hidden">
          {toggles}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener" className="txt-btn ml-auto min-h-11 px-2 -mr-2">
            Chart by TradingView
          </a>
        </div>
      ) : null}

      {hasData && hiddenCount ? (
        <p className="shrink-0 px-4 pt-1.5 text-label text-ink-3">
          <span className="num">{hiddenCount}</span> {hiddenCount === 1 ? "event falls" : "events fall"} in a stretch with no trades on this chart, so{" "}
          {hiddenCount === 1 ? "it's" : "they're"} in the feed but not marked here.
        </p>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ takeaway */

/**
 * The takeaway lede ("<b>Down 5.4%</b> over 7 days", the figure in its
 * direction's colour) from the loaded candles, from the first open to the
 * last close, with the span the candles actually cover: the range's own word
 * when they fill at least 90% of it, otherwise the real span plus a grey note
 * saying where the data starts ("over 2 days  Data starts Dec 2"), so a
 * two-day-old token's 30D view never reads as a 30-day figure. All is worded
 * from its first candle ("since Apr 2020"). An sr-only sentence names the
 * high and low (the on-plot labels are aria-hidden).
 */
function summarize(data: Series, range: ChartRange, k: number, unit: "mc" | "price"): { lede: ReactNode; sr: string } | null {
  const cs = data.candles;
  if (!cs.length) return null;
  const first = cs[0];
  const last = cs[cs.length - 1];
  const span = spanOf(cs, data.interval);
  const want = RANGE_SECONDS[range];
  const full = want == null || span >= want * 0.9;
  const word = range === "All" ? `since ${monthYear(first.time)}` : full ? `over ${RANGE_WORD[range]}` : `over ${duration(span * 1000)}`;
  const note = full ? null : `Data starts ${data.interval >= DAY ? dayYear(first.time, last.time) : `${hhmm(first.time)} UTC ${monDay(first.time)}`}`;
  let hi = -Infinity;
  let lo = Infinity;
  for (const c of cs) {
    if (c.high > hi) hi = c.high;
    if (c.low > 0 && c.low < lo) lo = c.low;
  }
  const ch = first.open > 0 ? (last.close / first.open - 1) * 100 : null;
  // 5.2: one decimal under 100, none from 100 up, with thousands separators ("1,208%").
  const digits = ch != null && Math.abs(ch) >= 100 ? 0 : 1;
  const zero = ch == null || Number(Math.abs(ch).toFixed(digits)) === 0;
  const pct = ch == null ? null : Math.abs(ch).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const fmt = (v: number) => (unit === "mc" ? fmtCompactUsd(v * k) : fmtAxisPrice(v, "price"));
  const sr = [Number.isFinite(hi) ? `High ${fmt(hi)}` : null, Number.isFinite(lo) ? `low ${fmt(lo)}` : null].filter(Boolean).join(", ");
  const tail = note ? <span className="ml-3 text-ink-3">{note}</span> : null;
  return {
    lede:
      ch == null ? (
        <>
          {word[0].toUpperCase() + word.slice(1)}
          {tail}
        </>
      ) : zero ? (
        <>
          <b>Flat</b> {word}
          {tail}
        </>
      ) : (
        <>
          <b>
            {ch > 0 ? "Up" : "Down"} <span className={clsx("num", ch > 0 ? "up" : "down")}>{pct}%</span>
          </b>{" "}
          {word}
          {tail}
        </>
      ),
    sr: sr ? `${sr} ${word}.` : "",
  };
}

/* ------------------------------------------------------------------ dates */

const yearOf = (t: number) => new Date(t * 1000).getUTCFullYear();
/** "Apr 2020" in UTC. */
function monthYear(t: number): string {
  return new Date(t * 1000).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}
/** "Dec 2" this year, "Dec 2, 2025" when the series ends in a later year. */
function dayYear(t: number, ref: number): string {
  return yearOf(t) === yearOf(ref) ? monDay(t) : `${monDay(t)}, ${yearOf(t)}`;
}
/** A candle's time for the readout, by width: "14:00 UTC Nov 30", "Nov 30, 2025", "Week of Nov 24, 2025", "Nov 2025". */
function whenWords(t: number, interval: number): string {
  if (interval < DAY) return `${hhmm(t)} UTC ${monDay(t)}`;
  if (interval >= 28 * DAY) return monthYear(t);
  const day = `${monDay(t)}, ${yearOf(t)}`;
  return interval >= 7 * DAY ? `Week of ${day}` : interval > DAY ? `${barWords(interval).long} from ${day}` : day;
}
/** The same, as the hero's label phrase: "at 14:00 UTC Nov 30", "on Nov 30, 2025", "in the week of Nov 24, 2025", "in Nov 2025". */
function whenPhrase(t: number, interval: number): string {
  if (interval < DAY) return `at ${whenWords(t, interval)}`;
  if (interval >= 28 * DAY) return `in ${monthYear(t)}`;
  if (interval >= 7 * DAY) return `in the week of ${monDay(t)}, ${yearOf(t)}`;
  return interval > DAY ? `in the ${barWords(interval).long.toLowerCase()} from ${monDay(t)}, ${yearOf(t)}` : `on ${monDay(t)}, ${yearOf(t)}`;
}

/* ------------------------------------------------------------------ High and Low (7.4) */

type Extreme = { x: number; y: number; label: ReactNode; flip: boolean };

/**
 * High and Low over the visible bars, each placed at its own bar and value,
 * on what is drawn: in Line mode the line's highest and lowest close, in
 * Candles mode the highest and lowest wick. So a label always touches the
 * mark it names. A label within 120px of the plot's right edge flips to the
 * left of its point. Null until the chart has coordinates for both.
 */
function extremesOf(
  handle: ChartHandle,
  candles: Candle[],
  k: number,
  style: "line" | "candles",
  unit: "mc" | "price",
  /** The canvas shows TradingView's corner mark (the desk; phones hide it and credit TradingView under the plot) */
  mark: boolean,
): { hi: Extreme; lo: Extreme } | null {
  const vis = handle.visible();
  if (!vis) return null;
  const top = (c: Candle) => (style === "line" ? c.close : c.high);
  const bottom = (c: Candle) => (style === "line" ? c.close : c.low);
  let hiC: Candle | null = null;
  let loC: Candle | null = null;
  for (const c of candles) {
    if (c.time < vis.from || c.time > vis.to) continue;
    if (!hiC || top(c) > top(hiC)) hiC = c;
    if (bottom(c) > 0 && (!loC || bottom(c) < bottom(loC))) loC = c;
  }
  if (!hiC || !loC) return null;
  const w = handle.width();
  const h = handle.height();
  const place = (c: Candle, v: number, side: "hi" | "lo"): Extreme | null => {
    const x = handle.barX(c.time);
    const y = handle.priceY(v * k);
    if (x == null || y == null || x < 0 || x > w) return null;
    const value = unit === "mc" ? fmtCompactUsd(v * k) : <Price v={v} size={13} className="text-ink-2" />;
    // Keep the label inside the plot: the High sits above its point, the Low below it. A Low whose label
    // would reach the bottom-left corner lifts clear of the TradingView attribution mark (35x19, 10px in
    // from the corner) with a 16px gap: the label box (4px down, 18px tall) ends at h - 45. Phones hide the mark,
    // so their Low stays at its point.
    let yy = side === "hi" ? Math.max(20, y) : Math.min(h - 26, y);
    const flip = x > w - 120;
    if (mark && side === "lo" && !flip && x < 64 && yy > h - 67) yy = h - 67;
    return { x: Math.round(x), y: Math.round(yy), label: value, flip };
  };
  const hi = place(hiC, top(hiC), "hi");
  const lo = place(loC, bottom(loC), "lo");
  return hi && lo ? { hi, lo } : null;
}

/* ------------------------------------------------------------------ readout */

function textNode(text: string, cls: string): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  return s;
}

/** The value of one readout atom as DOM: "$0.0₅2131" gets a real <sub>. */
function priceNode(v: number): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = "num text-ink";
  const parts = priceParts(v);
  if (!parts) {
    s.textContent = fmtAxisPrice(v, "price");
    return s;
  }
  const sub = document.createElement("sub");
  sub.className = "zsub";
  sub.textContent = String(parts.zeros);
  s.append(parts.lead, sub, parts.digits);
  return s;
}

function atom(label: string, value: HTMLElement): HTMLSpanElement {
  const s = document.createElement("span");
  s.append(`${label} `, value);
  return s;
}

/** "14:00 UTC Nov 30   Price $0.0₅2131   Cap $187.6M   Vol $1.2M" (a figure that isn't known is left out). */
function readoutNodes(p: Point, interval: number, r: TokenReport): HTMLElement[] {
  const out: HTMLElement[] = [textNode(whenWords(p.time, interval), "text-ink-2")];
  if (p.price != null && p.price > 0) out.push(atom("Price", priceNode(p.price)));
  if (p.cap != null && p.cap > 0) out.push(atom(r.levelLabel === "FDV" ? "FDV" : "Cap", textNode(fmtCompactUsd(p.cap), "num text-ink")));
  if (p.volume > 0) out.push(atom("Vol", textNode(fmtCompactUsd(p.volume), "num text-ink")));
  return out;
}

/** "Bought $48K at $1.9B MC (est.) 14:02 UTC Nov 30" */
function tradeText(t: TokenReport["whaleTrades"][number], r: TokenReport, interval: number, hasCap: boolean): string {
  const verb = t.kind === "buy" ? "Bought" : "Sold";
  const at =
    hasCap && r.levelSupply && r.levelSupply > 0 && t.priceUsd > 0
      ? `${fmtCompactUsd(t.priceUsd * r.levelSupply)} ${r.levelLabel} (est.)`
      : t.priceUsd > 0
        ? fmtAxisPrice(t.priceUsd, "price")
        : null;
  const when = `${hhmm(t.time)} UTC${interval >= 3_600 ? ` ${monDay(t.time)}` : ""}`;
  return `${verb} ${fmtCompactUsd(t.usd)}${at ? ` at ${at}` : ""} ${when}`;
}

/* ------------------------------------------------------------------ skeleton */

/**
 * The plot's placeholder until the canvas mounts: a sparkline of the same
 * candles at full size (1.5px, coloured by direction, no area), inside the
 * same margins the chart uses (price axis 76px, 16% top, 22% bottom).
 */
function SkeletonLine({ candles }: { candles: Candle[] }) {
  if (candles.length < 2) return null;
  const vals = candles.map((c) => c.close);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || max * 0.01 || 1;
  const n = vals.length - 1;
  const d = vals.map((v, i) => `${i ? "L" : "M"}${((i / n) * 1000).toFixed(1)},${(100 - ((v - min) / span) * 100).toFixed(2)}`).join(" ");
  const up = vals[n] >= candles[0].open;
  return (
    <svg
      className="pointer-events-none absolute left-0 w-[calc(100%-76px)]"
      style={{ top: "calc((100% - 28px) * 0.16)", height: "calc((100% - 28px) * 0.62)" }}
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={d} fill="none" stroke={up ? "var(--color-up)" : "var(--color-down)"} strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
