import "server-only";
import { cacheLife } from "next/cache";
import { cg, HAS_PRO, PLAN } from "./client";
import { getCategories, getTrendingPools } from "./onchain";
import { buildTrendingExtras } from "../hub-report";
import type { TrendingExtras } from "../hub-types";
import {
  buildTrendingRows,
  narrativesFromCategories,
  narrativesFromTrending,
  summarizeTrending,
  trendingUnavailableText,
  TRENDING_SHOWN,
  type CategoriesStatus,
  type NarrativesReport,
  type TrendingFetchStatus,
  type TrendingReport,
  type TrendingResult,
  type TrendingStatus,
  type TrendWindow,
} from "../market-report";

export type { TrendingResult } from "../market-report";

/**
 * Home page data. At most three CoinGecko calls per cache window:
 * trending pools (24h), trending pools (1h) and, with an Analyst key,
 * onchain categories. Everything else is derived from those.
 *
 * ONE SNAPSHOT: the report, its rows and the per-pool extras (sparkline path,
 * buyers and sellers) all come from one cached read of the trending list
 * (trendingSnapshot), so a row's reason, counts and change can never disagree.
 * Nothing else here caches a second copy of the list.
 *
 * Transient failures (429, 5xx) throw out of the cached function so they are
 * never cached; callers catch them and render a calm unavailable state that
 * names the failure (see getTrendingResult).
 */

/** HTTP status of a CoinGecko failure, read defensively: the error may have crossed a cache boundary. */
function httpStatus(e: unknown): number | null {
  if (e && typeof e === "object" && "status" in e && typeof (e as { status: unknown }).status === "number") return (e as { status: number }).status;
  const m = /CoinGecko (\d{3})/.exec(e instanceof Error ? e.message : String(e));
  return m ? Number(m[1]) : null;
}

/**
 * getTrendingPools returns [] both for a real empty list and for a refused
 * request (it maps 4xx to empty so pages degrade). Only when the list is empty,
 * ask once more with the same query to tell the two apart. Transient failures
 * still throw so nothing wrong is cached.
 */
async function whyEmpty(window: TrendWindow): Promise<"empty" | "auth"> {
  try {
    await cg.onchain(`/networks/solana/trending_pools`, { duration: window, include: "base_token,quote_token,dex" });
    return "empty";
  } catch (e) {
    const status = httpStatus(e);
    if (status != null && [400, 401, 403, 404, 422].includes(status)) return "auth";
    throw e;
  }
}

/** The report and its extras from one read of the trending list. Extras are a plain record so the entry serializes simply. */
export type TrendingSnapshot = { report: TrendingReport; extras: Record<string, TrendingExtras> };

async function trendingSnapshot(window: TrendWindow): Promise<TrendingSnapshot> {
  "use cache";
  cacheLife("minutes");
  const pools = await getTrendingPools(window);
  const poolCount = pools.length;
  const emptyWhy = poolCount === 0 ? await whyEmpty(window) : null;
  // Pool ages and paths are measured against the time this snapshot was taken.
  const now = Date.now();
  const rows = buildTrendingRows(pools, window, now, 20);
  const status: TrendingStatus = rows.length ? "ok" : poolCount > 0 ? "filtered" : (emptyWhy ?? "empty");
  const report: TrendingReport = { window, rows, summary: summarizeTrending(rows.slice(0, TRENDING_SHOWN), window), asOf: now, poolCount, status };
  // Extras for exactly the pools behind the rows, from this same payload.
  const rowPools = new Set(rows.map((r) => r.pool));
  const extras = buildTrendingExtras(
    pools.filter((p) => rowPools.has(p.address)),
    now,
  );
  return { report, extras: Object.fromEntries(extras) };
}

/** The cached snapshot, or null when the list failed transiently (429, 5xx). Never throws. */
export async function getTrendingSnapshot(window: TrendWindow): Promise<TrendingSnapshot | null> {
  try {
    return await trendingSnapshot(window);
  } catch {
    return null;
  }
}

/** The trending report from the shared snapshot. Throws on transient failures (use getTrendingResult to get a status instead). */
export async function getTrendingReport(window: TrendWindow): Promise<TrendingReport> {
  return (await trendingSnapshot(window)).report;
}

function resultOf(report: TrendingReport): TrendingResult {
  return { status: report.status, report, plan: PLAN, message: report.rows.length ? null : trendingUnavailableText(report.status, PLAN) };
}

function failedResult(e: unknown): TrendingResult {
  const status: TrendingFetchStatus = httpStatus(e) === 429 ? "rate-limited" : "error";
  return { status, report: null, plan: PLAN, message: trendingUnavailableText(status, PLAN) };
}

/** The trending report plus a status that names the failure, for the empty and error states. Never throws. */
export async function getTrendingResult(window: TrendWindow): Promise<TrendingResult> {
  try {
    return resultOf(await getTrendingReport(window));
  } catch (e) {
    return failedResult(e);
  }
}

/**
 * The result and its extras (keyed by pool address) from one snapshot. On a
 * transient failure the result names it and extras is empty. Never throws.
 * src/lib/cg/hub.ts wraps this as getTrendingBundle (adding community votes).
 */
export async function getTrendingWithExtras(window: TrendWindow): Promise<{ result: TrendingResult; extras: Map<string, TrendingExtras> }> {
  try {
    const snap = await trendingSnapshot(window);
    return { result: resultOf(snap.report), extras: new Map(Object.entries(snap.extras)) };
  } catch (e) {
    return { result: failedResult(e), extras: new Map() };
  }
}

/**
 * Returns null instead of throwing, for components that can live without the list.
 * A non-null report carries `status` ("ok" | "filtered" | "empty" | "auth") and
 * `poolCount`; null means a transient failure (use getTrendingResult to tell a
 * rate limit from other errors).
 */
export async function tryTrendingReport(window: TrendWindow): Promise<TrendingReport | null> {
  return (await getTrendingResult(window)).report;
}

export async function getNarratives(): Promise<NarrativesReport> {
  let categories: CategoriesStatus = "no-key";
  if (HAS_PRO) {
    try {
      const cats = await getCategories();
      if (!cats) categories = "denied";
      else {
        const items = narrativesFromCategories(cats);
        if (items.length) return { source: "categories", items, categories: "used" };
        categories = "no-movers";
      }
    } catch {
      categories = "failed";
    }
  }
  // Reuses the cached 24h trending snapshot, so this costs no extra call. Grouped over the
  // rows the trending table shows, so its counts match the table.
  const trending = await getTrendingResult("24h");
  const items = trending.report ? narrativesFromTrending(trending.report.rows.slice(0, TRENDING_SHOWN)) : [];
  if (items.length) return { source: "trending", items, categories };
  // "ok" with no items means too few rows to group, which is not a failure worth naming.
  return trending.status === "ok" ? { source: "none", items: [], categories } : { source: "none", items: [], categories, trending: trending.status };
}
