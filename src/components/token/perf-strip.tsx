import { Suspense } from "react";
import { cacheLife } from "next/cache";
import clsx from "clsx";
import { Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { capabilities, getOhlcv } from "@/lib/cg/onchain";
import { chartCoinId, getCoinLong, getCoinShort, isCoinId } from "@/lib/cg/coin-chart";
import { RANGES } from "@/lib/ranges";
import type { TokenView } from "@/lib/share/twin";
import type { Candle } from "@/lib/types";
import { RAIL_HEAD } from "./tabs-phone";

/**
 * Performance strip (v5, TradingView's performance row): the price change
 * over 24 hours, 7, 30 and 90 days, each a label over a coloured figure in an
 * open four-column grid. 24h is the report's own change. 7d, 30d and 90d are
 * the chart's own figures, read from the same series the chart draws for
 * that range (same calls, so they share the cache), so the strip and the
 * chart's "Down 6.1% over 7 days" never disagree:
 *  - 7D and 30D: CoinGecko's onchain candles (token-level on the Analyst plan,
 *    else the main pool's side for this token); for a listed coin whose
 *    onchain candles come back short, CoinGecko's own price data for the coin.
 *  - 90D: for a listed coin, CoinGecko's daily price history for the coin (the
 *    chart's 90D source; wrapped SOL reads SOL's); otherwise onchain daily candles.
 * One decimal, like the rest of the page. A failed read says "Didn't load"; a
 * token younger than the window says "No history".
 */

type Cell = {
  key: string;
  label: string;
  value: number | null;
  /** Why there is no value: shown in place of the figure */
  missing?: string;
  tip: string;
};

type Range = "7D" | "30D" | "90D";
const RANGE_DAYS: Record<Range, number> = { "7D": 7, "30D": 30, "90D": 90 };
const ONCHAIN_NOUN: Record<Range, string> = { "7D": "onchain hourly candles", "30D": "onchain 4-hour candles", "90D": "onchain daily candles" };

/** A loaded series and where it came from, or a failed read. */
type Series = { candles: Candle[]; interval: number; source: string; coin: boolean } | { failed: true; source: string };

/** "Sep 4" or "Sep 4, 14:00 UTC" */
function utcWhen(t: number, withTime: boolean): string {
  const d = new Date(t * 1000);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (!withTime) return date;
  return `${date}, ${d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" })} UTC`;
}

const spanOf = (c: Candle[], interval: number) => (c.length ? c[c.length - 1].time + interval - c[0].time : 0);

/**
 * The chart's change for a range: the first candle's open to the last
 * candle's close, the exact sum the chart's takeaway line does. When the
 * candles cover less than 90% of the window, the cell never passes a shorter
 * move off as the full window: "No history" when the token (or the coin's
 * CoinGecko history) really is younger than the window, else "Didn't load".
 */
function rangeCell(s: Series, range: Range, label: string, ageDays: number | null): Cell {
  const days = RANGE_DAYS[range];
  const retry = "Reload in a minute to retry.";
  if ("failed" in s || !s.candles.length) {
    return { key: label, label, value: null, missing: "Didn't load", tip: `${s.source} for the last ${days} days didn't load. ${retry}` };
  }
  const { candles, interval } = s;
  const first = candles[0];
  const last = candles[candles.length - 1];
  const withTime = interval < 86_400;
  if (spanOf(candles, interval) < days * 86_400 * 0.9 || !(first.open > 0) || !(last.close > 0)) {
    // A listed coin's CoinGecko history that starts late is real; onchain candles that stop short of an older token's age are a short read.
    const young = s.coin || ageDays == null || ageDays < days * 0.9;
    return young
      ? { key: label, label, value: null, missing: "No history", tip: `${s.source}: the earliest is from ${utcWhen(first.time, withTime)}, less than ${days} days ago.` }
      : {
          key: label,
          label,
          value: null,
          missing: "Didn't load",
          tip: `${s.source} came back short (the oldest starts ${utcWhen(first.time, withTime)}), though the token's pools are older than ${days} days. ${retry}`,
        };
  }
  return {
    key: label,
    label,
    value: (last.close / first.open - 1) * 100,
    tip: `From the open at ${utcWhen(first.time, withTime)} to the latest close, from ${s.source}. The same figure the chart shows on its ${range} range.`,
  };
}

/**
 * One range's onchain candles, loaded exactly as the chart's range switcher
 * loads them: token-level on the Analyst plan, else the main pool's side for
 * this token. Throws (never cached) when the candles are short and a read failed.
 */
async function onchainCandles(address: string, pool: string | null, range: Range): Promise<Candle[]> {
  "use cache";
  cacheLife("minutes");
  const { interval, ...spec } = RANGES[range];
  const want = RANGE_DAYS[range] * 86_400 * 0.9;
  let failed = false;
  let c = capabilities.pro ? await getOhlcv({ kind: "token", address }, spec).catch(() => ((failed = true), [] as Candle[])) : [];
  if (spanOf(c, interval) < want && pool) {
    const own = await getOhlcv({ kind: "pool", address: pool, token: address }, spec).catch(() => ((failed = true), [] as Candle[]));
    if (spanOf(own, interval) > spanOf(c, interval)) c = own;
  }
  if (failed && spanOf(c, interval) < want) throw new Error("ohlcv failed");
  return c;
}

async function onchainSeries(address: string, pool: string | null, range: Range): Promise<Series> {
  const source = `CoinGecko's ${ONCHAIN_NOUN[range]}`;
  try {
    return { candles: await onchainCandles(address, pool, range), interval: RANGES[range].interval, source, coin: false };
  } catch {
    return { failed: true, source };
  }
}

/** A listed coin's series for a range, from CoinGecko's own price data (the chart's source for 90D, its fallback for 7D and 30D). */
async function coinSeries(coin: string, label: string, range: Range): Promise<Series> {
  const source = range === "90D" ? `CoinGecko's daily price history for ${label}` : `CoinGecko's price data for ${label}`;
  try {
    const s = range === "90D" ? await getCoinLong(coin, "90D") : await getCoinShort(coin, range);
    return { candles: s.candles, interval: s.interval, source, coin: true };
  } catch {
    return { failed: true, source };
  }
}

const covers = (s: Series, range: Range) => !("failed" in s) && spanOf(s.candles, s.interval) >= RANGE_DAYS[range] * 86_400 * 0.9;

/** The series the chart draws for this range (see the module note). */
async function chartSeries(r: TokenView, range: Range): Promise<Series> {
  const pool = r.mainPool?.address ?? null;
  const id = r.info?.coingeckoId;
  const coin = isCoinId(id) ? chartCoinId(id) : null;
  const label = r.twin?.name ?? (r.symbol || r.name);
  if (coin && range === "90D") {
    // CoinGecko's history first; a coin listed under 90 days ago comes back short, and that is real ("No history").
    const s = await coinSeries(coin, label, range);
    if (!("failed" in s)) return s;
    const o = await onchainSeries(r.address, pool, range);
    return covers(o, range) ? o : s;
  }
  const s = await onchainSeries(r.address, pool, range);
  if (covers(s, range) || !coin) return s;
  const c = await coinSeries(coin, label, range);
  if (covers(c, range)) return c;
  // Neither covers the window: keep whichever reaches further back, a failure only when both failed.
  if ("failed" in c) return s;
  if ("failed" in s) return c;
  return spanOf(c.candles, c.interval) > spanOf(s.candles, s.interval) ? c : s;
}

/** The day's figure leads at 22px; the longer windows are context at 15px. */
function PerfCell({ c, lead = false }: { c: Cell; lead?: boolean }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <span className="text-label text-ink-3">
        <Term tip={c.tip}>{c.label}</Term>
      </span>
      {c.value != null && Number.isFinite(c.value) ? (
        <Signed value={c.value} digits={1} className={clsx("num whitespace-nowrap", lead ? "num-22" : "num-15 pt-1")} />
      ) : (
        <span className="text-label leading-6 text-ink-3">{c.missing ?? "No data"}</span>
      )}
    </div>
  );
}

async function LongCells({ r }: { r: TokenView }) {
  const [week, month, quarter] = await Promise.all([chartSeries(r, "7D"), chartSeries(r, "30D"), chartSeries(r, "90D")]);
  return (
    <>
      <PerfCell c={rangeCell(week, "7D", "7d", r.ageDays)} />
      <PerfCell c={rangeCell(month, "30D", "30d", r.ageDays)} />
      <PerfCell c={rangeCell(quarter, "90D", "90d", r.ageDays)} />
    </>
  );
}

function CellSkeleton() {
  return (
    <div className="grid content-start gap-1" aria-hidden>
      <div className="skeleton h-[18px] w-8" />
      <div className="skeleton h-6 w-16" />
    </div>
  );
}

export function PerformanceSection({ r, className }: { r: TokenView; className?: string }) {
  const win = r.changeWindowHours;
  const young = win > 0 && win < 23.5;
  const dayLabel = young ? `${win < 1 ? Math.max(1, Math.round(win * 60)) + "m" : Math.round(win) + "h"}` : "24h";
  const day: Cell = {
    key: "24h",
    label: dayLabel,
    value: r.change24h,
    missing: "No data",
    tip: young
      ? `The main pool is only ${dayLabel} old, so this is the change since it opened, per GeckoTerminal.`
      : "Price change over the last 24 hours, per CoinGecko's onchain data for the main pool.",
  };

  return (
    <section className={className} aria-labelledby="perf-title">
      <header className={RAIL_HEAD}>
        <h3 id="perf-title">
          Performance<span>price change in USD</span>
        </h3>
      </header>
      <div className="grid grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))] items-start gap-x-3 pt-1 pb-1">
        <PerfCell c={day} lead />
        <Suspense
          fallback={
            <>
              <CellSkeleton />
              <CellSkeleton />
              <CellSkeleton />
            </>
          }
        >
          <LongCells r={r} />
        </Suspense>
      </div>
    </section>
  );
}
