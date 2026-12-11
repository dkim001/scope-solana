import "server-only";
import { cacheLife } from "next/cache";
import { cg, HAS_KEY, HAS_PRO } from "./client";
import type { Candle } from "../types";
import { chartCoinId, groupByCalendar } from "../ranges";

export { chartCoinId };

/**
 * CoinGecko price history for listed tokens (the report's info.coingeckoId).
 *
 * Long ranges (90D, 1Y, All) are daily OHLC from /coins/{id}/ohlc/range
 * (Analyst plan, at most 180 days a request, so long spans are fetched in
 * chunks) and grouped into weekly or monthly candles when the span would
 * otherwise draw more than about 200 bars. Volume comes from
 * /coins/{id}/market_chart: its daily total_volumes sample at 00:00 UTC is the
 * day before's traded volume, so each daily candle gets the sample at its
 * close, and a week or month gets the sum of its days. The same call's
 * market_caps give each day's circulating supply (market cap over price at the
 * day's close), so the MC axis draws CoinGecko's historical market cap, never
 * today's supply times an old price.
 *
 * Today (and yesterday, when the cached history doesn't reach it yet) is
 * built from real intraday rows: /coins/{id}/ohlc/range at hourly width since
 * yesterday 00:00 UTC, closed at the live price from /simple/price. Its high
 * and low are the highest and lowest hourly wick so far (and the live price),
 * never a two-point guess. Before the first hour of a UTC day has closed,
 * there is no candle for that day yet.
 *
 * Short ranges are a fallback only (the chart prefers GeckoTerminal's onchain
 * candles there, which carry per-candle volume): /coins/{id}/ohlc, which has
 * no volume.
 *
 * CoinGecko stamps an OHLC row with its CLOSE time; every candle here is
 * restamped to its open time, like the GeckoTerminal candles the chart uses.
 *
 * Failures throw (never cached by "use cache"); the route catches them and
 * falls back to onchain candles.
 */

const DAY = 86_400;
const HOUR = 3_600;
const CHUNK_DAYS = 180;
/** A day with no supply figure borrows the nearest earlier one up to this far back. */
const SUPPLY_CARRY = 7 * DAY;
const ID = /^[a-z0-9][a-z0-9-]{0,99}$/;

export type CoinSeries = {
  candles: Candle[];
  /** Seconds per candle (a month counts as 30 days) */
  interval: number;
  /** True when the candles carry volume */
  volume: boolean;
  /** The daily candles behind weekly or monthly ones, for Line mode (a daily line instead of 50 monthly closes) */
  daily?: Candle[];
  /** The candles in CoinGecko's historical market cap, grouped like `candles` (days without a supply figure left out) */
  caps?: Candle[];
  /** Daily market-cap candles aligned with `daily` (null where unknown) */
  dailyCaps?: (Candle | null)[];
};

type Row = [number, number, number, number, number];
type MarketChart = { prices: [number, number][]; market_caps?: [number, number][]; total_volumes: [number, number][] };
type SimplePrice = Record<string, { usd?: number; usd_market_cap?: number }>;

export const isCoinId = (id: string | null | undefined): id is string => !!id && ID.test(id);

const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Daily OHLC rows, open-time stamped and sorted, over [from, to] (seconds). Chunked at 180 days. */
async function dailyRows(id: string, from: number, to: number): Promise<Candle[]> {
  const spans: [number, number][] = [];
  for (let a = from; a < to; a += CHUNK_DAYS * DAY) spans.push([a, Math.min(to, a + CHUNK_DAYS * DAY - 1)]);
  const out = new Map<number, Candle>();
  // At most three requests in flight; a coin listed since 2020 needs about 14 (cached for hours).
  for (let i = 0; i < spans.length; i += 3) {
    const rows = await Promise.all(
      spans.slice(i, i + 3).map(([a, b]) =>
        cg.core<Row[]>(`/coins/${id}/ohlc/range`, { vs_currency: "usd", from: a, to: b, interval: "daily" }),
      ),
    );
    for (const list of rows) {
      if (!Array.isArray(list)) throw new Error("bad ohlc/range payload");
      for (const [ms, o, h, l, c] of list) {
        const open = Math.round(ms / 1000) - DAY;
        if ([o, h, l, c].every(ok)) out.set(open, { time: open, open: o, high: h, low: l, close: c, volume: 0 });
      }
    }
  }
  return [...out.values()].sort((a, b) => a.time - b.time);
}

type History = {
  /** Full UTC days only, open-time stamped, with volume */
  candles: Candle[];
  /** Circulating supply on each candle's day (aligned; null when CoinGecko has none near it) */
  supply: (number | null)[];
};

/**
 * Full days of history from `days` ago (or the coin's first day for "max"):
 * daily OHLC with volume and each day's circulating supply. Cached for hours;
 * today's candle comes from getIntraday, which is cached for minutes.
 */
async function getHistory(id: string, days: number | "max"): Promise<History> {
  "use cache";
  cacheLife("hours");
  const mc = await cg.core<MarketChart>(`/coins/${id}/market_chart`, { vs_currency: "usd", days, interval: "daily" });
  if (!mc?.prices?.length) throw new Error("empty market_chart");
  const now = Math.floor(Date.now() / 1000);
  const today = Math.floor(now / DAY) * DAY;
  const first = Math.floor(mc.prices[0][0] / 1000);
  const from = days === "max" ? Math.floor(first / DAY) * DAY : now - days * DAY;
  // Full days only: a row for the day in progress (if CoinGecko sends one) is rebuilt from intraday rows.
  const candles = (await dailyRows(id, from, now)).filter((c) => c.time < today);
  if (!candles.length) throw new Error("empty ohlc/range");

  // Samples at exactly 00:00 UTC belong to the day that just closed (the last sample is live and is skipped).
  const at = (pairs: [number, number][] | undefined) => {
    const m = new Map<number, number>();
    for (const [ms, v] of pairs ?? []) {
      const t = Math.round(ms / 1000);
      if (t % DAY === 0 && ok(v)) m.set(t, v);
    }
    return m;
  };
  const volAt = at(mc.total_volumes);
  const capAt = at(mc.market_caps);
  const priceAt = at(mc.prices);

  // Day D's volume and supply are the 00:00 samples of day D+1 (its close).
  const supply: (number | null)[] = [];
  let last: { t: number; s: number } | null = null;
  for (const c of candles) {
    c.volume = volAt.get(c.time + DAY) ?? 0;
    const cap = capAt.get(c.time + DAY);
    const px = priceAt.get(c.time + DAY);
    if (cap != null && px != null) last = { t: c.time, s: cap / px };
    supply.push(last && c.time - last.t <= SUPPLY_CARRY ? last.s : null);
  }
  return { candles, supply };
}

type Intraday = {
  /** Hourly candles since yesterday 00:00 UTC, open-time stamped */
  rows: Candle[];
  /** Live price and market cap (null when /simple/price didn't answer) */
  price: number | null;
  cap: number | null;
};

/** Hourly OHLC since yesterday 00:00 UTC plus the live price and market cap. Cached for minutes. */
async function getIntraday(id: string): Promise<Intraday> {
  "use cache";
  cacheLife("minutes");
  const now = Math.floor(Date.now() / 1000);
  const from = Math.floor(now / DAY) * DAY - DAY;
  const [rows, live] = await Promise.all([
    cg.core<Row[]>(`/coins/${id}/ohlc/range`, { vs_currency: "usd", from, to: now, interval: "hourly" }),
    cg.core<SimplePrice>("/simple/price", { ids: id, vs_currencies: "usd", include_market_cap: true, precision: "full" }).catch(() => null),
  ]);
  if (!Array.isArray(rows)) throw new Error("bad ohlc payload");
  const out: Candle[] = [];
  for (const [ms, o, h, l, c] of rows) {
    if ([o, h, l, c].every(ok)) out.push({ time: Math.round(ms / 1000) - HOUR, open: o, high: h, low: l, close: c, volume: 0 });
  }
  out.sort((a, b) => a.time - b.time);
  const price = live?.[id]?.usd;
  const cap = live?.[id]?.usd_market_cap;
  return { rows: out, price: ok(price) ? price : null, cap: ok(cap) ? cap : null };
}

/**
 * The days after the cached history's last full day, up to today, each built
 * exactly from that day's hourly rows (first open, highest high, lowest
 * low, last close); today closes at the live price when there is one. A day
 * with no closed rows yet gets no candle.
 */
function daysAfter(lastDay: number, live: Intraday): { candles: Candle[]; supply: number | null } {
  const now = Math.floor(Date.now() / 1000);
  const today = Math.floor(now / DAY) * DAY;
  const byDay = new Map<number, Candle>();
  for (const r of live.rows) {
    const d = Math.floor(r.time / DAY) * DAY;
    if (d <= lastDay || d > today) continue;
    const cur = byDay.get(d);
    if (!cur) byDay.set(d, { ...r, time: d });
    else {
      cur.high = Math.max(cur.high, r.high);
      cur.low = Math.min(cur.low, r.low);
      cur.close = r.close;
    }
  }
  const t = byDay.get(today);
  if (t && live.price != null) {
    t.close = live.price;
    t.high = Math.max(t.high, live.price);
    t.low = Math.min(t.low, live.price);
  }
  const supply = live.cap != null && live.price != null ? live.cap / live.price : null;
  return { candles: [...byDay.values()].sort((a, b) => a.time - b.time), supply };
}

/** A candle in market cap: the day's OHLC times that day's circulating supply. */
const capOf = (c: Candle, s: number | null): Candle | null =>
  s != null && s > 0 ? { time: c.time, open: c.open * s, high: c.high * s, low: c.low * s, close: c.close * s, volume: c.volume } : null;

/** Candle width for a long span: daily up to ~200 days, then weekly up to ~200 weeks, then monthly. */
function longWidth(spanDays: number): "day" | "week" | "month" {
  if (spanDays <= 200) return "day";
  if (spanDays <= 200 * 7) return "week";
  return "month";
}

/** 90D, 1Y and All for a listed coin. */
export async function getCoinLong(id: string, range: "90D" | "1Y" | "All"): Promise<CoinSeries> {
  "use cache";
  // Today's candle moves; the history under it is cached for hours on its own.
  cacheLife("minutes");
  if (!HAS_PRO || !isCoinId(id)) throw new Error("coin chart needs the Analyst plan");
  const [hist, live] = await Promise.all([
    getHistory(id, range === "90D" ? 90 : range === "1Y" ? 365 : "max"),
    getIntraday(id).catch(() => null),
  ]);
  const daily = hist.candles.map((c) => ({ ...c }));
  const supply = [...hist.supply];
  if (live) {
    const tail = daysAfter(daily[daily.length - 1].time, live);
    for (const c of tail.candles) {
      daily.push(c);
      supply.push(tail.supply ?? supply[supply.length - 1] ?? null);
    }
  }
  const dailyCaps = daily.map((c, i) => capOf(c, supply[i]));
  const knownCaps = dailyCaps.filter((c): c is Candle => c != null);
  // A cap series is only offered when CoinGecko has supply for most of the span.
  const withCaps = knownCaps.length >= daily.length * 0.5;

  const span = (daily[daily.length - 1].time - daily[0].time) / DAY + 1;
  const width = longWidth(span);
  if (width === "day") {
    return { candles: daily, interval: DAY, volume: daily.some((c) => c.volume > 0), ...(withCaps ? { caps: knownCaps } : {}) };
  }
  const candles = groupByCalendar(daily, width);
  return {
    candles,
    interval: width === "week" ? 7 * DAY : 30 * DAY,
    volume: candles.some((c) => c.volume > 0),
    daily,
    ...(withCaps ? { caps: groupByCalendar(knownCaps, width), dailyCaps } : {}),
  };
}

/** 1D, 7D and 30D from /coins/{id}/ohlc (no volume): the fallback when onchain candles are missing or short. */
export async function getCoinShort(id: string, range: "1D" | "7D" | "30D"): Promise<CoinSeries> {
  "use cache";
  cacheLife("minutes");
  if (!HAS_KEY || !isCoinId(id)) throw new Error("coin chart needs a key");
  // 1 day: 30-minute rows. 7 days: hourly (paid plans). 30 days: 4-hour rows.
  const q = range === "1D" ? { days: 1 } : range === "7D" ? { days: 7, ...(HAS_PRO ? { interval: "hourly" } : {}) } : { days: 30 };
  const rows = await cg.core<Row[]>(`/coins/${id}/ohlc`, { vs_currency: "usd", ...q });
  if (!Array.isArray(rows) || rows.length < 2) throw new Error("empty ohlc");
  const step = Math.round((rows[rows.length - 1][0] - rows[rows.length - 2][0]) / 1000);
  const candles = rows
    .filter((r) => r.slice(1).every((v) => Number.isFinite(v) && v > 0))
    .map(([ms, o, h, l, c]) => ({ time: Math.round(ms / 1000) - step, open: o, high: h, low: l, close: c, volume: 0 }));
  // 7D without hourly rows comes back as 4-hour rows (42 bars); keep it, it is inside 40-200.
  return { candles, interval: step, volume: false };
}
