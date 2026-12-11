/* eslint-disable @typescript-eslint/no-explicit-any -- raw GeckoTerminal payloads, normalized right here */
import "server-only";
import { cacheLife } from "next/cache";
import { CgError, HAS_PRO, PLAN } from "./client";
import { getKolBuying } from "@/lib/kols";
import { screenPool } from "@/lib/analysis/screen";
import { isExcludedToken, valuation, venueName } from "@/lib/market-report";
import { SCREEN_FRESH_HOURS, STRETCH_MIN, type LaunchpadId, type ScanCard, type ScanColumn, type ScanColumnId, type ScannerData } from "@/components/scanner/types";

/**
 * The live Solana pool scanner (/scanner and /api/scanner). Three columns,
 * all from CoinGecko onchain (GeckoTerminal):
 *
 *   new        the newest Solana pools on every DEX and launchpad
 *              (new_pools, pages 1 and 2: the 40 newest), with each token's
 *              bonding progress from tokens/multi
 *   stretch    launchpad bonding curves at least STRETCH_MIN% of the way to
 *              graduating, read from the busiest curves of the last 24h
 *              (megafilter on Pump.fun, Meteora DBC, Raydium LaunchLab,
 *              LetsBonk and Bags) and each token's launchpad_details
 *   graduated  tokens whose curve completed, newest first: the newest
 *              PumpSwap, Meteora DAMM v2 and Raydium pools (where curves
 *              migrate) whose token's launchpad_details say "completed"
 *
 * Budget (Analyst plan): the new-pool read is 3 calls and refreshes at most
 * every 15 seconds; the launchpad read is 7 calls and refreshes at most every
 * 30 seconds; both refresh only while someone has the page open. About 26
 * calls a minute while watched, none when not.
 *
 * These reads skip the client's development disk cache (CG_DEV_CACHE), which
 * holds responses for 30 minutes: a scanner that shows half-hour-old pools
 * under "Updated 5s ago" would be lying. Production has no disk cache either
 * way. Never throws: a column that failed says so in `note`.
 */

const NET = "/networks/solana";
const PERMANENT = new Set([400, 401, 403, 404, 422]);
const isPermanent = (e: unknown) => e instanceof CgError && PERMANENT.has(e.status);
const WSOL = "So11111111111111111111111111111111111111112";

/** Cards per column. */
const COLUMN_MAX = 40;
/** Graduated cards older than this are dropped. */
const GRADUATED_WINDOW_MS = 24 * 3_600_000;

/* ------------------------------------------------------------------ fetch */

const BASE =
  PLAN === "pro" ? "https://pro-api.coingecko.com/api/v3/onchain" : PLAN === "demo" ? "https://api.coingecko.com/api/v3/onchain" : "https://api.geckoterminal.com/api/v2";

type Query = Record<string, string | number | boolean>;

/** One onchain read with a hard timeout and one short retry on 429. Transient failures throw a CgError. */
async function live<T>(path: string, query: Query = {}, attempt = 0): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { accept: "application/json" };
  const key = process.env.COINGECKO_API_KEY ?? "";
  if (key && PLAN === "pro") headers["x-cg-pro-api-key"] = key;
  if (key && PLAN === "demo") headers["x-cg-demo-api-key"] = key;
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  } catch (e) {
    throw new CgError(`CoinGecko request failed for ${path}: ${(e as Error).name}`, 503, path);
  }
  if (res.status === 429 && attempt < 1) {
    await new Promise((r) => setTimeout(r, 1000));
    return live<T>(path, query, attempt + 1);
  }
  if (!res.ok) throw new CgError(`CoinGecko ${res.status} for ${path}`, res.status, path);
  return (await res.json()) as T;
}

/* ------------------------------------------------------------------ normalize */

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const ms = (v: unknown): number | null => {
  if (typeof v !== "string" || !v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

type RawPool = { id: string; attributes?: Record<string, any>; relationships?: Record<string, any> };
type RawList = { data?: RawPool[]; included?: { id: string; type?: string; attributes?: Record<string, any> }[] };

/** A pool as read, before launchpad details and screening. */
type Row = {
  pool: string;
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  dex: string;
  quote: string;
  quoteIsSol: boolean;
  quotePrice: number | null;
  createdAt: number | null;
  priceUsd: number | null;
  cap: number | null;
  capKind: "MC" | "FDV";
  liquidity: number | null;
  vol1h: number | null;
  vol24h: number | null;
  change1h: number | null;
  change24h: number | null;
  buys1h: number | null;
  sells1h: number | null;
  buyers1h: number | null;
  sellers1h: number | null;
  trades24h: number | null;
  traders24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
  reports: number | null;
};

const img = (v: unknown): string | null => (typeof v === "string" && v && v !== "missing.png" ? v : null);

function rowsOf(raw: RawList): Row[] {
  const included = new Map((raw.included ?? []).map((i) => [i.id, i.attributes ?? {}]));
  const out: Row[] = [];
  for (const p of raw.data ?? []) {
    const a = p.attributes ?? {};
    const baseId: string = p.relationships?.base_token?.data?.id ?? "";
    const quoteId: string = p.relationships?.quote_token?.data?.id ?? "";
    const t = included.get(baseId) ?? {};
    const q = included.get(quoteId) ?? {};
    const mint = String(t.address ?? baseId.replace(/^solana_/, ""));
    const name: string = a.name ?? "";
    const symbol = String(t.symbol ?? name.split(" / ")[0] ?? "").trim();
    const priceUsd = num(a.base_token_price_usd);
    // SOL, stablecoins and wrapped majors as the base: not a new token.
    if (!mint || isExcludedToken({ address: mint, symbol, name: t.name ?? null }, priceUsd)) continue;
    const h1 = a.transactions?.h1 ?? {};
    const h24 = a.transactions?.h24 ?? {};
    const b24 = num(h24.buys);
    const s24 = num(h24.sells);
    const { cap, kind } = valuation({ marketCapUsd: num(a.market_cap_usd), fdvUsd: num(a.fdv_usd) });
    out.push({
      pool: String(a.address ?? p.id.replace(/^solana_/, "")),
      mint,
      symbol,
      name: String(t.name ?? symbol).trim(),
      image: img(t.image_url),
      dex: p.relationships?.dex?.data?.id ?? "unknown",
      quote: String(q.symbol ?? name.split(" / ")[1] ?? "").trim(),
      quoteIsSol: quoteId === `solana_${WSOL}`,
      quotePrice: num(a.quote_token_price_usd),
      createdAt: ms(a.pool_created_at),
      priceUsd,
      cap,
      capKind: kind,
      liquidity: num(a.reserve_in_usd),
      vol1h: num(a.volume_usd?.h1),
      vol24h: num(a.volume_usd?.h24),
      change1h: num(a.price_change_percentage?.h1),
      change24h: num(a.price_change_percentage?.h24),
      buys1h: num(h1.buys),
      sells1h: num(h1.sells),
      buyers1h: num(h1.buyers),
      sellers1h: num(h1.sellers),
      trades24h: b24 != null || s24 != null ? (b24 ?? 0) + (s24 ?? 0) : null,
      traders24h: num(h24.unique_traders),
      buyers24h: num(h24.buyers),
      sellers24h: num(h24.sellers),
      reports: num(a.community_sus_report),
    });
  }
  return out;
}

/** Launchpad state and the fallback image per mint, from tokens/multi. */
type TokenInfo = { image: string | null; graduation: number | null; completed: boolean; completedAt: number | null; destination: string | null };

/** tokens/multi in chunks of 50 (the API maximum). Chunks that fail are left out and counted. */
async function tokenInfo(mints: string[]): Promise<{ info: Map<string, TokenInfo>; failed: number }> {
  const unique = [...new Set(mints)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 50) chunks.push(unique.slice(i, i + 50));
  const info = new Map<string, TokenInfo>();
  let failed = 0;
  await Promise.all(
    chunks.map(async (c) => {
      try {
        const raw = await live<{ data?: { attributes?: Record<string, any> }[] }>(`${NET}/tokens/multi/${c.join(",")}`);
        for (const d of raw.data ?? []) {
          const a = d.attributes ?? {};
          if (typeof a.address !== "string") continue;
          const lp = a.launchpad_details;
          info.set(a.address, {
            image: img(a.image_url),
            graduation: lp ? num(lp.graduation_percentage) : null,
            completed: !!lp?.completed,
            completedAt: lp ? ms(lp.completed_at) : null,
            destination: typeof lp?.migrated_destination_pool_address === "string" ? lp.migrated_destination_pool_address : null,
          });
        }
      } catch {
        failed += 1;
      }
    }),
  );
  return { info, failed };
}

/* ------------------------------------------------------------------ launchpads and screening */

const CURVE_DEX: Record<string, LaunchpadId> = {
  "pump-fun": "pump",
  "letsbonk-fun": "bonk",
  "bags-fm": "bags",
  "meteora-dbc": "meteora",
  "raydium-launchlab": "launchlab",
};

/** Where a token was launched: the curve's dex when the pool is the curve, else the mint's vanity suffix, else where curves migrate to. */
function launchpadOf(row: Row, info: TokenInfo | undefined): LaunchpadId {
  const byDex = CURVE_DEX[row.dex];
  if (byDex) return byDex;
  if (!info || info.graduation == null) return "none";
  if (row.mint.endsWith("pump")) return "pump";
  if (row.mint.endsWith("bonk")) return "bonk";
  if (row.mint.endsWith("BAGS")) return "bags";
  if (row.dex === "pumpswap") return "pump";
  if (row.dex.startsWith("meteora")) return "meteora";
  if (row.dex.startsWith("raydium")) return "launchlab";
  return "none";
}

function solPrice(rows: Row[]): number | null {
  const p = rows.find((r) => r.quoteIsSol && r.quotePrice != null && r.quotePrice > 1);
  return p?.quotePrice ?? null;
}

/** Pump.fun mints a fixed one billion tokens, so its FDV is the price times 1B even before CoinGecko has indexed the supply. */
const PUMP_SUPPLY = 1_000_000_000;

function capOf(row: Row): { cap: number | null; capKind: "MC" | "FDV" } {
  if (row.cap != null) return { cap: row.cap, capKind: row.capKind };
  const pump = row.mint.endsWith("pump") && (row.dex === "pump-fun" || row.dex === "pumpswap");
  if (pump && row.priceUsd != null && row.priceUsd > 0) return { cap: row.priceUsd * PUMP_SUPPLY, capKind: "FDV" };
  return { cap: null, capKind: row.capKind };
}

function card(row: Row, info: TokenInfo | undefined, sol: number | null, now: number): ScanCard {
  const ageHours = row.createdAt != null ? Math.max(0, (now - row.createdAt) / 3_600_000) : null;
  // A bonding curve sets its price and cap mechanically and holds every token it hasn't sold, with its own fee
  // schedule: the AMM rules that weigh fees, liquidity or size against the cap read nothing real there.
  const curve = row.dex in CURVE_DEX;
  // In a pool's first hour its lifetime volume is minutes of trading, and buyers outnumbering sellers is how
  // every launch and migration starts: neither says anything about the cap yet.
  const fresh = ageHours != null && ageHours < SCREEN_FRESH_HOURS;
  const screen = screenPool({
    candles: null,
    change24h: row.change24h,
    volume24hUsd: row.vol24h,
    capUsd: curve ? null : row.cap,
    liquidityUsd: curve ? null : row.liquidity,
    trades24h: row.trades24h,
    traders24h: row.traders24h,
    ageHours,
    feeTierPct: null,
    solPriceUsd: fresh ? null : sol,
    suspiciousReports: row.reports,
    gtScore: null,
    buyers24h: fresh ? null : row.buyers24h,
    sellers24h: fresh ? null : row.sellers24h,
    dex: row.dex,
  });
  const onCurve = info != null && info.graduation != null && !info.completed;
  return {
    pool: row.pool,
    mint: row.mint,
    symbol: row.symbol,
    name: row.name,
    image: row.image ?? info?.image ?? null,
    dex: row.dex,
    venue: venueName(row.dex),
    launchpad: launchpadOf(row, info),
    curvePool: curve,
    quote: row.quote,
    createdAt: row.createdAt,
    graduatedAt: info?.completed ? info.completedAt : null,
    priceUsd: row.priceUsd,
    ...capOf(row),
    liquidity: row.liquidity,
    vol1h: row.vol1h,
    vol24h: row.vol24h,
    change1h: row.change1h,
    change24h: row.change24h,
    buys1h: row.buys1h,
    sells1h: row.sells1h,
    buyers1h: row.buyers1h,
    sellers1h: row.sellers1h,
    bonding: onCurve ? Math.max(0, Math.min(100, info.graduation ?? 0)) : null,
    level: screen.level,
    signals: screen.signals.map((s) => ({ label: s.label, detail: s.detail, strength: s.strength })),
    kols: 0,
  };
}

const dedupePools = (rows: Row[]) => [...new Map(rows.map((r) => [r.pool, r])).values()];

const empty = (id: ScanColumnId, status: ScanColumn["status"], note: string | null): ScanColumn => ({ id, status, asOf: 0, cards: [], note });

/* ------------------------------------------------------------------ new pools */

async function newPoolsCached(): Promise<ScanColumn> {
  "use cache";
  const now = Date.now();
  const pages = await Promise.allSettled(
    [1, 2].map((page) => live<RawList>(`${NET}/new_pools`, { include: "base_token,quote_token,dex", include_gt_community_data: true, page })),
  );
  const ok = pages.flatMap((p) => (p.status === "fulfilled" ? [p.value] : []));
  if (!ok.length) {
    // Nothing loaded: a transient failure is thrown so it is never cached.
    if (pages.some((p) => p.status === "rejected" && !isPermanent(p.reason))) throw new Error("new pools failed");
    cacheLife({ stale: 30, revalidate: 30, expire: 120 });
    return empty("new", "unavailable", "CoinGecko refused the new-pools list.");
  }
  const rows = dedupePools(ok.flatMap(rowsOf));
  const { info, failed } = await tokenInfo(rows.map((r) => r.mint));
  const sol = solPrice(rows);
  // One card per token, newest pool first: a graduating token lists both its completed curve and its new pool.
  const newest = new Map<string, Row>();
  for (const r of rows) {
    const prev = newest.get(r.mint);
    if (!prev || (r.createdAt ?? 0) > (prev.createdAt ?? 0) || (r.createdAt === prev.createdAt && (r.liquidity ?? 0) > (prev.liquidity ?? 0))) newest.set(r.mint, r);
  }
  const cards = [...newest.values()]
    .map((r) => card(r, info.get(r.mint), sol, now))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, COLUMN_MAX);
  const notes: string[] = [];
  if (ok.length < pages.length) notes.push("One page of new pools didn't load.");
  if (failed) notes.push("Bonding progress didn't load for some tokens.");
  cacheLife({ stale: 15, revalidate: 15, expire: 120 });
  return { id: "new", status: "ok", asOf: now, cards, note: notes.join(" ") || null };
}

/* ------------------------------------------------------------------ launchpads: almost graduated, graduated */

type LaunchpadRead = { stretch: ScanColumn; graduated: ScanColumn };

const CURVES_OTHER = "meteora-dbc,raydium-launchlab,letsbonk-fun,bags-fm";
const MIGRATION_DEXES = "pumpswap,meteora-damm-v2,raydium";

async function launchpadsCached(): Promise<LaunchpadRead> {
  "use cache";
  const now = Date.now();
  const curve = (dexes: string, page: number) =>
    live<RawList>(`/pools/megafilter`, {
      networks: "solana",
      dexes,
      sort: "m5_trending",
      pool_created_hour_max: 24,
      fdv_usd_min: 5000,
      include: "base_token,quote_token,dex",
      page,
    });
  const migrated = (page: number) =>
    live<RawList>(`/pools/megafilter`, {
      networks: "solana",
      dexes: MIGRATION_DEXES,
      sort: "pool_created_at_desc",
      pool_created_hour_max: 24,
      reserve_in_usd_min: 1000,
      include: "base_token,quote_token,dex",
      page,
    });
  const [c1, c2, c3, m1, m2] = await Promise.allSettled([curve("pump-fun", 1), curve("pump-fun", 2), curve(CURVES_OTHER, 1), migrated(1), migrated(2)]);
  const curveLists = [c1, c2, c3];
  const migLists = [m1, m2];
  const all = [...curveLists, ...migLists];
  if (all.every((r) => r.status === "rejected")) {
    if (all.some((r) => r.status === "rejected" && !isPermanent(r.reason))) throw new Error("launchpad lists failed");
    cacheLife({ stale: 30, revalidate: 60, expire: 300 });
    return {
      stretch: empty("stretch", "unavailable", "CoinGecko refused the bonding-curve lists."),
      graduated: empty("graduated", "unavailable", "CoinGecko refused the migration-pool lists."),
    };
  }
  const curveRows = dedupePools(curveLists.flatMap((r) => (r.status === "fulfilled" ? rowsOf(r.value) : [])));
  const migRows = dedupePools(migLists.flatMap((r) => (r.status === "fulfilled" ? rowsOf(r.value) : [])));
  const { info, failed } = await tokenInfo([...curveRows.map((r) => r.mint), ...migRows.map((r) => r.mint)]);
  const sol = solPrice([...curveRows, ...migRows]);

  // Almost graduated: still on the curve, at least STRETCH_MIN% along, furthest first. One card per mint.
  const seen = new Set<string>();
  const stretchCards: ScanCard[] = [];
  for (const r of curveRows) {
    const i = info.get(r.mint);
    if (!i || i.completed || i.graduation == null || i.graduation < STRETCH_MIN || seen.has(r.mint)) continue;
    seen.add(r.mint);
    stretchCards.push(card(r, i, sol, now));
  }
  stretchCards.sort((a, b) => (b.bonding ?? 0) - (a.bonding ?? 0) || (b.vol1h ?? 0) - (a.vol1h ?? 0));

  // Graduated: the token's curve completed. One card per mint: its destination pool when listed, else its deepest listed pool.
  const byMint = new Map<string, Row>();
  for (const r of migRows) {
    const i = info.get(r.mint);
    if (!i?.completed || i.completedAt == null || now - i.completedAt > GRADUATED_WINDOW_MS) continue;
    const prev = byMint.get(r.mint);
    const isDest = (x: Row) => x.pool === i.destination && (x.liquidity ?? 0) > 0;
    if (!prev || isDest(r) || (!isDest(prev) && (r.liquidity ?? 0) > (prev.liquidity ?? 0))) byMint.set(r.mint, r);
  }
  const gradCards = [...byMint.values()].map((r) => card(r, info.get(r.mint), sol, now)).sort((a, b) => (b.graduatedAt ?? 0) - (a.graduatedAt ?? 0));

  const curveFailed = curveLists.filter((r) => r.status === "rejected").length;
  const migFailed = migLists.filter((r) => r.status === "rejected").length;
  const stretchNote = [
    curveFailed === curveLists.length ? "The bonding-curve lists didn't load." : curveFailed ? "Some bonding-curve lists didn't load." : "",
    failed ? "Launchpad details didn't load for some tokens." : "",
  ]
    .filter(Boolean)
    .join(" ");
  const gradNote = [
    migFailed === migLists.length ? "The migration-pool lists didn't load." : migFailed ? "One page of migration pools didn't load." : "",
    failed ? "Launchpad details didn't load for some tokens." : "",
  ]
    .filter(Boolean)
    .join(" ");
  const partial = curveFailed + migFailed > 0 || failed > 0;
  cacheLife(partial ? { stale: 15, revalidate: 15, expire: 120 } : { stale: 30, revalidate: 30, expire: 300 });
  return {
    stretch: {
      id: "stretch",
      status: curveFailed === curveLists.length ? "unavailable" : "ok",
      asOf: now,
      cards: stretchCards.slice(0, COLUMN_MAX),
      note: stretchNote || null,
    },
    graduated: {
      id: "graduated",
      status: migFailed === migLists.length ? "unavailable" : "ok",
      asOf: now,
      cards: gradCards.slice(0, COLUMN_MAX),
      note: gradNote || null,
    },
  };
}

/* ------------------------------------------------------------------ KOLs */

type KolCounts = { status: ScannerData["kols"]["status"]; asOf: number; byMint: Map<string, number> };

/**
 * Tracked KOLs who bought each token in the last 24h, from the shared KOL
 * sweep (getKolBuying: tokens two or more tracked wallets bought). The sweep
 * is cached for the whole site; when it is cold it is started here and the
 * counts arrive on a later refresh instead of holding the scanner.
 */
async function kolCounts(waitMs: number): Promise<KolCounts> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), waitMs));
  try {
    const r = await Promise.race([getKolBuying(24), timeout]);
    if (!r) return { status: "pending", asOf: 0, byMint: new Map() };
    return { status: r.status, asOf: r.asOf * 1000, byMint: new Map(r.tokens.map((t) => [t.mint, t.kols.length])) };
  } catch {
    return { status: "unavailable", asOf: 0, byMint: new Map() };
  }
}

/* ------------------------------------------------------------------ the snapshot */

async function newPools(): Promise<ScanColumn> {
  try {
    return await newPoolsCached();
  } catch {
    return empty("new", "unavailable", "The new-pools list didn't load from CoinGecko just now. Retrying on the next refresh.");
  }
}

async function launchpads(): Promise<LaunchpadRead> {
  if (!HAS_PRO) {
    // The megafilter needs the Analyst plan; without it nothing is called.
    const note = "Needs a CoinGecko Analyst key (the pool megafilter).";
    return { stretch: empty("stretch", "needs-key", note), graduated: empty("graduated", "needs-key", note) };
  }
  try {
    return await launchpadsCached();
  } catch {
    const note = "The launchpad lists didn't load from CoinGecko just now. Retrying on the next refresh.";
    return { stretch: empty("stretch", "unavailable", note), graduated: empty("graduated", "unavailable", note) };
  }
}

/** Everything the board shows, with KOL counts filled in. Never throws. */
export async function getScanner(opts: { kolWaitMs?: number } = {}): Promise<ScannerData> {
  const [fresh, lp, kols] = await Promise.all([
    newPools(),
    launchpads(),
    HAS_PRO ? kolCounts(opts.kolWaitMs ?? 1500) : Promise.resolve<KolCounts>({ status: "needs-key", asOf: 0, byMint: new Map() }),
  ]);
  const withKols = (c: ScanColumn): ScanColumn => (kols.byMint.size ? { ...c, cards: c.cards.map((x) => ({ ...x, kols: kols.byMint.get(x.mint) ?? 0 })) } : c);
  return {
    columns: { new: withKols(fresh), stretch: withKols(lp.stretch), graduated: withKols(lp.graduated) },
    kols: { status: kols.status, asOf: kols.asOf },
    servedAt: Date.now(),
  };
}
