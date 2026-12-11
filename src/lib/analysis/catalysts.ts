import type { Candle, Catalyst, CatalystKind } from "../types";
import type { LiquidityEvent, Pool, TopHolder, Trade } from "../cg/onchain";
import { fmtUsd, shortAddress } from "../format";
import { isPlausiblePool } from "./risk";

/**
 * Catalyst detection. Each detector looks at one kind of evidence and emits
 * events with a time, a plain-English explanation and links to the proof.
 * Nothing here guesses at intent; it reports what the data shows.
 */

export type CatalystInputs = {
  /** Ticker for titles; null when no name is known, so titles say "This token" */
  symbol: string | null;
  candles: Candle[]; // hourly, oldest first
  interval: number; // seconds per candle
  pools: Pool[];
  whaleTrades: Trade[];
  whaleMinUsd: number;
  developerAddress: string | null;
  topHolders: TopHolder[] | null;
  holdersChart: { time: number; count: number }[] | null;
  trendingRank: number | null;
  liquidityEvents: { pool: string; events: LiquidityEvent[] }[];
  solCandles: Candle[]; // same interval, for market context
  launchpad: { completed: boolean; completedAt: string | null } | null;
  /** Total supply. Used for "MC" fill levels only when levelSupply is not given (then labeled FDV). */
  supply: number | null;
  /** Multiply a price by this for the cap level that fills are quoted at */
  levelSupply?: number | null;
  /** "MC" when levelSupply is circulating supply, "FDV" when it is total supply */
  levelLabel?: "MC" | "FDV";
  /** What the trade and liquidity data actually cover. Without it no move is called unexplained. */
  coverage?: TradeCoverage | null;
  now: number; // unix seconds
};

/** The span the large-trade data covers, and whether liquidity events were read for it. */
export type TradeCoverage = {
  /** unix seconds; null when large trades were not fetched or failed */
  whaleFrom: number | null;
  whaleTo: number | null;
  /** "all" pools, or only the "main" pool */
  whaleScope?: "all" | "main" | null;
  /** True when liquidity adds and removals were read for the pools holding the liquidity, over the chart window */
  liquidityChecked: boolean;
};

const SOLSCAN_TX = (tx: string) => `https://solscan.io/tx/${tx}`;
const SOLSCAN_ACCT = (a: string) => `https://solscan.io/account/${a}`;
const DEX_NAME: Record<string, string> = {
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "raydium-cpmm": "Raydium CPMM",
  "raydium-launchlab": "Raydium LaunchLab",
  meteora: "Meteora",
  "meteora-damm-v2": "Meteora DAMM v2",
  "meteora-dbc": "Meteora DBC",
  orca: "Orca",
  "pump-fun": "pump.fun",
  pumpswap: "PumpSwap",
  "pump-swap": "PumpSwap",
  lifinity: "Lifinity",
  phoenix: "Phoenix",
};
export const dexName = (id: string) => DEX_NAME[id] ?? id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * "2,879%": an unsigned percent with thousands separators. Precision follows
 * spec 5.2: `digits` decimals under 100, none from 100 up.
 */
function pctText(v: number, digits = 1): string {
  const abs = Math.abs(v);
  const d = abs >= 100 ? 0 : digits;
  return `${abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
}

/** "+12.5%", "−3.1%" (U+2212); a value that rounds to zero is "0.0%" and never signed. */
function signedPct(v: number, digits = 1): string {
  const d = Math.abs(v) >= 100 ? 0 : digits;
  const zero = Number(Math.abs(v).toFixed(d)) === 0;
  return `${zero ? "" : v > 0 ? "+" : "−"}${pctText(v, digits)}`;
}

/** "8.2x" under 10, "11x" from 10 up: the headline multiple for Catalyst.measure. */
function multiple(r: number): string {
  return `${r < 10 ? r.toFixed(1) : Math.round(r)}x`;
}

function levelOf(i: CatalystInputs): { supply: number | null; label: "MC" | "FDV" } {
  if (i.levelSupply !== undefined) return { supply: i.levelSupply, label: i.levelLabel ?? "MC" };
  return { supply: i.supply, label: "FDV" };
}

function mcLabel(price: number, level: { supply: number | null; label: "MC" | "FDV" }) {
  return level.supply && price > 0 ? `${fmtUsd(price * level.supply)} ${level.label}` : null;
}

/* ---------- Shared cause matching (used by the Read and the share headline too) ---------- */

/** Events stamped at "now" rather than when something happened. They describe the move; they can't cause it. */
export const SNAPSHOT_KINDS: ReadonlySet<CatalystKind> = new Set<CatalystKind>(["trending", "holder_surge", "holder_drop"]);

const UP_CAUSES: ReadonlySet<CatalystKind> = new Set<CatalystKind>(["whale_buy", "top_holder_buy", "dev_buy", "liquidity_add", "new_pool"]);
const DOWN_CAUSES: ReadonlySet<CatalystKind> = new Set<CatalystKind>(["whale_sell", "top_holder_sell", "dev_sell", "liquidity_remove"]);
/** Launch and graduation bring both buyers and profit-takers. */
const EITHER_CAUSES: ReadonlySet<CatalystKind> = new Set<CatalystKind>(["launch"]);

/** A detected price move (not a liquidity event, not SOL). */
export const isPriceMove = (c: Catalyst) => c.family === "market" && (c.kind === "breakout" || c.kind === "breakdown");

/** An event with a real timestamp that could sit behind a move. */
export const isCauseCandidate = (c: Catalyst) => c.family !== "market" && !SNAPSHOT_KINDS.has(c.kind);

/** True when the event pushes price the same way as the move. */
export function agreesWith(c: Catalyst, up: boolean): boolean {
  return EITHER_CAUSES.has(c.kind) || (up ? UP_CAUSES : DOWN_CAUSES).has(c.kind);
}

/** The window a cause must fall in: two hours before the move began, to the moment it finished. */
export function causeWindow(move: Catalyst): [number, number] {
  const start = move.startTime ?? move.time;
  const end = move.endTime ?? move.time + 3600;
  return [start - 2 * 3600, end];
}

/** Events near a move, those that push the same way first, then by weight. */
export function nearbyEvents(move: Catalyst, all: Catalyst[]): Catalyst[] {
  const [from, to] = causeWindow(move);
  const up = (move.move ?? 0) > 0;
  return all
    .filter((o) => o !== move && isCauseCandidate(o) && o.time >= from && o.time <= to)
    .sort((a, b) => Number(agreesWith(b, up)) - Number(agreesWith(a, up)) || b.weight - a.weight);
}

/** True when the large-trade data spans the whole cause window of this move. */
export function coversMove(move: Catalyst, cov: TradeCoverage | null | undefined, now: number): boolean {
  if (!cov || cov.whaleFrom == null || cov.whaleTo == null) return false;
  const [from, to] = causeWindow(move);
  // The trades and the candles are cached for a few minutes each, so allow that much at the recent end.
  return cov.whaleFrom <= from && cov.whaleTo >= Math.min(to, now) - 600;
}

/**
 * What was checked and found absent around a move, naming only the sources that
 * were really read and only the span that was searched (causeWindow: the two
 * hours before the move began, to its end). Shared by the catalyst detail and
 * the Read.
 */
export function noCauseText(up: boolean, cov: TradeCoverage, minUsd: number): { checked: string; unchecked: string | null } {
  const inMain = cov.whaleScope === "main" ? " in the main pool" : "";
  const trade = `${up ? "buy" : "sell"} over ${fmtUsd(minUsd)}${inMain}`;
  const when = "came during it or in the two hours before it";
  const checked = up
    ? `No new pool${cov.liquidityChecked ? ", liquidity add" : ""} or ${trade} ${when}`
    : `No ${cov.liquidityChecked ? "liquidity removal or " : ""}${trade} ${when}`;
  const gaps = [cov.whaleScope === "main" ? "trades in other pools" : null, cov.liquidityChecked ? null : "liquidity changes"].filter(Boolean) as string[];
  const unchecked = gaps.length ? gaps.join(" and ") : null;
  return { checked, unchecked };
}

/* ---------- Price and volume ---------- */

function detectMoves(i: CatalystInputs): Catalyst[] {
  const { candles } = i;
  if (candles.length < 12) return [];
  const out: Catalyst[] = [];
  const rets = candles.map((c) => (c.open > 0 ? c.close / c.open - 1 : 0));
  const absMedRet = median(rets.map(Math.abs)) || 0.005;
  const moveThreshold = Math.max(0.08, absMedRet * 4);
  const lookback = 48;

  // A hit is a candle with a sharp move (checked from the first candle, so
  // nothing in the window goes unexamined) or a volume burst (needs six prior
  // candles for a baseline). dir is the sign of a sharp move, 0 for volume only.
  type Hit = { idx: number; volRatio: number; ret: number; dir: number };
  const hits: Hit[] = [];
  for (let k = 0; k < candles.length; k++) {
    const ret = rets[k];
    const bigMove = Math.abs(ret) >= moveThreshold;
    let volRatio = 1;
    let bigVol = false;
    if (k >= 6) {
      const prior = candles.slice(Math.max(0, k - lookback), k).map((c) => c.volume);
      const base = median(prior) || 1;
      volRatio = candles[k].volume / base;
      bigVol = volRatio >= 4 && candles[k].volume >= 2_500;
    }
    if (bigVol || bigMove) hits.push({ idx: k, volRatio, ret, dir: bigMove ? Math.sign(ret) : 0 });
  }

  // Merge nearby hits into one episode, but never a sharp move with a sharp
  // move the other way: a pump and the dump after it are two events.
  const episodes: Hit[][] = [];
  for (const h of hits) {
    const last = episodes.at(-1);
    const lastDir = last?.find((x) => x.dir !== 0)?.dir ?? 0;
    if (last && h.idx - last.at(-1)!.idx <= 2 && (h.dir === 0 || lastDir === 0 || h.dir === lastDir)) last.push(h);
    else episodes.push([h]);
  }

  const sumVolume = (a: number, b: number) => {
    let v = 0;
    for (let k = a; k <= b; k++) v += candles[k].volume;
    return v;
  };

  for (const ep of episodes) {
    const a = ep[0].idx;
    const b = ep.at(-1)!.idx;
    const open = candles[a].open;
    if (!(open > 0)) continue;
    const dir = ep.find((h) => h.dir !== 0)?.dir ?? 0;

    // Net move over the episode; if that nets out (a run that partly reversed
    // inside the episode), use the furthest close in the episode's direction.
    let endIdx = b;
    let move = (candles[b].close / open - 1) * 100;
    if (Math.abs(move) < 8 && dir !== 0) {
      let best = a;
      for (let k = a; k <= b; k++) {
        if (dir > 0 ? candles[k].close > candles[best].close : candles[k].close < candles[best].close) best = k;
      }
      const exc = (candles[best].close / open - 1) * 100;
      if (Math.abs(exc) >= 8) {
        move = exc;
        endIdx = best;
      }
    }
    const strongMove = Math.abs(move) >= 8;
    const inMove = ep.filter((h) => h.idx <= endIdx);
    const peak = inMove.reduce((m, h) => (h.volRatio > m.volRatio ? h : m), inMove[0]);
    if (!strongMove && peak.volRatio < 4) continue; // neither a sharp move nor a real volume burst

    const last = strongMove ? endIdx : b;
    const vol = sumVolume(a, last);
    const startTime = candles[a].time;
    const endTime = candles[last].time + i.interval;
    const hours = Math.max(1, Math.round((endTime - startTime) / 3600));
    const span = hours === 1 ? "one hour" : `${hours} hours`;
    // One multiple everywhere (label, title, detail and measure), so the row never reads "5.3x" beside "5x".
    const mult = multiple(peak.volRatio);
    const ratio = peak.volRatio >= 1.5 ? `${mult} the usual hourly volume` : null;
    const up = move >= 0;
    const kind = strongMove ? (up ? "breakout" : "breakdown") : "volume_spike";
    const label = strongMove ? `${up ? "Up" : "Down"} ${pctText(move, 0)} in ${hours}h` : `Volume ${mult}`;
    const title = strongMove ? `${i.symbol || "This token"} ${up ? "jumped" : "fell"} ${pctText(move, 0)} in ${span}` : `Volume ran ${mult} normal`;
    const phrase = strongMove ? `the ${pctText(move, 0)} ${up ? "rise" : "drop"} over ${span}` : `the volume burst at ${mult} normal`;
    const flat = signedPct(move, 1) === "0.0%";
    const detail = [
      `${fmtUsd(vol)} traded in ${span}`,
      ratio ? `${ratio}` : null,
      strongMove ? null : flat ? "while price held flat" : `while price moved ${signedPct(move, 1)}`,
    ]
      .filter(Boolean)
      .join(", ") + ".";
    out.push({
      id: `move-${startTime}`,
      family: "market",
      kind,
      time: candles[peak.idx].time,
      startTime,
      endTime,
      label,
      title,
      phrase,
      detail,
      move,
      usd: vol,
      // The volume multiple of the move's busiest candle, as computed above (peak.volRatio).
      ...(peak.volRatio >= 1.5 ? { measure: { label: "Volume", value: mult } } : {}),
      confidence: "high",
      evidence: [],
      weight: Math.min(100, Math.abs(move) * 1.4 + Math.log2(Math.max(1, peak.volRatio)) * 8),
    });
  }
  return out;
}

/* ---------- Wallet flow ---------- */

function detectWhales(i: CatalystInputs, moves: Catalyst[] = []): Catalyst[] {
  if (!i.whaleTrades.length) return [];
  const topSet = new Map((i.topHolders ?? []).map((h) => [h.address, h]));
  const dev = i.developerAddress;
  const level = levelOf(i);

  // Group by wallet and side within 2-hour buckets.
  const groups = new Map<string, Trade[]>();
  for (const t of i.whaleTrades) {
    const bucket = Math.floor(t.time / 7200);
    const key = `${t.wallet}:${t.kind}:${bucket}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  // A group is stamped at its biggest trade. When some of its trades fall in a
  // price move's cause window, those trades become their own event, stamped at
  // the biggest of them, so the move never reads as having no trade before it
  // when one is there, and the amount it is credited with never includes
  // trades that came after the move ended. The trades outside every window
  // make a second event at their own time.
  const windows = moves.filter(isPriceMove).map(causeWindow);
  const windowOf = (t: Trade) => windows.find(([from, to]) => t.time >= from && t.time <= to);
  const largest = (list: Trade[]) => list.reduce((m, t) => (t.usd > m.usd ? t : m), list[0]);
  const splitByWindow = (trades: Trade[]): Trade[][] => {
    const parts: Trade[][] = [];
    let rest = trades;
    for (;;) {
      const near = rest.filter((t) => windowOf(t));
      if (!near.length) break;
      const [from, to] = windowOf(largest(near))!;
      const part = rest.filter((t) => t.time >= from && t.time <= to);
      parts.push(part);
      rest = rest.filter((t) => !part.includes(t));
    }
    if (rest.length) parts.push(rest);
    return parts;
  };

  // One id per event: the group's key, plus the stamped trade when the group was split.
  const events: { key: string; trades: Trade[] }[] = [];
  for (const [groupKey, group] of groups) {
    const parts = splitByWindow(group);
    for (const part of parts) events.push({ key: parts.length > 1 ? `${groupKey}:${largest(part).tx}` : groupKey, trades: part });
  }

  const out: Catalyst[] = [];
  for (const { key, trades } of events) {
    const [wallet, side] = key.split(":");
    const usd = trades.reduce((s, t) => s + t.usd, 0);
    const biggest = largest(trades);
    const isDev = !!dev && wallet === dev;
    const holder = topSet.get(wallet);
    const buy = side === "buy";
    const who = isDev ? "The developer wallet" : holder ? `Top holder #${holder.rank}` : `Wallet ${shortAddress(wallet)}`;
    const whoMid = isDev ? "the developer wallet" : holder ? `top holder #${holder.rank}` : `wallet ${shortAddress(wallet)}`;
    const verb = buy ? "bought" : "sold";
    const count = trades.length > 1 ? ` across ${trades.length} trades` : "";
    const atMc = mcLabel(biggest.priceUsd, level);
    const kind = isDev ? (buy ? "dev_buy" : "dev_sell") : holder ? (buy ? "top_holder_buy" : "top_holder_sell") : buy ? "whale_buy" : "whale_sell";
    const label = isDev ? `Dev ${verb} ${fmtUsd(usd)}` : holder ? `Holder #${holder.rank} ${verb} ${fmtUsd(usd)}` : `Whale ${buy ? "buy" : "sell"} ${fmtUsd(usd)}`;
    const why = isDev
      ? buy
        ? "Developers buying their own token is rare and usually read as confidence."
        : "Developer sells are the single most-watched exit signal on low-float tokens."
      : holder
        ? `This wallet holds ${holder.pct.toFixed(2)}% of supply, so its moves shift the float.`
        : null;
    out.push({
      id: `flow-${key}`,
      family: isDev ? "risk" : "flow",
      kind,
      time: biggest.time,
      wallet,
      label,
      title: `${who} ${verb} ${fmtUsd(usd)}${count}`,
      phrase: `${fmtUsd(usd)} ${verb} by ${whoMid}${count}`,
      detail: [atMc ? `Filled around ${atMc}.` : null, why].filter(Boolean).join(" "),
      usd,
      measure: { label: "Size", value: fmtUsd(usd) },
      confidence: "high",
      evidence: [
        { label: "Transaction", href: SOLSCAN_TX(biggest.tx) },
        { label: "Wallet", href: SOLSCAN_ACCT(wallet) },
      ],
      weight: (isDev ? 70 : holder ? 45 : 25) + Math.log10(Math.max(10, usd)) * 6,
    });
  }

  // Keep the meaningful ones: all dev/holder events, every trade group that sits
  // in a price move's cause window (so "no buy over $X came before it" stays
  // true), plus the 6 largest others.
  const special = out.filter((c) => c.kind.startsWith("dev") || c.kind.startsWith("top_holder"));
  const nearMove = out.filter((c) => !special.includes(c) && windows.some(([from, to]) => c.time >= from && c.time <= to));
  const others = out
    .filter((c) => !special.includes(c) && !nearMove.includes(c))
    .sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0))
    .slice(0, 6);
  return [...special, ...nearMove, ...others];
}

/* ---------- Liquidity ---------- */

function detectPools(i: CatalystInputs): Catalyst[] {
  const out: Catalyst[] = [];
  const windowStart = i.candles[0]?.time ?? i.now - 7 * 86400;
  // Only pools where this token is the asset being traded. Pools that use it as
  // the quote (e.g. new launches paired against BONK) are about other tokens.
  // Tiny pools are noise, so require a meaningful share of liquidity.
  const own = i.pools.filter((p) => p.baseIsToken);
  // Spoofed pools report billions in reserve; leave them out of the size bar.
  const totalReserve = own.filter(isPlausiblePool).reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
  const minReserve = Math.max(10_000, totalReserve * 0.02);
  const sortedPools = [...own].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  const firstPool = sortedPools[0];
  for (const p of own) {
    if (!p.createdAt) continue;
    const t = Math.floor(new Date(p.createdAt).getTime() / 1000);
    if (t < windowStart) continue;
    const isFirst = p === firstPool;
    if (!isFirst && (p.reserveUsd ?? 0) < minReserve) continue;
    out.push({
      id: `pool-${p.address}`,
      family: "liquidity",
      kind: isFirst ? "launch" : "new_pool",
      time: t,
      label: isFirst ? `Launched on ${dexName(p.dex)}` : `New ${dexName(p.dex)} pool`,
      title: isFirst ? `First pool opened on ${dexName(p.dex)}` : `New ${p.name} pool on ${dexName(p.dex)}`,
      phrase: isFirst ? `the first pool opening on ${dexName(p.dex)}` : `a new ${p.name} pool on ${dexName(p.dex)}`,
      detail: `It now holds ${fmtUsd(p.reserveUsd)} of liquidity${p.volume.h24 ? ` and did ${fmtUsd(p.volume.h24)} of volume in 24 hours` : ""}. New pools widen access, and often arrive right before a move.`,
      ...(p.reserveUsd != null && Number.isFinite(p.reserveUsd) ? { measure: { label: "Liquidity", value: fmtUsd(p.reserveUsd) } } : {}),
      confidence: "high",
      evidence: [{ label: "Pool", href: `https://www.geckoterminal.com/solana/pools/${p.address}` }],
      weight: isFirst ? 35 : 30 + Math.log10(Math.max(10, p.reserveUsd ?? 10)) * 3,
    });
  }

  if (i.launchpad?.completed && i.launchpad.completedAt) {
    const t = Math.floor(new Date(i.launchpad.completedAt).getTime() / 1000);
    if (t >= windowStart) {
      out.push({
        id: `grad-${t}`,
        family: "liquidity",
        kind: "launch",
        time: t,
        label: "Graduated",
        title: "Graduated from its launchpad bonding curve",
        phrase: "the graduation from its launchpad bonding curve",
        detail: "The bonding curve filled and liquidity migrated to an open DEX pool. Graduation often brings a burst of new buyers, and early bonding-curve buyers taking profit.",
        confidence: "high",
        evidence: [],
        weight: 55,
      });
    }
  }

  for (const { pool, events } of i.liquidityEvents) {
    const p = i.pools.find((x) => x.address === pool);
    const reserve = p?.reserveUsd ?? 0;
    for (const e of events) {
      if (e.time < windowStart) continue;
      // Size against today's reserve. The pool's size at the time isn't known,
      // so the share is bounded to 0..1 and the text compares with today's pool.
      const share = reserve > 0 ? Math.min(1, e.usd / (reserve + e.usd)) : 0;
      if (share < 0.1 && e.usd < 25_000) continue;
      const remove = e.kind === "remove";
      const vsToday =
        reserve > 0
          ? e.usd >= reserve
            ? `More than the ${fmtUsd(reserve)} the pool holds now.`
            : `About ${Math.max(1, Math.round((e.usd / reserve) * 100))}% of the pool's current liquidity.`
          : null;
      out.push({
        id: `liq-${e.tx}`,
        family: remove ? "risk" : "liquidity",
        kind: remove ? "liquidity_remove" : "liquidity_add",
        time: e.time,
        wallet: e.wallet,
        label: remove ? `Liquidity pulled ${fmtUsd(e.usd)}` : `Liquidity added ${fmtUsd(e.usd)}`,
        title: remove ? `${fmtUsd(e.usd)} of liquidity was removed` : `${fmtUsd(e.usd)} of liquidity was added`,
        phrase: `${fmtUsd(e.usd)} of liquidity ${remove ? "removed" : "added"}`,
        detail: [
          vsToday,
          remove ? "Thinner liquidity means each sell moves the price further." : "Deeper liquidity makes large trades cheaper.",
        ]
          .filter(Boolean)
          .join(" "),
        usd: e.usd,
        measure: { label: "Size", value: fmtUsd(e.usd) },
        confidence: "high",
        evidence: [{ label: "Transaction", href: SOLSCAN_TX(e.tx) }],
        weight: Math.min(100, remove ? 60 + share * 40 : 25 + share * 30),
      });
    }
  }
  return out;
}

/* ---------- Attention and holders ---------- */

function detectAttention(i: CatalystInputs): Catalyst[] {
  const out: Catalyst[] = [];
  if (i.trendingRank != null) {
    out.push({
      id: "trending-now",
      family: "attention",
      kind: "trending",
      time: i.candles.at(-1)?.time ?? i.now,
      label: `Trending #${i.trendingRank}`,
      title: `#${i.trendingRank} trending on GeckoTerminal Solana right now`,
      phrase: `the #${i.trendingRank} trending spot on GeckoTerminal Solana`,
      detail: "Trending rank blends trading activity with how many people are viewing the token, so it measures attention, not just volume.",
      confidence: "high",
      evidence: [{ label: "Trending pools", href: "https://www.geckoterminal.com/solana/pools" }],
      weight: 40 - i.trendingRank,
    });
  }

  const hc = i.holdersChart;
  if (hc && hc.length >= 2) {
    const last = hc.at(-1)!;
    const dayAgo = [...hc].reverse().find((p) => p.time <= last.time - 20 * 3600) ?? hc[0];
    const delta = last.count - dayAgo.count;
    const pct = dayAgo.count ? (delta / dayAgo.count) * 100 : 0;
    if (Math.abs(pct) >= 5 && Math.abs(delta) >= 50) {
      const up = delta > 0;
      out.push({
        id: `holders-${last.time}`,
        family: up ? "attention" : "risk",
        kind: up ? "holder_surge" : "holder_drop",
        time: Math.min(last.time, i.candles.at(-1)?.time ?? last.time),
        label: `Holders ${signedPct(pct, 0)}`,
        title: `${up ? "Gained" : "Lost"} ${Math.abs(delta).toLocaleString("en-US")} holders in a day`,
        phrase: `${up ? "a gain" : "a loss"} of ${Math.abs(delta).toLocaleString("en-US")} holders in a day`,
        detail: up
          ? `Holder count is up ${pctText(pct, 1)}. Fast holder growth means new money arriving, not just the same wallets trading.`
          : `Holder count is down ${pctText(pct, 1)}. Wallets are exiting entirely, not just trimming.`,
        measure: { label: "Holders", value: signedPct(pct, 0) },
        confidence: "medium",
        evidence: [],
        weight: 20 + Math.min(30, Math.abs(pct)),
      });
    }
  }
  return out;
}

/* ---------- Market context ---------- */

function detectMarket(i: CatalystInputs): Catalyst[] {
  const s = i.solCandles;
  if (s.length < 24) return [];
  const last = s.at(-1)!;
  const dayAgo = [...s].reverse().find((c) => c.time <= last.time - 23 * 3600) ?? s[0];
  const move = (last.close / dayAgo.close - 1) * 100;
  if (Math.abs(move) < 4) return [];
  return [
    {
      id: `sol-${last.time}`,
      family: "market",
      kind: "sol_move",
      time: last.time,
      label: `SOL ${signedPct(move, 1)}`,
      title: `SOL ${move > 0 ? "rose" : "fell"} ${pctText(move, 1)} in 24 hours`,
      phrase: `SOL's ${pctText(move, 1)} ${move > 0 ? "rise" : "fall"} in 24 hours`,
      detail: "When SOL moves this much, most Solana tokens move with it. Compare this token's move against SOL before reading it as token-specific.",
      move,
      confidence: "high",
      evidence: [{ label: "SOL on CoinGecko", href: "https://www.coingecko.com/en/coins/solana" }],
      weight: 15 + Math.abs(move),
    },
  ];
}

export function detectCatalysts(i: CatalystInputs): Catalyst[] {
  const moves = detectMoves(i);
  const all = [...moves, ...detectWhales(i, moves), ...detectPools(i), ...detectAttention(i), ...detectMarket(i)];
  // A sharp move with no same-direction wallet, pool or liquidity event in the
  // two hours before it or during it is marked unexplained, but only when the
  // large-trade data really spans that window. Snapshot events (trending,
  // holder counts) are stamped "now" and never count as causes.
  const cov = i.coverage ?? null;
  for (const c of all) {
    if (!isPriceMove(c)) continue;
    const up = (c.move ?? 0) > 0;
    if (nearbyEvents(c, all).some((o) => agreesWith(o, up))) continue;
    if (cov && coversMove(c, cov, i.now)) {
      const { checked, unchecked } = noCauseText(up, cov, i.whaleMinUsd);
      c.unexplained = true;
      c.detail += unchecked
        ? ` ${checked}. ${unchecked.charAt(0).toUpperCase()}${unchecked.slice(1)} weren't checked, so an onchain cause can't be ruled out.`
        : ` ${checked}, so the cause is likely offchain (social posts, listings or news).`;
    } else if (cov && cov.whaleFrom != null) {
      c.detail += ` Large-trade data doesn't cover this move's full window, so what drove it can't be checked.`;
    } else {
      c.detail += ` Large trades weren't available, so what drove this move can't be checked.`;
    }
  }
  return all.sort((a, b) => b.time - a.time);
}

/** Which catalysts explain a given candle range: the ones inside it, strongest first. */
export function explainWindow(catalysts: Catalyst[], from: number, to: number) {
  return catalysts.filter((c) => c.time >= from && c.time <= to).sort((a, b) => b.weight - a.weight);
}
