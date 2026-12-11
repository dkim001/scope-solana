import "server-only";
import { cacheLife } from "next/cache";
import { cg, CgError, HAS_PRO } from "./client";
import { aggregate, netWalletTrades, type Aggregate, type WalletLegs } from "@/lib/kols/aggregate";
import { KOLS, type KolStatus } from "@/lib/kols/list";
import { valuation } from "@/lib/market-report";
import { isTokenizedAsset } from "@/lib/tokenized";

/**
 * KOL sweep loaders (CoinGecko Analyst plan). One cached call per tracked
 * wallet reads its swaps over the last 24 hours (one page of 300, the newest
 * first), and one cached aggregate nets them, ranks the tokens and looks up
 * token details for the ones on screen.
 *
 * Budget (research-kols.json): 500,000 calls a month is about 11 a minute. A
 * full refresh is 81 wallet calls plus up to 4 tokens/multi calls, at
 * concurrency 8 (about 5 seconds). Active wallets refresh at most every 30
 * minutes, quiet ones hourly, the aggregate every 15 minutes, and only when
 * someone visits. Without an Analyst key nothing is called: "needs-key".
 */

const NET = "/networks/solana";
const DAY = 24 * 3600;
/** Rows per wallet page, the API maximum. */
const PAGE = 300;
const CONCURRENCY = 8;
/** tokens/multi takes at most 50 addresses; at most this many calls per refresh. */
const META_CHUNK = 50;
const META_CALLS = 4;
/**
 * "What KOLs are buying" tokens whose details (cap, liquidity, volume) are
 * looked up, most buyers first. Only these can be screened, so the page lists
 * exactly these and says how many more had two or more buyers.
 */
export const BUYING_DETAILED = 120;

type Attrs = Record<string, unknown>;
type RawTradePage = { data?: { attributes: Attrs }[]; meta?: { next_cursor?: string | null } };

type WalletRead =
  | { ok: true; legs: ReturnType<typeof netWalletTrades>; rows: number; capped: boolean; since: number | null; fetchedAt: number }
  | { ok: false; refused: boolean };

/**
 * One wallet's netted legs over the last 24h. The window ends 60 seconds ago
 * (the API refuses a `to` in the future). Transient failures (429, 5xx,
 * timeouts) throw so they are never cached; refusals (400-422) are cached
 * briefly and reported as not loaded.
 */
async function readWallet(wallet: string): Promise<WalletRead> {
  "use cache";
  const fetchedAt = Math.floor(Date.now() / 1000);
  const to = fetchedAt - 60;
  const from = to - DAY;
  let raw: RawTradePage;
  try {
    raw = await cg.onchain<RawTradePage>(`${NET}/wallets/${wallet}/trades`, { from, to, per_page: PAGE });
  } catch (e) {
    const status = e instanceof CgError ? e.status : 0;
    if ([400, 401, 403, 404, 422].includes(status)) {
      cacheLife("minutes");
      return { ok: false, refused: status === 401 || status === 403 };
    }
    throw e;
  }
  const rows = (raw.data ?? []).map((d) => d.attributes);
  const legs = netWalletTrades(rows);
  const capped = rows.length >= PAGE || !!raw.meta?.next_cursor;
  let since: number | null = null;
  if (capped) {
    for (const a of rows) {
      const ms = Date.parse(String(a.block_timestamp));
      if (Number.isFinite(ms) && (since === null || ms / 1000 < since)) since = Math.floor(ms / 1000);
    }
  }
  if (rows.length === 0) cacheLife("hours");
  else cacheLife({ stale: 300, revalidate: 1800, expire: 7200 });
  return { ok: true, legs, rows: rows.length, capped, since, fetchedAt };
}

export type TokenMeta = {
  symbol: string;
  name: string;
  image: string | null;
  priceUsd: number | null;
  /**
   * Market cap, or FDV when CoinGecko has no market cap or reports one above
   * the FDV (which can't be right), from the shared valuation() so a token
   * reads the same on every page
   */
  capUsd: number | null;
  /** True when capUsd is the FDV */
  capIsFdv: boolean;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

async function readMeta(mints: string[]): Promise<{ meta: Record<string, TokenMeta>; failed: number }> {
  const meta: Record<string, TokenMeta> = {};
  let failed = 0;
  const chunks: string[][] = [];
  for (let i = 0; i < mints.length && chunks.length < META_CALLS; i += META_CHUNK) chunks.push(mints.slice(i, i + META_CHUNK));
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const raw = await cg.onchain<{ data?: { attributes: Attrs }[] }>(`${NET}/tokens/multi/${chunk.join(",")}`);
        for (const { attributes: a } of raw.data ?? []) {
          const address = typeof a.address === "string" ? a.address : null;
          if (!address) continue;
          const val = valuation({ marketCapUsd: num(a.market_cap_usd), fdvUsd: num(a.fdv_usd) });
          const img = typeof a.image_url === "string" && a.image_url && a.image_url !== "missing.png" ? a.image_url : null;
          const vol = a.volume_usd && typeof a.volume_usd === "object" ? num((a.volume_usd as Attrs).h24) : null;
          meta[address] = {
            symbol: String(a.symbol ?? ""),
            name: String(a.name ?? ""),
            image: img,
            priceUsd: num(a.price_usd),
            capUsd: val.cap,
            capIsFdv: val.cap != null && val.kind === "FDV",
            liquidityUsd: num(a.total_reserve_in_usd),
            volume24hUsd: vol,
          };
        }
      } catch {
        failed += 1;
      }
    }),
  );
  return { meta, failed };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export type KolSweep = Aggregate & {
  status: KolStatus;
  /** Oldest wallet read among the loaded wallets (unix seconds): every figure is at least this fresh */
  asOf: number;
  /** Newest wallet read (unix seconds) */
  newest: number;
  hours: 24;
  total: number;
  /** KOL indexes whose wallet loaded */
  loaded: number[];
  /** KOL indexes whose wallet didn't load */
  failed: number[];
  /** Raw rows read before netting */
  rows: number;
  meta: Record<string, TokenMeta>;
  /** tokens/multi calls that failed */
  metaFailed: number;
};

const empty = (status: KolStatus): KolSweep => ({
  status,
  asOf: 0,
  newest: 0,
  hours: 24,
  total: KOLS.length,
  loaded: [],
  failed: KOLS.map((_, i) => i),
  rows: 0,
  board: [],
  byMint: {},
  feed: [],
  recentByKol: {},
  buying: [],
  meta: {},
  metaFailed: 0,
});

/**
 * The shared 24h sweep of every tracked KOL wallet. Never throws: without a
 * key it returns "needs-key" with zero calls, and when no wallet loads,
 * "unavailable". Partial sweeps are "ok" with `failed` listing the wallets
 * left out, and cache for a shorter time so they are retried sooner.
 */
export async function getKolSweep(): Promise<KolSweep> {
  "use cache";
  if (!HAS_PRO) {
    cacheLife("hours");
    return empty("needs-key");
  }
  try {
    const reads = await mapLimit(KOLS, CONCURRENCY, async (k): Promise<WalletRead> => {
      try {
        return await readWallet(k.wallet);
      } catch {
        return { ok: false, refused: false };
      }
    });
    const wallets: WalletLegs[] = reads.map((r, w) =>
      r.ok
        ? { w, loaded: true, legs: r.legs, capped: r.capped, since: r.since, fetchedAt: r.fetchedAt }
        : { w, loaded: false, legs: [], capped: false, since: null, fetchedAt: null },
    );
    const loaded = wallets.filter((x) => x.loaded).map((x) => x.w);
    const failed = wallets.filter((x) => !x.loaded).map((x) => x.w);
    if (loaded.length === 0) {
      cacheLife("minutes");
      return empty("unavailable");
    }
    const agg = aggregate(wallets);
    const times = wallets.flatMap((x) => (x.fetchedAt ? [x.fetchedAt] : []));
    const rows = reads.reduce((n, r) => n + (r.ok ? r.rows : 0), 0);

    // Token details for what the page shows: the tokens most KOLs bought, then
    // the newest trades, then each KOL's latest trades.
    const want: string[] = [];
    const add = (m: string) => {
      if (!want.includes(m)) want.push(m);
    };
    agg.buying.slice(0, BUYING_DETAILED).forEach((b) => add(b.mint));
    agg.feed.slice(0, 60).forEach((l) => add(l.mint));
    Object.values(agg.recentByKol).forEach((ls) => ls.slice(0, 3).forEach((l) => add(l.mint)));
    agg.feed.forEach((l) => add(l.mint));
    const { meta, failed: metaFailed } = await readMeta(want.slice(0, META_CHUNK * META_CALLS));

    // Tokenized stocks and funds (xStocks, PreStocks...) stay in the trade feed but are not ranked as tokens KOLs are buying.
    const buying = agg.buying.filter((b) => !isTokenizedAsset(meta[b.mint]));

    if (failed.length > 0 || metaFailed > 0) cacheLife("minutes");
    else cacheLife({ stale: 300, revalidate: 900, expire: 7200 });
    return {
      ...agg,
      buying,
      status: "ok",
      asOf: Math.min(...times),
      newest: Math.max(...times),
      hours: 24,
      total: KOLS.length,
      loaded,
      failed,
      rows,
      meta,
      metaFailed,
    };
  } catch {
    cacheLife("minutes");
    return empty("unavailable");
  }
}
