import "server-only";
import { cacheLife } from "next/cache";
import { cg } from "../cg/client";
import { getMarketUniverse } from "../cg/movers";
import type { TokenReport } from "../report";
import { twinOf, type TokenView, type TwinFacts } from "./twin";
import { applyTwin, type CoinFigures } from "./twin-view";

/**
 * The page's view of a report. For most mints it is the report unchanged. For
 * a twin mint (wrapped SOL, see ./twin) the cap figures become the listed
 * coin's, from CoinGecko: the market cap, the cap levels (circulating SOL), the
 * Read and the Safety rows that quote them, and the age (SOL's CoinGecko
 * history, not the oldest wrapped-SOL pool). The Read's market sentence is
 * dropped there, because it would compare SOL with itself.
 *
 * Never throws and never waits long: when CoinGecko's figures don't arrive in
 * time, the report is returned unchanged and the header labels its cap as the
 * wrapped supply's value.
 */

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p.catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), ms))]);

/** The cached top-coins list the Markets page and the watchlist already load (no call of its own when it is warm). */
async function fromUniverse(id: string): Promise<CoinFigures | null> {
  const u = await getMarketUniverse();
  if (u.status !== "ok") return null;
  const c = u.coins.find((x) => x.id === id);
  return c && c.marketCap != null && c.marketCap > 0 && c.price != null && c.price > 0 ? { marketCap: c.marketCap, price: c.price } : null;
}

/** One coin's row from /coins/markets, when the shared list isn't ready. Throws on failure (never cached). */
async function fromMarkets(id: string): Promise<CoinFigures> {
  "use cache";
  cacheLife("minutes");
  const rows = await cg.core<{ market_cap?: number; current_price?: number }[]>("/coins/markets", { vs_currency: "usd", ids: id });
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !(Number(row.market_cap) > 0) || !(Number(row.current_price) > 0)) throw new Error("no market row");
  return { marketCap: Number(row.market_cap), price: Number(row.current_price) };
}

/** unix seconds of the coin's first daily price on CoinGecko. Throws on failure (never cached). */
async function listedSince(id: string): Promise<number> {
  "use cache";
  cacheLife("days");
  const mc = await cg.core<{ prices?: [number, number][] }>(`/coins/${id}/market_chart`, { vs_currency: "usd", days: "max", interval: "daily" });
  const first = mc?.prices?.find((p) => Number.isFinite(p[1]) && p[1] > 0);
  if (!first) throw new Error("empty market_chart");
  return Math.floor(first[0] / 1000);
}

/** What a twin mint's view needs from CoinGecko; null for every other mint. Started beside the report so it adds no wait. */
export type TwinData = { coinId: string; name: string; coin: CoinFigures | null; since: number | null } | null;

export async function loadTwin(address: string): Promise<TwinData> {
  const t = twinOf(address);
  if (!t) return null;
  const [fromList, since] = await Promise.all([within(fromUniverse(t.coinId), 2500), within(listedSince(t.coinId), 3000)]);
  const coin = fromList ?? (await within(fromMarkets(t.coinId), 3000));
  return { ...t, coin, since };
}

/** The page's view of a report (see the module note), from data loadTwin already fetched. */
export function viewOf(r: TokenReport, data: TwinData): TokenView {
  if (!data || twinOf(r.address)?.coinId !== data.coinId) return r;
  const facts: TwinFacts = { coinId: data.coinId, name: data.name, wrappedCap: r.marketCap, listedSince: data.since, coinCap: false };
  if (!data.coin) return { ...r, twin: facts };
  try {
    return applyTwin(r, data.coin, { ...facts, coinCap: true });
  } catch {
    return { ...r, twin: facts };
  }
}

export async function withListedTwin(r: TokenReport): Promise<TokenView> {
  return viewOf(r, await loadTwin(r.address));
}
