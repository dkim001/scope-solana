import type { Candle, Timeframe } from "./types";

export type RangeSpec = { timeframe: "minute" | "hour" | "day"; aggregate: number; limit: number; interval: number };

/** Onchain (GeckoTerminal) specs for the four original ranges. The performance strip shares these, so the cache is shared. */
export const RANGES: Record<Timeframe, RangeSpec> = {
  "1D": { timeframe: "minute", aggregate: 15, limit: 96, interval: 900 },
  "7D": { timeframe: "hour", aggregate: 1, limit: 168, interval: 3600 },
  "30D": { timeframe: "hour", aggregate: 4, limit: 180, interval: 14400 },
  "90D": { timeframe: "day", aggregate: 1, limit: 90, interval: 86400 },
};

/* ------------------------------------------------------------------ chart ranges */

/** The chart's range switcher. 1Y and All are new; Timeframe keeps the four the rest of the page uses. */
export type ChartRange = Timeframe | "1Y" | "All";

export const CHART_RANGES: readonly ChartRange[] = ["1D", "7D", "30D", "90D", "1Y", "All"];

export const isChartRange = (v: string): v is ChartRange => (CHART_RANGES as readonly string[]).includes(v);

/** Seconds a range asks for; All asks for everything (null). */
export const RANGE_SECONDS: Record<ChartRange, number | null> = {
  "1D": 86_400,
  "7D": 604_800,
  "30D": 2_592_000,
  "90D": 7_776_000,
  "1Y": 31_536_000,
  All: null,
};

/** Onchain specs per chart range. 1Y and All ask for daily candles (1000 is the API's ceiling) and group them to weeks. */
export const ONCHAIN_SPEC: Record<ChartRange, RangeSpec> = {
  ...RANGES,
  "1Y": { timeframe: "day", aggregate: 1, limit: 365, interval: 86400 },
  All: { timeframe: "day", aggregate: 1, limit: 1000, interval: 86400 },
};

/* ------------------------------------------------------------------ wrapped coins */

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/**
 * Listings whose price is another coin's by construction. Wrapped SOL is
 * minted and redeemed 1:1 for SOL, and its own CoinGecko listing only starts
 * in Dec 2021, so the chart reads SOL's history (back to Apr 2020).
 */
const SAME_PRICE: Record<string, string> = { "wrapped-solana": "solana" };
export const chartCoinId = (id: string): string => SAME_PRICE[id] ?? id;

/**
 * A wrapper: its supply is the amount wrapped (about 13M SOL for wSOL), not
 * the coin's, so price times that supply is not the coin's market cap. The
 * chart has no MC axis for these, and the Read drops the cap figure.
 */
export const isWrapper = (address: string, coinId?: string | null): boolean => address === WSOL_MINT || (!!coinId && coinId in SAME_PRICE);

/** SOL itself (wSOL, or anything charted as CoinGecko's "solana"): SOL can't be its own market benchmark. */
export const isSolPegged = (address: string, coinId?: string | null): boolean => address === WSOL_MINT || (!!coinId && chartCoinId(coinId) === "solana");

/* ------------------------------------------------------------------ the route's answer */

/** What /api/ohlcv returns for a range. */
export type OhlcvResponse = {
  candles: Candle[];
  /** Seconds per candle (a month counts as 30 days) */
  interval: number;
  source: "coingecko" | "geckoterminal";
  /** False when the source has no per-candle volume (CoinGecko's short-range OHLC) */
  volume: boolean;
  /**
   * Weekly or monthly candles also carry the daily series they were grouped
   * from, compact as [open time, close, volume], plus the first day's open, so
   * Line mode can draw a daily line. `caps` is the same days in CoinGecko's
   * historical market cap: one close per point (0 where CoinGecko has no
   * circulating supply for that day) and the first known day's open.
   */
  line?: { open: number; points: [number, number, number][]; caps?: { open: number; closes: number[] } };
  /**
   * Listed coins on 90D, 1Y and All: the same candles in CoinGecko's
   * historical market cap (each day's OHLC times that day's circulating
   * supply, grouped like `candles`), for the MC axis. Days CoinGecko has no
   * supply for are left out, so this can start later than `candles`.
   */
  caps?: Candle[];
};

/** Daily candles to the compact Line-mode form, and back. `caps`, when given, is aligned with `daily` (null = unknown). */
export function packLine(daily: Candle[], caps?: (Candle | null)[]): OhlcvResponse["line"] {
  if (!daily.length) return undefined;
  const firstCap = caps?.find((c): c is Candle => c != null);
  return {
    open: daily[0].open,
    points: daily.map((c) => [c.time, c.close, Math.round(c.volume)]),
    ...(caps && firstCap ? { caps: { open: firstCap.open, closes: daily.map((_, i) => (caps[i] ? Math.round(caps[i]!.close) : 0)) } } : {}),
  };
}
export function unpackLine(line: NonNullable<OhlcvResponse["line"]>): Candle[] {
  let prev = line.open;
  return line.points.map(([time, close, volume]) => {
    const open = prev;
    prev = close;
    return { time, open, high: Math.max(open, close), low: Math.min(open, close), close, volume };
  });
}
/** The market-cap line packed beside the price line, as candles (only the days with a known cap). */
export function unpackCapLine(line: NonNullable<OhlcvResponse["line"]>): Candle[] | undefined {
  const caps = line.caps;
  if (!caps || caps.closes.length !== line.points.length) return undefined;
  const out: Candle[] = [];
  let prev = caps.open;
  line.points.forEach(([time, , volume], i) => {
    const close = caps.closes[i];
    if (!(close > 0)) return;
    const open = out.length ? prev : caps.open;
    prev = close;
    out.push({ time, open, high: Math.max(open, close), low: Math.min(open, close), close, volume });
  });
  return out.length ? out : undefined;
}

/** Most bars a range should draw (sophistication bar: 40 to 200 candles, never a fat two-candle chart). */
export const MAX_BARS = 200;

/** Seconds a series covers, from its first open to its last candle's close. */
export const spanOf = (c: Candle[], interval: number) => (c.length ? c[c.length - 1].time + interval - c[0].time : 0);

/**
 * A series too thin to chart well: empty, covering under half the range, or
 * missing over 40% of its candles (an hour with no trade in the pool has no
 * candle). For an unlisted token that is the honest picture; a listed token
 * has CoinGecko's aggregated OHLC to fall back on.
 */
export function isThin(c: Candle[], interval: number, want: number | null): boolean {
  if (!c.length) return true;
  const span = spanOf(c, interval);
  return (want != null && span < want * 0.5) || c.length < 0.6 * (span / interval);
}

/* ------------------------------------------------------------------ candle grouping */

/**
 * Merge every `factor` consecutive-in-time candles into one, exactly: the
 * first open, the highest high, the lowest low, the last close and the summed
 * volume. Buckets are aligned to absolute time (multiples of the new width), so
 * the same candles always group the same way, and each merged candle is
 * stamped with its first member's open time.
 */
export function aggregateCandles(candles: Candle[], interval: number, factor: number): { candles: Candle[]; interval: number } {
  if (factor <= 1 || candles.length < 2) return { candles, interval };
  const w = interval * factor;
  const out: Candle[] = [];
  let key = NaN;
  for (const c of candles) {
    const k = Math.floor(c.time / w);
    const cur = out[out.length - 1];
    if (k === key && cur) {
      if (c.high > cur.high) cur.high = c.high;
      if (c.low < cur.low) cur.low = c.low;
      cur.close = c.close;
      cur.volume += c.volume;
    } else {
      key = k;
      out.push({ ...c });
    }
  }
  return { candles: out, interval: w };
}

/** Calendar weeks (Monday 00:00 UTC) or months, merged exactly like aggregateCandles. */
export function groupByCalendar(daily: Candle[], unit: "week" | "month"): Candle[] {
  const keyOf = (t: number) => {
    const d = new Date(t * 1000);
    if (unit === "month") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
    const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow) / 1000;
  };
  const out: Candle[] = [];
  for (const c of daily) {
    const k = keyOf(c.time);
    const cur = out[out.length - 1];
    if (cur && cur.time === k) {
      if (c.high > cur.high) cur.high = c.high;
      if (c.low < cur.low) cur.low = c.low;
      cur.close = c.close;
      cur.volume += c.volume;
    } else {
      out.push({ ...c, time: k });
    }
  }
  return out;
}

/** The candle width in words, for the source caption ("Hourly candles, CoinGecko") and the readout. */
export function barWords(interval: number): { long: string; short: string } {
  const known: Record<number, { long: string; short: string }> = {
    300: { long: "5-minute", short: "5m" },
    900: { long: "15-minute", short: "15m" },
    1_800: { long: "30-minute", short: "30m" },
    3_600: { long: "Hourly", short: "1h" },
    // Day and wider stay words even when short ("1M" would read as a million).
    86_400: { long: "Daily", short: "Daily" },
    604_800: { long: "Weekly", short: "Weekly" },
    2_592_000: { long: "Monthly", short: "Monthly" },
  };
  if (known[interval]) return known[interval];
  if (interval % 86_400 === 0) {
    const d = interval / 86_400;
    return d % 7 === 0 ? { long: `${d / 7}-week`, short: `${d / 7}-week` } : { long: `${d}-day`, short: `${d}-day` };
  }
  if (interval % 3_600 === 0) return { long: `${interval / 3_600}-hour`, short: `${interval / 3_600}h` };
  return { long: `${Math.round(interval / 60)}-minute`, short: `${Math.round(interval / 60)}m` };
}
