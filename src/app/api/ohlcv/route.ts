import { NextResponse, type NextRequest } from "next/server";
import { getOhlcv, capabilities } from "@/lib/cg/onchain";
import { chartCoinId, getCoinLong, getCoinShort, isCoinId } from "@/lib/cg/coin-chart";
import { MAX_BARS, ONCHAIN_SPEC, RANGE_SECONDS, aggregateCandles, groupByCalendar, isChartRange, isThin, packLine, spanOf, type ChartRange, type OhlcvResponse } from "@/lib/ranges";
import type { Candle } from "@/lib/types";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Candles for the chart's range switcher.
 *
 * Listed tokens (`coin`, a CoinGecko id): 90D, 1Y and All come from
 * CoinGecko's daily OHLC (grouped to weeks or months for long spans), with
 * daily volume and the same candles in CoinGecko's historical market cap
 * (`caps`, and `line.caps` for the daily line) for the MC axis. 1D, 7D and 30D stay onchain, where every candle has its own
 * volume, and fall back to CoinGecko's OHLC (no volume) when the onchain series
 * is thin: missing, under half the range, or full of gaps (isThin).
 *
 * Onchain: token-level candles on the Analyst plan; the main pool when those
 * are thin and the pool has more. When
 * those cover under 80% of the range and a longer-lived pool (`hist`, picked
 * by the page among pools with real liquidity) exists, its candles are read
 * too and the longer series wins. 1Y and All ask for daily candles and group
 * them to weeks when there would be more than 200.
 *
 * Every failure falls through to the next source; the response is empty only
 * when nothing loaded, and the chart says so.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const token = sp.get("token") ?? "";
  const pool = sp.get("pool") ?? "";
  const hist = sp.get("hist") ?? "";
  const coinParam = sp.get("coin") ?? "";
  const coin = isCoinId(coinParam) ? chartCoinId(coinParam) : "";
  const rangeParam = sp.get("range") ?? "7D";
  if (!isChartRange(rangeParam) || (!BASE58.test(token) && !BASE58.test(pool))) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const range: ChartRange = rangeParam;
  const listed = isCoinId(coin);
  const want = RANGE_SECONDS[range];
  const headers = { "cache-control": "public, max-age=60" };

  if (listed && (range === "90D" || range === "1Y" || range === "All")) {
    const s = await getCoinLong(coin, range).catch(() => null);
    if (s?.candles.length) {
      const body: OhlcvResponse = {
        candles: s.candles,
        interval: s.interval,
        volume: s.volume,
        source: "coingecko",
        ...(s.daily ? { line: packLine(s.daily, s.dailyCaps) } : {}),
        ...(s.caps?.length ? { caps: s.caps } : {}),
      };
      return NextResponse.json(body, { headers });
    }
  }

  const { interval, ...spec } = ONCHAIN_SPEC[range];
  const side = BASE58.test(token) ? { token } : {};
  let candles: Candle[] =
    capabilities.pro && BASE58.test(token) ? await getOhlcv({ kind: "token", address: token }, spec).catch(() => []) : [];
  if (isThin(candles, interval, want) && BASE58.test(pool)) {
    // Ask for this token's side of the pool: in many pools it is the quote, and "base" would chart the other token.
    const own = await getOhlcv({ kind: "pool", address: pool, ...side }, spec).catch(() => [] as Candle[]);
    if (own.length > candles.length) candles = own;
  }
  if (BASE58.test(hist) && hist !== pool && (want == null || spanOf(candles, interval) < want * 0.8)) {
    const older = await getOhlcv({ kind: "pool", address: hist, ...side }, spec).catch(() => [] as Candle[]);
    if (spanOf(older, interval) > spanOf(candles, interval) * 1.2) candles = older;
  }

  if (listed && (range === "1D" || range === "7D" || range === "30D") && isThin(candles, interval, want)) {
    const s = await getCoinShort(coin, range).catch(() => null);
    if (s && spanOf(s.candles, s.interval) > spanOf(candles, interval)) {
      return NextResponse.json({ ...s, source: "coingecko" } satisfies OhlcvResponse, { headers });
    }
  }

  let out = { candles, interval };
  let line: OhlcvResponse["line"];
  if (spec.timeframe === "day" && candles.length > MAX_BARS) {
    out = candles.length > MAX_BARS * 7 ? { candles: groupByCalendar(candles, "month"), interval: 2_592_000 } : { candles: groupByCalendar(candles, "week"), interval: 604_800 };
    line = packLine(candles);
  } else if (candles.length > MAX_BARS * 1.25) {
    out = aggregateCandles(candles, interval, Math.ceil(candles.length / MAX_BARS));
  }
  const body: OhlcvResponse = { candles: out.candles, interval: out.interval, source: "geckoterminal", volume: out.candles.some((c) => c.volume > 0), ...(line ? { line } : {}) };
  return NextResponse.json(body, { headers });
}
