/**
 * Pure aggregation of KOL wallet trades (no fetches, no imports), checked on a
 * live 81-wallet sweep. CoinGecko's wallet trades endpoint returns one row per
 * pool hop, so a routed swap (SOL -> USDC -> X) shows up as several rows with
 * the same tx_hash. Rows are netted per transaction: a token received and not
 * sent is a buy, sent and not received is a sell, and a token on both sides is
 * a routing leg and dropped. SOL, stablecoins, wrapped majors and liquid
 * staking tokens are left out: they are the money side of a trade, not the pick.
 */

/** Mints never counted as a buy or a sell. */
export const EXCLUDED_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // SOL (wrapped)
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", // USD1
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", // cbBTC
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", // WBTC
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // WETH
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // JupSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
]);

/** A KOL counts as a buyer of a token only from this much bought in the window. */
export const MIN_BUYER_USD = 50;

/** One netted side of one transaction. */
export type Leg = { t: number; tx: string; side: "buy" | "sell"; mint: string; usd: number };

type Attrs = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Nets one wallet's raw trade rows (attributes objects) into legs, newest first. */
export function netWalletTrades(rows: Attrs[]): Leg[] {
  const byTx = new Map<string, { t: number; got: Map<string, number>; gave: Map<string, number> }>();
  for (const a of rows) {
    if (a.is_anomalous === true) continue;
    const tx = str(a.tx_hash);
    const ms = Date.parse(String(a.block_timestamp));
    if (!tx || !Number.isFinite(ms)) continue;
    const t = Math.floor(ms / 1000);
    const from = str(a.from_token_address);
    const to = str(a.to_token_address);
    const usd = Math.max(0, num(a.volume_in_usd) ?? 0);
    let e = byTx.get(tx);
    if (!e) {
      e = { t, got: new Map(), gave: new Map() };
      byTx.set(tx, e);
    }
    if (t > e.t) e.t = t;
    if (to) e.got.set(to, (e.got.get(to) ?? 0) + usd);
    if (from) e.gave.set(from, (e.gave.get(from) ?? 0) + usd);
  }
  const legs: Leg[] = [];
  for (const [tx, e] of byTx) {
    for (const [mint, usd] of e.got) {
      if (!e.gave.has(mint) && !EXCLUDED_MINTS.has(mint)) legs.push({ t: e.t, tx, side: "buy", mint, usd: round2(usd) });
    }
    for (const [mint, usd] of e.gave) {
      if (!e.got.has(mint) && !EXCLUDED_MINTS.has(mint)) legs.push({ t: e.t, tx, side: "sell", mint, usd: round2(usd) });
    }
  }
  return legs.sort((a, b) => b.t - a.t || a.mint.localeCompare(b.mint));
}

/** One wallet's sweep result, `w` being its index in KOLS. */
export type WalletLegs = {
  w: number;
  loaded: boolean;
  legs: Leg[];
  /** The page held the maximum 300 rows, so older trades in the 24h were not read */
  capped: boolean;
  /** Oldest row read, when capped */
  since: number | null;
  /** unix seconds the wallet was read */
  fetchedAt: number | null;
};

export type BoardStat = {
  w: number;
  trades: number;
  tokens: number;
  boughtUsd: number;
  soldUsd: number;
  lastTime: number | null;
  capped: boolean;
  since: number | null;
};

/** Per token, per KOL: [kol index, bought USD, sold USD, trades, last trade time]. */
export type MintKol = [w: number, bought: number, sold: number, trades: number, last: number];

/** A leg with its KOL index; `n` > 1 when consecutive same-token, same-side legs were merged (per-KOL recent only). */
export type FeedLeg = Leg & { w: number; n?: number };

export type BuyingAgg = {
  mint: string;
  /** KOL indexes with at least MIN_BUYER_USD bought, biggest buyer first */
  buyers: number[];
  /** KOL indexes that sold any, biggest seller first */
  sellers: number[];
  boughtUsd: number;
  soldUsd: number;
  lastTime: number;
};

export type Aggregate = {
  board: BoardStat[];
  byMint: Record<string, MintKol[]>;
  feed: FeedLeg[];
  recentByKol: Record<number, FeedLeg[]>;
  buying: BuyingAgg[];
};

/** Trades kept for the feed: the newest at $50 and up, plus the newest at $1,000 and up. */
const FEED_SMALL = { min: 50, keep: 250 };
const FEED_LARGE = { min: 1000, keep: 80 };
const RECENT_PER_KOL = 6;

export function aggregate(wallets: WalletLegs[], minKols = 2): Aggregate {
  const board: BoardStat[] = [];
  const mintMap = new Map<string, Map<number, MintKol>>();
  const all: FeedLeg[] = [];
  const recentByKol: Record<number, FeedLeg[]> = {};

  for (const wl of wallets) {
    if (!wl.loaded) continue;
    let bought = 0;
    let sold = 0;
    const tokens = new Set<string>();
    for (const l of wl.legs) {
      if (l.side === "buy") bought += l.usd;
      else sold += l.usd;
      tokens.add(l.mint);
      let per = mintMap.get(l.mint);
      if (!per) {
        per = new Map();
        mintMap.set(l.mint, per);
      }
      const row = per.get(wl.w) ?? [wl.w, 0, 0, 0, 0];
      if (l.side === "buy") row[1] = round2(row[1] + l.usd);
      else row[2] = round2(row[2] + l.usd);
      row[3] += 1;
      if (l.t > row[4]) row[4] = l.t;
      per.set(wl.w, row);
      all.push({ ...l, w: wl.w });
    }
    board.push({
      w: wl.w,
      trades: wl.legs.length,
      tokens: tokens.size,
      boughtUsd: round2(bought),
      soldUsd: round2(sold),
      lastTime: wl.legs[0]?.t ?? null,
      capped: wl.capped,
      since: wl.capped ? wl.since : null,
    });
    // Latest trades, with runs of the same token and side merged (bots and
    // ladders buy in many small pieces): "Bought X, 5 trades, $35".
    const recent: FeedLeg[] = [];
    for (const l of wl.legs) {
      if (l.usd < 1) continue;
      const last = recent[recent.length - 1];
      if (last && last.mint === l.mint && last.side === l.side) {
        last.usd = round2(last.usd + l.usd);
        last.n = (last.n ?? 1) + 1;
        continue;
      }
      if (recent.length >= RECENT_PER_KOL) break;
      recent.push({ ...l, w: wl.w });
    }
    if (recent.length) recentByKol[wl.w] = recent;
  }

  all.sort((a, b) => b.t - a.t);
  const seen = new Set<string>();
  const feed: FeedLeg[] = [];
  const take = (min: number, keep: number) => {
    let n = 0;
    for (const l of all) {
      if (n >= keep) break;
      if (l.usd < min) continue;
      n += 1;
      const id = `${l.w}:${l.tx}:${l.mint}:${l.side}`;
      if (seen.has(id)) continue;
      seen.add(id);
      feed.push(l);
    }
  };
  take(FEED_SMALL.min, FEED_SMALL.keep);
  take(FEED_LARGE.min, FEED_LARGE.keep);
  feed.sort((a, b) => b.t - a.t);

  const byMint: Record<string, MintKol[]> = {};
  const buying: BuyingAgg[] = [];
  for (const [mint, per] of mintMap) {
    const rows = [...per.values()].sort((a, b) => b[1] - a[1] || b[2] - a[2]);
    byMint[mint] = rows;
    const buyers = rows.filter((r) => r[1] >= MIN_BUYER_USD).map((r) => r[0]);
    if (buyers.length < minKols) continue;
    const sellers = rows
      .filter((r) => r[2] > 0)
      .sort((a, b) => b[2] - a[2])
      .map((r) => r[0]);
    buying.push({
      mint,
      buyers,
      sellers,
      boughtUsd: round2(rows.reduce((s, r) => s + r[1], 0)),
      soldUsd: round2(rows.reduce((s, r) => s + r[2], 0)),
      lastTime: rows.reduce((m, r) => Math.max(m, r[4]), 0),
    });
  }
  buying.sort((a, b) => b.buyers.length - a.buyers.length || b.boughtUsd - a.boughtUsd);

  return { board, byMint, feed, recentByKol, buying };
}
