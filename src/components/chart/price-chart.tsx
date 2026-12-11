"use client";

import {
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type BarPrice,
  type IChartApi,
  type IPriceLine,
  type AutoscaleInfo,
  type ISeriesApi,
  type Logical,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { memo, useEffect, useLayoutEffect, useRef } from "react";
import type { Candle } from "@/lib/types";
import type { KeyLevel } from "@/lib/analysis/trade-plan";
import { CHART, COLORS } from "@/lib/theme";
import { fmtAxisPrice } from "@/components/ui/figure";

/**
 * The canvas (docs/design-v4.md 5.10, design-v4-refined.md 7.6), Lightweight
 * Charts v5. Everything the page draws over or under the plot (catalyst lane,
 * guide lines, bands, High and Low labels, the scrub readout) is HTML in the
 * chart pane; this component only exposes the coordinates through `onReady`.
 * Rules kept here: the canvas font is the resolved figure face (--font-num)
 * at 13px, colours come from CHART, every line is solid, no crosshair marker
 * (a circle), no series markers, and the TradingView attribution logo stays
 * visible. Line mode is a baseline series against the range's first open:
 * the line and its tint are up above that level and down below it, and
 * neither fill ever fades to nothing.
 *
 * Two honesty rules for the canvas: the price axis never reaches below zero
 * (a market cap or a price can't be negative), and a volume bar under a pixel
 * is left out rather than drawn as a sliver.
 *
 * Candles read like TradingView's: solid bodies, 1px wicks, up and down
 * colours only, the whole range fitted with a small right offset, bars never
 * wider than MAX_SPACING (no fat two-candle charts), a UTC time axis that
 * drops the clock for daily and wider candles, and volume coloured by
 * direction. Onchain candles can carry a single bad print (a wick ten times
 * the price), so for GeckoTerminal data the price scale fits the bodies plus a
 * margin and lets a freak wick run off the pane instead of flattening the
 * chart; the wick is still drawn, and High still names its true value.
 */

/** Main series margins: room above the high, and room below for the volume band. */
const MAIN_TOP = 0.14;
const MAIN_BOTTOM = 0.24;
/** The volume band is the bottom 20% of the pane. */
const VOL_TOP = 0.8;
/** Shortest volume bar drawn, in CSS px; anything shorter is left out. */
const VOL_MIN_PX = 1;
/** Widest bar spacing in px: a short series sits at its natural width instead of ballooning to fill the plot. */
const MAX_SPACING = 22;
/** Bars of empty space after the last candle once the range is fitted. */
const RIGHT_OFFSET = 3;
/** How far past the bodies' span a wick may reach before the scale stops following it (GeckoTerminal only). */
const WICK_ROOM = 0.6;
/** Gap between two price-axis labels, px; a level label closer than this to another label is hidden. */
const AXIS_LABEL_GAP = 22;
/**
 * A grid tick's label whose centre is closer than this to a label box (the
 * last price or a level) is left blank, so a tick never peeks out half covered
 * from under a label (13px text in a box about 21px tall).
 */
const TICK_CLEAR = 19;
/** Touch: how long a finger rests before it scrubs, ms, and how far it moves before the gesture picks scrub or scroll, px. */
const HOLD_MS = 160;
const TOUCH_SLOP = 8;

/**
 * The finish (sophistication bar: TradingView's chart language in Scope's
 * graphite). Axis labels are the clearest text on the canvas after the
 * series (ink-2, 7.1:1), because they are what a reader looks up; the grid
 * stays at the visibility floor; level lines step back behind the series and
 * the opening-level reference, so the only colour on the plot is up and down.
 */
const AXIS_TEXT = COLORS.ink2;
const LEVEL_LINE = "rgba(226,222,215,0.2)";

/**
 * Keep the bottom of the price axis at zero or above. The bottom margin is a
 * fixed share of the pane, so a range that runs from near zero (a launch that
 * went up 30x) would put the axis floor below $0 and label it. Raising the
 * autoscale floor just enough puts the pane's bottom edge at exactly $0; the
 * line itself is drawn at its true values and may dip into the volume band.
 */
const BELOW = MAIN_BOTTOM / (1 - MAIN_TOP - MAIN_BOTTOM);
function noNegativeFloor(original: () => AutoscaleInfo | null): AutoscaleInfo | null {
  const info = original();
  const r = info?.priceRange;
  if (!info || !r) return info;
  const floor = (BELOW / (1 + BELOW)) * r.maxValue;
  if (!(r.maxValue > 0) || r.minValue >= floor) return info;
  return { ...info, priceRange: { minValue: floor, maxValue: r.maxValue } };
}

/** Axis text: nothing for values below zero (only reachable by dragging the scale by hand). */
const axisText = (v: number, unit: "mc" | "price") => (v < 0 ? "" : fmtAxisPrice(v, unit));

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Time-axis labels in UTC, TradingView's pattern: the year at a year's start, the month at a month's start, else the day or the clock. */
function tickLabel(time: Time, type: TickMarkType): string {
  const d = new Date(Number(time) * 1000);
  if (type === TickMarkType.Year) return String(d.getUTCFullYear());
  if (type === TickMarkType.Month) return MON[d.getUTCMonth()];
  if (type === TickMarkType.DayOfMonth) return String(d.getUTCDate());
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export type ChartHandle = {
  /** x of a bar's centre, by its open time, or null when that bar isn't on the scale */
  barX(time: number): number | null;
  /** x of any instant, placed inside its candle (bands and the window band); clamped to the series */
  timeToX(t: number): number | null;
  /** Plot width without the price axis */
  width(): number;
  /** Open times of the first and last visible bars */
  visible(): { from: number; to: number } | null;
  /** True when the instant is inside the visible bars */
  isVisible(t: number): boolean;
  /** Scroll so the instant sits in the middle, keeping the zoom */
  centerOn(t: number): void;
  /** y of a value on the main series' scale (already multiplied by k), or null before the series exists */
  priceY(v: number): number | null;
  /** Plot height without the time axis */
  height(): number;
};

type Props = {
  candles: Candle[];
  /** Seconds per candle */
  interval: number;
  style: "line" | "candles";
  /** Where the candles come from: GeckoTerminal (onchain, may carry bad prints) or CoinGecko (aggregated) */
  source: "coingecko" | "geckoterminal";
  /** Axis unit: market cap (default) or price */
  unit: "mc" | "price";
  /** Price multiplier for the series: levelSupply in MC, 1 in Price (and 1 when the candles are already market caps) */
  k: number;
  /** Multiplier for the level prices; defaults to k (differs when the candles are CoinGecko's historical caps) */
  levelK?: number;
  /** Support, resistance and break-even prices (USD). Drawn solid, labelled on the axis only. */
  levels: KeyLevel[];
  showLevels: boolean;
  /** The coordinate helpers once the chart has data; null on unmount */
  onReady: (h: ChartHandle | null) => void;
  /** Visible range or size changed (batched in one rAF) */
  onLayout: () => void;
  /** The hovered candle (rAF-throttled), or null when the crosshair leaves */
  onCrosshair: (c: Candle | null) => void;
};

/**
 * The resolved figure face: canvas can't read CSS variables, so this reads the
 * computed --font-num token (with its var() parts already substituted). The
 * chart follows whatever face the token names.
 */
function famOf(): string {
  const cs = getComputedStyle(document.documentElement);
  return cs.getPropertyValue("--font-num").trim() || cs.getPropertyValue("--font-archivo").trim() || "sans-serif";
}

function PriceChartImpl({ candles, interval, style, source, unit, k, levelK, levels, showLevels, onReady, onLayout, onCrosshair }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<"Baseline"> | ISeriesApi<"Candlestick"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const volKeyRef = useRef("");
  const linesRef = useRef<IPriceLine[]>([]);
  const timesRef = useRef<number[]>([]);
  const intervalRef = useRef(interval);
  const dataKeyRef = useRef<string>("");
  const currentCandles = useRef<Candle[]>(candles);
  /** True while the price scale fits bodies and lets freak wicks run off (GeckoTerminal candles) */
  const clipRef = useRef(false);
  /**
   * False from a fit until the frame after it: the chart applies a fit on its next frame, so the visible
   * range read before then is the previous series'. A rebuild in that gap fits again instead of keeping it.
   */
  const settledRef = useRef(true);
  /** The candle a touch tap holds the readout on, by index, or null */
  const heldRef = useRef<number | null>(null);
  // Latest props for callbacks created once.
  const lk = levelK ?? k;
  const live = useRef({ levels, showLevels, k, lk, onReady, onLayout, onCrosshair });
  useLayoutEffect(() => {
    live.current = { levels, showLevels, k, lk, onReady, onLayout, onCrosshair };
  });

  // Levels: solid lines, labels ONLY on the axis (no in-plot titles).
  const applyLevels = () => {
    const main = mainRef.current;
    if (!main) return;
    for (const l of linesRef.current) main.removePriceLine(l);
    linesRef.current = [];
    const { levels: lv, showLevels: on, lk: mult } = live.current;
    if (!on) return;
    for (const l of lv) {
      if (!(l.price > 0)) continue;
      linesRef.current.push(
        main.createPriceLine({
          price: l.price * mult,
          color: LEVEL_LINE,
          lineWidth: 1,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          axisLabelColor: CHART.labelBg,
          axisLabelTextColor: CHART.levelText,
          title: "",
        }),
      );
    }
  };

  // A level's axis label hides when it would sit on the last price's label or on another level's.
  const declutterLevels = () => {
    const main = mainRef.current;
    if (!main || !linesRef.current.length) return;
    const last = currentCandles.current[currentCandles.current.length - 1];
    const lastY = last ? main.priceToCoordinate(last.close * live.current.k) : null;
    const taken: number[] = lastY == null ? [] : [Number(lastY)];
    let changed = false;
    for (const line of linesRef.current) {
      const y = main.priceToCoordinate(line.options().price);
      const ok = y != null && taken.every((t) => Math.abs(t - Number(y)) >= AXIS_LABEL_GAP);
      if (ok) taken.push(Number(y));
      if (line.options().axisLabelVisible !== ok) {
        line.applyOptions({ axisLabelVisible: ok });
        changed = true;
      }
    }
    if (changed) refreshTicks();
  };

  /** Where the axis carries a label box: the last price and every level whose axis label is showing. */
  const labelYs = (): number[] => {
    const main = mainRef.current;
    if (!main) return [];
    const ys: number[] = [];
    const last = currentCandles.current[currentCandles.current.length - 1];
    const lastY = last ? main.priceToCoordinate(last.close * live.current.k) : null;
    if (lastY != null) ys.push(Number(lastY));
    for (const line of linesRef.current) {
      if (!line.options().axisLabelVisible) continue;
      const y = main.priceToCoordinate(line.options().price);
      if (y != null) ys.push(Number(y));
    }
    return ys;
  };

  /** Grid tick labels, blank where a label box would half cover them (the chart re-asks on every rescale). */
  const tickLabels = (unit: "mc" | "price") => (prices: BarPrice[]): string[] => {
    const main = mainRef.current;
    const ys = labelYs();
    return prices.map((v) => {
      const text = axisText(v, unit);
      if (!main || !ys.length || !text) return text;
      const y = main.priceToCoordinate(v);
      return y != null && ys.some((b) => Math.abs(b - Number(y)) < TICK_CLEAR) ? "" : text;
    });
  };
  const unitRef = useRef(unit);
  /** Re-ask for the tick labels after a label box appears or hides without the scale moving. */
  const refreshTicks = () => {
    chartRef.current?.applyOptions({ localization: { tickmarksPriceFormatter: tickLabels(unitRef.current) } });
  };

  // Create the chart once.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: AXIS_TEXT,
        fontFamily: famOf(),
        fontSize: 13,
        attributionLogo: true, // TradingView licence: the logo stays on the desk (dimmed to .5 by the wrapper); phones carry a text credit instead
        panes: { separatorColor: CHART.separator, separatorHoverColor: "rgba(255,255,255,0.12)", enableResize: false },
      },
      grid: { vertLines: { visible: false }, horzLines: { color: CHART.grid, style: LineStyle.Solid } },
      rightPriceScale: {
        borderVisible: false,
        entireTextOnly: true,
        minimumWidth: 76,
        // Ticks off: the labels carry the scale, the grid carries the eye across.
        ticksVisible: false,
        scaleMargins: { top: MAIN_TOP, bottom: MAIN_BOTTOM },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: RIGHT_OFFSET,
        barSpacing: 7,
        // Low enough for a daily line over several years to fit a phone (2,400 closes on 260px); Candles mode
        // merges candles before they get that tight, so this only ever applies to lines.
        minBarSpacing: 0.08,
        maxBarSpacing: MAX_SPACING,
        fixLeftEdge: true,
        lockVisibleTimeRangeOnResize: true,
        ticksVisible: false,
        tickMarkFormatter: tickLabel,
      },
      crosshair: {
        mode: CrosshairMode.Magnet,
        // The glass readout names the time, so the time-axis label stays off.
        vertLine: { color: CHART.crossV, width: 1, style: LineStyle.Solid, labelBackgroundColor: CHART.labelBg, labelVisible: false },
        horzLine: { color: CHART.crossH, width: 1, style: LineStyle.Solid, labelBackgroundColor: CHART.labelBg },
      },
      handleScale: { axisPressedMouseMove: { time: true, price: false } },
      // Phones scroll the page with a vertical drag; the chart keeps horizontal drags.
      handleScroll: { vertTouchDrag: false },
    });
    chartRef.current = chart;
    let alive = true;

    // Relayout on pan, zoom and resize, batched in one frame.
    let layoutRaf = 0;
    const layout = () => {
      if (layoutRaf) return;
      layoutRaf = requestAnimationFrame(() => {
        layoutRaf = 0;
        paintVolume(chart, volRef.current, currentCandles.current, dataKeyRef.current, volKeyRef, false);
        declutterLevels();
        live.current.onLayout();
      });
    };
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(layout);
    ts.subscribeSizeChange(layout);

    // The webfont may land after the first paint: re-apply it (axis widths change, so lay out again).
    document.fonts?.ready.then(() => {
      if (!alive) return;
      chart.applyOptions({ layout: { fontFamily: famOf() } });
      layout();
    });

    // Crosshair: keep the latest event, handle it once per frame.
    let moveRaf = 0;
    let latest: MouseEventParams<Time> | null = null;
    let lastTime: number | null = null;
    const byTime = () => {
      const m = new Map<number, number>();
      timesRef.current.forEach((t, i) => m.set(t, i));
      return m;
    };
    let index = byTime();
    let indexKey = dataKeyRef.current;
    const onMove = (p: MouseEventParams<Time>) => {
      latest = p;
      if (moveRaf) return;
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        const q = latest;
        if (indexKey !== dataKeyRef.current) {
          index = byTime();
          indexKey = dataKeyRef.current;
        }
        const t = q?.point && q.time != null ? Number(q.time) : null;
        if (t === lastTime) return;
        lastTime = t;
        const i = t == null ? undefined : index.get(t);
        live.current.onCrosshair(i == null ? null : (currentCandles.current[i] ?? null));
      });
    };
    chart.subscribeCrosshairMove(onMove);

    /*
     * Touch (phones and tablets), the native finance-app gesture: a finger dragged sideways scrubs at once, a
     * press held still scrubs from where it rests, and lifting the finger restores the live values. A vertical
     * drag is left to the browser (the wrapper is `touch-action: pan-y`), so the chart never traps the page
     * scroll. A quick tap holds the readout on that candle; a tap on the same candle, or a scroll, lets it go.
     * The library never sees these touches (they stop at the wrapper in the capture phase), so its own touch
     * pan, pinch and long-press tracking stay out of the way; the mouse keeps all of them.
     */
    let t0: { x: number; y: number; id: number } | null = null;
    let mode: "idle" | "scrub" | "scroll" = "idle";
    let holdTimer = 0;
    const idxAt = (clientX: number) => {
      const n = currentCandles.current.length;
      if (!n) return -1;
      const x = Math.min(Math.max(0, clientX - el.getBoundingClientRect().left), ts.width());
      const l = ts.coordinateToLogical(x);
      return l == null ? -1 : Math.min(n - 1, Math.max(0, Math.round(l)));
    };
    const showAt = (i: number) => {
      const c = currentCandles.current[i];
      const main = mainRef.current;
      if (!c || !main) return;
      chart.setCrosshairPosition(c.close * live.current.k, c.time as UTCTimestamp, main);
      live.current.onCrosshair(c);
    };
    const release = () => {
      heldRef.current = null;
      chart.clearCrosshairPosition();
      live.current.onCrosshair(null);
    };
    const touchOf = (e: TouchEvent) => (t0 ? Array.from(e.changedTouches).find((t) => t.identifier === t0!.id) : undefined);
    const onLink = (e: Event) => e.target instanceof Element && !!e.target.closest("a");
    const onTouchStart = (e: TouchEvent) => {
      if (onLink(e)) return;
      e.stopPropagation();
      window.clearTimeout(holdTimer);
      if (e.touches.length > 1) {
        // A second finger: not a scrub (and no pinch zoom on touch; the range buttons set the span).
        if (mode === "scrub") release();
        mode = "scroll";
        return;
      }
      const t = e.changedTouches[0];
      t0 = { x: t.clientX, y: t.clientY, id: t.identifier };
      mode = "idle";
      holdTimer = window.setTimeout(() => {
        if (mode !== "idle" || !t0) return;
        mode = "scrub";
        heldRef.current = null;
        showAt(idxAt(t0.x));
      }, HOLD_MS);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!t0) return;
      e.stopPropagation();
      const t = touchOf(e);
      if (!t || mode === "scroll") return;
      const dx = t.clientX - t0.x;
      const dy = t.clientY - t0.y;
      if (mode === "idle") {
        if (Math.abs(dx) < TOUCH_SLOP && Math.abs(dy) < TOUCH_SLOP) return;
        window.clearTimeout(holdTimer);
        if (Math.abs(dy) > Math.abs(dx)) {
          // The page scrolls; a held readout goes with the gesture.
          mode = "scroll";
          if (heldRef.current != null) release();
          return;
        }
        mode = "scrub";
        heldRef.current = null;
      }
      if (e.cancelable) e.preventDefault();
      showAt(idxAt(t.clientX));
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!t0 || !touchOf(e)) return;
      e.stopPropagation();
      window.clearTimeout(holdTimer);
      if (mode === "scrub") release();
      else if (mode === "idle" && e.type === "touchend") {
        const i = idxAt(t0.x);
        if (i < 0 || heldRef.current === i) release();
        else {
          heldRef.current = i;
          showAt(i);
        }
      }
      // No emulated mouse events after a touch: the library would draw its own crosshair from them.
      if (e.cancelable && e.type === "touchend") e.preventDefault();
      t0 = null;
      mode = "idle";
    };
    const onMenu = (e: Event) => {
      if (t0) e.preventDefault();
    };
    el.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    el.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    el.addEventListener("touchend", onTouchEnd, { capture: true, passive: false });
    el.addEventListener("touchcancel", onTouchEnd, { capture: true, passive: false });
    el.addEventListener("contextmenu", onMenu);

    return () => {
      alive = false;
      cancelAnimationFrame(layoutRaf);
      cancelAnimationFrame(moveRaf);
      window.clearTimeout(holdTimer);
      el.removeEventListener("touchstart", onTouchStart, { capture: true });
      el.removeEventListener("touchmove", onTouchMove, { capture: true });
      el.removeEventListener("touchend", onTouchEnd, { capture: true });
      el.removeEventListener("touchcancel", onTouchEnd, { capture: true });
      el.removeEventListener("contextmenu", onMenu);
      ts.unsubscribeVisibleLogicalRangeChange(layout);
      ts.unsubscribeSizeChange(layout);
      chart.unsubscribeCrosshairMove(onMove);
      live.current.onReady(null);
      chart.remove();
      chartRef.current = null;
      mainRef.current = null;
      volRef.current = null;
      linesRef.current = [];
    };
    // Created once; the helpers it calls read the latest props and series through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (Re)build the series when the data, the style or the unit changes.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !candles.length) return;
    const ts = chart.timeScale();
    const dataKey = `${candles[0].time}:${candles.length}:${candles[candles.length - 1].time}:${interval}:${source}`;
    const sameData = dataKey === dataKeyRef.current;
    // Same candles (a style or unit switch): keep the zoom, unless the last fit hasn't been applied yet.
    const keep = sameData && settledRef.current ? ts.getVisibleLogicalRange() : null;
    // A readout held by a tap names a candle of the old series: let it go.
    if (heldRef.current != null) {
      heldRef.current = null;
      chart.clearCrosshairPosition();
      live.current.onCrosshair(null);
    }

    for (const s of chart.panes().flatMap((p) => p.getSeries())) chart.removeSeries(s);
    linesRef.current = [];
    // Nothing reads the removed series (the tick formatter asks mainRef for coordinates).
    mainRef.current = null;
    volRef.current = null;
    currentCandles.current = candles;
    timesRef.current = candles.map((c) => c.time);
    intervalRef.current = interval;
    dataKeyRef.current = dataKey;

    const priceFormat = { type: "custom" as const, formatter: (v: number) => axisText(v, unit), minMove: unit === "mc" ? 1 : 1e-12 };
    unitRef.current = unit;
    // Daily and wider candles: dates only on the axis.
    chart.applyOptions({
      localization: { priceFormatter: (v: number) => axisText(v, unit), tickmarksPriceFormatter: tickLabels(unit) },
      timeScale: { timeVisible: interval < 86_400 },
    });
    clipRef.current = style === "candles" && source === "geckoterminal";
    const autoscale = (original: () => AutoscaleInfo | null) => noNegativeFloor(() => fitBodies(chart, original(), currentCandles.current, live.current.k, clipRef.current));
    const firstOpen = candles[0].open;
    // The level the baseline splits at: the range's first open (its first close if the open is missing).
    const base = (firstOpen > 0 ? firstOpen : candles[0].close) * k;

    let main: ISeriesApi<"Baseline"> | ISeriesApi<"Candlestick">;
    if (style === "candles") {
      main = chart.addSeries(CandlestickSeries, {
        upColor: CHART.up,
        downColor: CHART.down,
        wickUpColor: CHART.up,
        wickDownColor: CHART.down,
        borderVisible: false,
        priceLineVisible: false,
        lastValueVisible: true,
        priceFormat,
        autoscaleInfoProvider: autoscale,
      });
      main.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k })));
    } else {
      main = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: base },
        topLineColor: CHART.up,
        bottomLineColor: CHART.down,
        topFillColor1: CHART.baseUpTop,
        topFillColor2: CHART.baseUpBottom,
        bottomFillColor1: CHART.baseDownTop,
        bottomFillColor2: CHART.baseDownBottom,
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false, // its marker is a circle, which is banned
        priceFormat,
        autoscaleInfoProvider: autoscale,
      });
      main.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close * k })));
    }
    mainRef.current = main;

    // The range's opening level (the baseline), as a faint solid reference.
    if (firstOpen > 0) {
      main.createPriceLine({ price: firstOpen * k, color: CHART.ref, lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: false, title: "" });
    }
    applyLevels();

    // Volume never moves the price scale (its own hidden scale) and never shows on the axis.
    const vol = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ visible: false, scaleMargins: { top: VOL_TOP, bottom: 0 } });
    volRef.current = vol;

    if (keep) ts.setVisibleLogicalRange(keep);
    else {
      settledRef.current = false;
      fitAll(chart, candles.length);
    }
    paintVolume(chart, vol, candles, dataKey, volKeyRef, true);

    live.current.onReady(makeHandle(chart, timesRef, intervalRef, mainRef));
    live.current.onLayout();
    // The chart applies the fit on its next frame; lay the lane out (and size the volume bars) again once it has.
    // A fitted series that still doesn't show every bar (something moved the range in between) is fitted again,
    // so the plot always covers the span the takeaway and the High and Low describe.
    const settle = requestAnimationFrame(() => {
      if (!keep && !isFitted(chart, candles.length)) fitAll(chart, candles.length);
      settledRef.current = true;
      paintVolume(chart, vol, candles, dataKey, volKeyRef, false);
      declutterLevels();
      live.current.onLayout();
    });
    // A rebuild before this frame cancels it and leaves settledRef false, so that rebuild fits again.
    return () => cancelAnimationFrame(settle);
    // applyLevels, declutterLevels and tickLabels read the latest props through `live` and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, interval, style, source, unit, k]);

  // Toggle or replace the level lines without rebuilding the series (keeps the zoom).
  useEffect(() => {
    applyLevels();
    declutterLevels();
    refreshTicks();
    // The helpers read the latest props through `live`; these are what change the lines.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels, showLevels, lk]);

  // z-[1]: the canvas is transparent and sits above the plot well's registration marks (they paint behind the series).
  // touch-pan-y: a vertical finger drag scrolls the page; sideways drags and presses are the scrub (see above).
  // Under 1024px (the token page's phone layout) the 35x19 corner mark is hidden: it sat inside the scrub area,
  // so a finger near the plot's bottom-left opened tradingview.com instead of scrubbing. The credit stays on the
  // page as a 44px "Chart by TradingView" link under the plot (chart-panel's phone layer row), which the
  // Lightweight Charts licence allows in place of the logo. The option itself isn't used: the library only reads
  // it when the pane is created, and the CSS follows the breakpoint when a tablet rotates.
  return (
    <div
      ref={wrapRef}
      className="absolute inset-0 z-[1] touch-pan-y select-none [-webkit-touch-callout:none] [&_#tv-attr-logo]:opacity-50 max-lg:[&_#tv-attr-logo]:hidden"
    />
  );
}

/**
 * Fit the whole series with RIGHT_OFFSET bars of air after the last candle.
 * fitContent alone stretches a short series across the plot; with
 * maxBarSpacing set the chart caps the width, and the series is pinned to the
 * right edge like TradingView's, with the empty stretch on the left.
 */
function fitAll(chart: IChartApi, n: number) {
  const ts = chart.timeScale();
  const w = ts.width();
  const short = w > 0 && n * MAX_SPACING < w;
  // The left-edge lock would drag a short series back to the left; it only applies to a series that fills the plot.
  chart.applyOptions({ timeScale: { fixLeftEdge: !short } });
  if (!short) {
    ts.fitContent();
    return;
  }
  const bars = w / MAX_SPACING;
  ts.setVisibleLogicalRange({ from: n - 1 + RIGHT_OFFSET - bars, to: n - 1 + RIGHT_OFFSET });
}

/** True when every bar is inside the visible logical range (or the series is short and pinned right, which fitAll does on purpose). */
function isFitted(chart: IChartApi, n: number): boolean {
  const ts = chart.timeScale();
  const w = ts.width();
  if (!(w > 0) || n * MAX_SPACING < w) return true;
  const r = ts.getVisibleLogicalRange();
  return !!r && r.from <= 0.5 && r.to >= n - 1.5;
}

/**
 * The price range for GeckoTerminal candles: the visible bodies plus
 * WICK_ROOM of their span on each side, never past the real wicks. A wick that
 * reaches further (one bad print) runs off the pane rather than squashing
 * every other candle into a flat line. Other series keep the library's range.
 */
function fitBodies(chart: IChartApi, info: AutoscaleInfo | null, candles: Candle[], k: number, clip: boolean): AutoscaleInfo | null {
  if (!clip || !info?.priceRange || !candles.length) return info;
  const r = chart.timeScale().getVisibleLogicalRange();
  const a = Math.max(0, Math.floor(r ? r.from : 0));
  const b = Math.min(candles.length - 1, Math.ceil(r ? r.to : candles.length - 1));
  let bMax = -Infinity;
  let bMin = Infinity;
  let hMax = -Infinity;
  let lMin = Infinity;
  for (let i = a; i <= b; i++) {
    const c = candles[i];
    bMax = Math.max(bMax, c.open, c.close);
    bMin = Math.min(bMin, c.open, c.close);
    hMax = Math.max(hMax, c.high);
    if (c.low > 0) lMin = Math.min(lMin, c.low);
  }
  if (!Number.isFinite(bMax) || !Number.isFinite(bMin)) return info;
  const room = (bMax - bMin) * WICK_ROOM || bMax * 0.02;
  const top = Math.min(hMax, bMax + room) * k;
  const bottom = Math.max(Number.isFinite(lMin) ? lMin : bMin, bMin - room) * k;
  if (!(top > bottom)) return info;
  return { ...info, priceRange: { minValue: bottom, maxValue: top } };
}

/**
 * The volume bars, coloured by candle direction. The band autoscales to the
 * tallest visible bar, so a bar under VOL_MIN_PX at the current zoom and pane
 * height would be a sliver on the floor; those candles get a whitespace point
 * (no bar) instead. Re-run on pan, zoom and resize; it only calls setData when
 * the visible maximum or the band height changes.
 */
function paintVolume(
  chart: IChartApi,
  vol: ISeriesApi<"Histogram"> | null,
  candles: Candle[],
  dataKey: string,
  keyRef: { current: string },
  force: boolean,
) {
  if (!vol || !candles.length) return;
  const r = chart.timeScale().getVisibleLogicalRange();
  const a = Math.max(0, Math.floor(r ? r.from : 0));
  const b = Math.min(candles.length - 1, Math.ceil(r ? r.to : candles.length - 1));
  let max = 0;
  for (let i = a; i <= b; i++) if (candles[i].volume > max) max = candles[i].volume;
  const band = chart.paneSize(0).height * (1 - VOL_TOP);
  const key = `${dataKey}:${max}:${Math.round(band)}`;
  if (!force && key === keyRef.current) return;
  keyRef.current = key;
  const min = band > 0 && max > 0 ? (max * VOL_MIN_PX) / band : Infinity;
  vol.setData(
    candles.map((c) =>
      c.volume > 0 && c.volume >= min
        ? { time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? CHART.upVol : CHART.downVol }
        : { time: c.time as UTCTimestamp },
    ),
  );
}

function makeHandle(
  chart: IChartApi,
  timesRef: { current: number[] },
  intervalRef: { current: number },
  mainRef: { current: ISeriesApi<"Baseline"> | ISeriesApi<"Candlestick"> | null },
): ChartHandle {
  const ts = chart.timeScale();
  /** Index of the last bar that opened at or before t (-1 before the first). */
  const floorIndex = (t: number) => {
    const times = timesRef.current;
    let lo = 0;
    let hi = times.length - 1;
    if (!times.length || t < times[0]) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (times[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  /** Fractional bar position of an instant: bar i spans [i - 0.5, i + 0.5]. */
  const logicalOf = (t: number) => {
    const times = timesRef.current;
    const i = floorIndex(t);
    if (i < 0) return -0.5;
    const frac = Math.min(1, Math.max(0, (t - times[i]) / intervalRef.current));
    return i - 0.5 + frac;
  };
  const xAt = (logical: number) => {
    const i = Math.floor(logical);
    const a = ts.logicalToCoordinate(i as Logical);
    const b = ts.logicalToCoordinate((i + 1) as Logical);
    if (a == null || b == null) return null;
    return Number(a) + (logical - i) * (Number(b) - Number(a));
  };
  return {
    barX(time) {
      const x = ts.timeToCoordinate(time as UTCTimestamp);
      return x == null ? null : Number(x);
    },
    timeToX(t) {
      if (!timesRef.current.length) return null;
      return xAt(logicalOf(t));
    },
    width() {
      return ts.width();
    },
    visible() {
      const r = ts.getVisibleRange();
      return r ? { from: Number(r.from), to: Number(r.to) } : null;
    },
    isVisible(t) {
      const r = ts.getVisibleLogicalRange();
      if (!r) return false;
      const l = logicalOf(t);
      return l >= r.from && l <= r.to;
    },
    centerOn(t) {
      const r = ts.getVisibleLogicalRange();
      if (!r) return;
      const span = r.to - r.from;
      // Centred, but never past the newest bar plus the usual right margin (no empty half-plot).
      const maxTo = timesRef.current.length - 1 + ts.options().rightOffset;
      const to = Math.min(maxTo, logicalOf(t) + span / 2);
      ts.setVisibleLogicalRange({ from: to - span, to });
    },
    priceY(v) {
      const y = mainRef.current?.priceToCoordinate(v);
      return y == null ? null : Number(y);
    },
    height() {
      return chart.paneSize(0).height;
    },
  };
}

export const PriceChart = memo(PriceChartImpl);
