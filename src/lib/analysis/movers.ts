import type { CategoryMove, Checked, MoverCoin, MoverHeadline, MoverInsight, MoverMention, MoverReason, MoverTheme } from "../movers-types";

/**
 * Market movers: which coins count, and why each one moved, in plain words.
 * Pure functions over CoinGecko data, with no imports at run time, so they
 * can be checked with node directly (see __checks__/movers.check.mjs).
 *
 * The why-builder collects evidence in a fixed order and the first piece that
 * holds becomes the reason; the rest become supporting facts:
 *   a. a CoinGecko insight about the coin in the 24h before the snapshot whose
 *      own words describe a move the same way ("ZEC rises 13%" for a gainer)
 *   b. a news headline tied to the coin in that window whose words do the
 *      same ("In the news": shown as news, never as the cause)
 *   c. its CoinGecko category moving 5%+ the same way, with the coin itself
 *      taken out of the category's figure, and beating the market by 2.5 points
 *   d. the market: BTC (for BTC, the total crypto market cap) moving 3%+ the
 *      same way, with the coin's move between 0.4x and 2x of it
 *   e. checkable facts: a new all-time high in the window, 24h volume as a
 *      share of market cap, the 7d change
 *   f. none of a to d: "No catalyst found" in the data that was checked
 * An insight or headline whose words don't describe a move ("Aster Considers
 * Quantum-Resistant Infrastructure Migration" on a 15% fall) is never the
 * reason: it is shown on its own labelled line ("In CoinGecko insights"),
 * and so is the best headline beside an insight reason ("Also in the news").
 * One whose words describe the opposite move is never shown at all.
 * Nothing here guesses a cause. A reason never names X/Twitter or "FUD"
 * unless a headline's own words do.
 */

export const MOVER_RULES = {
  /** Evidence must fall in the 24 hours before the snapshot */
  windowMs: 24 * 3600 * 1000,
  /** A category's 24h market-cap move, excluding the coin itself, must be at least this (percent) */
  sectorMin: 5,
  /** ...and beat the market benchmark by this many points when both moved the same way */
  sectorOutpace: 2.5,
  /** Categories smaller than this are too thin to call a sector move */
  sectorMinCap: 300e6,
  /** What's left of a category once the coin is taken out must be at least this */
  sectorMinRest: 150e6,
  /** The market benchmark must have moved at least this much (percent) */
  marketMin: 3,
  /** The coin's move as a multiple of the benchmark's, for "with the market" */
  marketBand: [0.4, 2] as const,
  /** Under this 24h move (percent) a coin is "little changed" */
  flat: 1,
  /** 24h volume over market cap worth calling out on its own */
  turnoverNotable: 0.1,
  /** A 7d move worth calling out on its own (percent) */
  weekNotable: 5,
  /** Coins with less 24h volume than this are left out of the movers */
  minVolumeUsd: 500_000,
  /** A shown coin holding more than this share of what's left of a category "leads" its move */
  sectorLeadShare: 0.6,
  /** A category theme needs this many of the shown movers */
  themeMinCategory: 3,
} as const;

/* ---------- Formatting (pure; matches the Signed figure: U+2212 minus, 1 decimal under 100) ---------- */

const MINUS = "−";

function pctAbs(v: number): string {
  const a = Math.abs(v);
  const d = a >= 100 ? 0 : 1;
  return `${a.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
}

function pctSigned(v: number): string {
  const body = pctAbs(v);
  if (Number(Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1)) === 0) return body;
  return `${v > 0 ? "+" : MINUS}${body}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14:02 UTC" on the snapshot's UTC day, "2 Dec 18:04 UTC" before it, so an older stamp never reads as later today. */
function utcClock(ms: number, now: number): string {
  const d = new Date(ms);
  const time = d.toISOString().slice(11, 16);
  return d.toISOString().slice(0, 10) === new Date(now).toISOString().slice(0, 10) ? `${time} UTC` : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${time} UTC`;
}

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/* ---------- Which coins count ---------- */

/** Derivatives, pegged and tokenized assets: kept out of the movers by name when CoinGecko's category lists didn't load (and as a backstop when they did). */
const DERIVATIVE_NAME =
  /\b(wrapped|bridged|staked|restaked|liquid staking|etfs?|etps?|treasury|treasuries|money market|liquidity fund|fund|vault|gold|silver|stablecoin)\b/i;
const PEGGED_SYMBOL = /usd|^eur|^gbp|^chf|^jpy|^xau|^paxg$/i;
/** wBTC, stETH, cbBTC, jitoSOL...: a prefix on a base asset's ticker (a suffix would catch real coins such as SOLV) */
const DERIVATIVE_SYMBOL = /^[a-z]{1,8}(?:btc|eth|sol)$/i;

export type ExcludeWhy = "category" | "name" | "pegged" | "thin" | "no-change";

/**
 * Why a coin is left out of the movers, or null when it counts. `listed`
 * holds the ids of CoinGecko's stablecoin, wrapped, liquid-staking and
 * tokenized-asset categories (null when they didn't load).
 */
export function excludeWhy(
  c: Pick<MoverCoin, "id" | "symbol" | "name" | "price" | "change24h" | "change7d" | "volume24h">,
  listed: ReadonlySet<string> | null,
): ExcludeWhy | null {
  // What a coin is comes before how it moved: a stablecoin or tokenized stock with no 24h change is still left out.
  if (listed?.has(c.id)) return "category";
  const sym = c.symbol.trim();
  if (DERIVATIVE_NAME.test(c.name) || PEGGED_SYMBOL.test(sym) || DERIVATIVE_SYMBOL.test(sym)) return "name";
  if (!finite(c.change24h)) return "no-change";
  // Anything holding a $1 peg over the day and the week, whatever it's called.
  if (finite(c.price) && c.price > 0.97 && c.price < 1.03 && Math.abs(c.change24h) < 3 && Math.abs(c.change7d ?? 0) < 3) return "pegged";
  if (!finite(c.volume24h) || c.volume24h < MOVER_RULES.minVolumeUsd) return "thin";
  return null;
}

/**
 * The movers: the majors (always, in the order given, when CoinGecko listed
 * them), then the `count` biggest 24h gainers and losers among the rest that
 * count. A day with fewer than `count` coins up (or down) lists fewer.
 */
export function pickMovers<T extends Pick<MoverCoin, "id" | "symbol" | "name" | "price" | "change24h" | "change7d" | "volume24h">>(
  coins: T[],
  opts: { listed: ReadonlySet<string> | null; majors: readonly string[]; count: number },
): { majors: T[]; gainers: T[]; losers: T[]; ranked: number } {
  const majorSet = new Set(opts.majors);
  const byId = new Map(coins.map((c) => [c.id, c]));
  const majors = opts.majors.map((id) => byId.get(id)).filter((c): c is T => !!c);
  const eligible = coins.filter((c) => !majorSet.has(c.id) && excludeWhy(c, opts.listed) == null);
  const gainers = eligible
    .filter((c) => (c.change24h as number) > 0)
    .sort((a, b) => (b.change24h as number) - (a.change24h as number))
    .slice(0, opts.count);
  const losers = eligible
    .filter((c) => (c.change24h as number) < 0)
    .sort((a, b) => (a.change24h as number) - (b.change24h as number))
    .slice(0, opts.count);
  return { majors, gainers, losers, ranked: eligible.length };
}

/* ---------- Evidence ---------- */

/** Ids CoinGecko tags a coin's insights and headlines with, besides its own (its insights on Solana carry "wrapped-solana"). */
const ALIASES: Record<string, string[]> = {
  bitcoin: ["wrapped-bitcoin"],
  ethereum: ["weth"],
  solana: ["wrapped-solana"],
  binancecoin: ["wbnb"],
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Strict: the coin's full name (4+ characters, any case) or its ticker (3+, upper case, optionally "$") as a whole word. */
export function titleMentions(title: string, coin: Pick<MoverCoin, "name" | "symbol">): boolean {
  const name = coin.name.trim();
  if (name.length >= 4 && new RegExp(`(^|[^A-Za-z0-9])${escapeRe(name)}([^A-Za-z0-9]|$)`, "i").test(title)) return true;
  const sym = coin.symbol.trim().toUpperCase();
  return sym.length >= 3 && new RegExp(`(^|[^A-Za-z0-9])\\$?${escapeRe(sym)}([^A-Za-z0-9]|$)`).test(title);
}

/** Tied to the coin by CoinGecko's own tags when it sent any, else by a strict title match. */
export function tiedTo(item: { title: string; relatedCoinIds: string[] }, coin: Pick<MoverCoin, "id" | "name" | "symbol">): boolean {
  if (item.relatedCoinIds.length) {
    const ids = new Set([coin.id, ...(ALIASES[coin.id] ?? [])]);
    return item.relatedCoinIds.some((r) => ids.has(r));
  }
  return titleMentions(item.title, coin);
}

/** Words that only make sense about a crypto asset (no price-move verbs: "Amazon Bedrock spending surges" is not about BR). */
const CRYPTO_WORDS =
  /\b(tokens?|coins?|crypto|cryptocurrency|airdrops?|stak(e|es|ed|ing)|defi|protocol|chain|blockchain|on-?chain|network|mainnet|testnet|listings?|listed|delist(s|ed|ing)?|exchanges?|whales?|tvl|dex|perps?|perpetuals?|futures|wallets?|unlocks?|holders?|validators?|bridge|swap|treasury|governance|dao|memecoin|altcoins?|traders?|bitcoin|ethereum|solana|btc|eth|sol|xrp|bnb)\b/i;

/**
 * A headline must name the coin, not only carry CoinGecko's tag: the tags
 * misfire on common words (live, 3 Dec: AWS "Amazon Bedrock" stories tagged
 * bedrock-token). The full name or ticker must appear, and a one-word name
 * without the ticker also needs a word that only fits a crypto asset.
 */
export function namesCoin(title: string, coin: Pick<MoverCoin, "name" | "symbol">): boolean {
  const sym = coin.symbol.trim().toUpperCase();
  const ticker = sym.length >= 2 && new RegExp(`(^|[^A-Za-z0-9])\\$?${escapeRe(sym)}([^A-Za-z0-9]|$)`).test(title);
  if (ticker && (sym.length >= 3 || new RegExp(`(\\$${escapeRe(sym)}|\\(${escapeRe(sym)}\\))`).test(title))) return true;
  const name = coin.name.trim();
  if (name.length < 3 || !new RegExp(`(^|[^A-Za-z0-9])${escapeRe(name)}([^A-Za-z0-9]|$)`, "i").test(title)) return false;
  return /\s/.test(name) || CRYPTO_WORDS.test(title);
}

const inWindow = (postedAtSec: number, now: number) => {
  const ms = postedAtSec * 1000;
  return ms > 0 && ms >= now - MOVER_RULES.windowMs && ms <= now + 10 * 60_000;
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

const UP_WORDS = /\b(ris(e|es|ing)|rose|surg(e|es|ed|ing)|soar(s|ed|ing)?|jump(s|ed|ing)?|rall(y|ies|ied|ying)|gain(s|ed|ing)?|climb(s|ed|ing)?|spik(e|es|ed|ing)|rebound(s|ed|ing)?|leaps?|pump(s|ed|ing)?(?!\.fun)|up \d|higher|all-time high|record high|breaks? out)\b/i;
const DOWN_WORDS = /\b(drop(s|ped|ping)?|fall(s|ing)?|fell|plung(e|es|ed|ing)|slid(e|es|ing)?|tumbl(e|es|ed|ing)|sink(s|ing)?|sank|declin(e|es|ed|ing)|crash(es|ed|ing)?|dump(s|ed|ing)?|slump(s|ed|ing)?|rout|sell-?off|down \d|lower|los(es|ing|t) \d)\b/i;
/** Aggregator reposts lead with the original outlet in capitals: "BLOOMBERG: ..." */
const REPOST = /^[A-Z0-9 .&'-]{3,}:\s/;

/** The coin a title is read for: its own name and ticker are taken out first, so "Pump.fun ... PUMP drops 4%" reads as a fall. */
type Own = Pick<MoverCoin, "name" | "symbol">;

/**
 * The title with the coin's own name and ticker taken out, so a coin called Pump.fun (PUMP), Gains or Rise never
 * reads as a move word in its own headlines. Without a coin the title is read as is.
 */
function moveText(title: string, coin?: Own): string {
  if (!coin) return title;
  let t = title;
  const name = coin.name.trim();
  if (name.length >= 3) t = t.replace(new RegExp(`(^|[^A-Za-z0-9])${escapeRe(name)}(?=[^A-Za-z0-9]|$)`, "gi"), "$1");
  const sym = coin.symbol.trim();
  if (sym.length >= 2) t = t.replace(new RegExp(`(^|[^A-Za-z0-9])\\$?${escapeRe(sym)}(?=[^A-Za-z0-9]|$)`, "gi"), "$1");
  return t;
}

/**
 * How well an item's own words fit the move: it names a move the same way
 * (+4) or the other way (-3), carries a figure (+1), is a repost (-1). Only
 * ever used to choose among items already tied to the coin, never to claim a cause.
 * Given the coin, its own name and ticker are not read as move words.
 */
export function fitScore(title: string, change: number | null, coin?: Own): number {
  let s = 0;
  const t = moveText(title, coin);
  const up = UP_WORDS.test(t);
  const down = DOWN_WORDS.test(t);
  if (finite(change) && change !== 0 && up !== down) s += (up ? change > 0 : change < 0) ? 4 : -3;
  if (/\d%/.test(title)) s += 1;
  if (REPOST.test(title)) s -= 1;
  return s;
}

/** The item's own words describe the opposite move (a 24h loser "surges"): never shown for that coin. */
function contradicts(title: string, change: number | null, coin?: Own): boolean {
  if (!finite(change) || change === 0) return false;
  const t = moveText(title, coin);
  const up = UP_WORDS.test(t);
  const down = DOWN_WORDS.test(t);
  return up !== down && (up ? change < 0 : change > 0);
}

/**
 * The item's own words describe a move the same way as the coin's 24h change
 * ("ZEC rises 13%" for a gainer, "Bitcoin crashes" for a loser). Only such an
 * item may be a coin's reason; the rest are shown as mentions.
 */
export function describesMove(title: string, change: number | null, coin?: Own): boolean {
  if (!finite(change) || change === 0) return false;
  const t = moveText(title, coin);
  const up = UP_WORDS.test(t);
  const down = DOWN_WORDS.test(t);
  return up !== down && (up ? change > 0 : change < 0);
}

/** Best fit first, then newest. */
const byFit = <T extends { title: string; postedAt: number }>(change: number | null, coin?: Own) => (a: T, b: T) =>
  fitScore(b.title, change, coin) - fitScore(a.title, change, coin) || b.postedAt - a.postedAt;

/** Categories that aren't sectors: portfolios, listings, indexes, launchpads, chain ecosystems, the whole market, and wrappers. */
const NOT_A_SECTOR =
  /portfolio|holdings|index|alpha|launch|\bido\b|-ido|airdrop|binance|coinbase|made.in|ftx|exchange|listed|world.liberty|gmci|bitget|okx|kucoin|bybit|upbit|robinhood|grayscale|etf|etp|tokeni[sz]ed|stablecoin|wrapped|bridged|liquid.stak|restak|proof.of|layer.1|\(l1\)|smart.contract|ecosystem|meme.?coin.index|top.\d+/i;

export type SectorMove = {
  id: string;
  name: string;
  change: number;
  marketCap: number;
  excludesSelf: boolean;
  /** A shown coin that is most of what's left of the category ("led by ZEC"); null when none is, or it isn't known */
  leader: string | null;
};

/**
 * The coin's strongest same-direction category move. The category's 24h
 * market-cap change is recomputed without the coin (its market cap now and
 * 24h ago taken out of the category's), so a coin that is most of its
 * category never explains itself. Null when no category qualifies.
 */
export function sectorMove(
  coin: Pick<MoverCoin, "id" | "change24h" | "marketCap" | "marketCapChange24h">,
  categories: string[],
  moves: CategoryMove[],
  benchmark: number | null,
): SectorMove | null {
  const ch = coin.change24h;
  const mc = coin.marketCap;
  const r = finite(coin.marketCapChange24h) ? coin.marketCapChange24h : ch;
  if (!finite(ch) || ch === 0 || !finite(mc) || mc <= 0 || !finite(r) || r <= -100) return null;
  const R = MOVER_RULES;
  const byName = new Map(moves.map((m) => [m.name.trim().toLowerCase(), m]));
  let best: SectorMove | null = null;
  for (const name of new Set(categories.map((n) => n.trim().toLowerCase()))) {
    const m = byName.get(name);
    if (!m || NOT_A_SECTOR.test(m.id) || NOT_A_SECTOR.test(m.name)) continue;
    if (!finite(m.marketCap) || !finite(m.change24h) || m.marketCap < R.sectorMinCap || m.change24h <= -100) continue;
    // The category is (nearly) only this coin, or the two figures disagree: no sector to speak of.
    if (mc >= m.marketCap * 0.98) continue;
    const rest = m.marketCap - mc;
    const prevRest = m.marketCap / (1 + m.change24h / 100) - mc / (1 + r / 100);
    if (rest < R.sectorMinRest || prevRest <= 0) continue;
    const change = (rest / prevRest - 1) * 100;
    if (!Number.isFinite(change) || Math.abs(change) > 300) continue;
    if (sign(change) !== sign(ch) || Math.abs(change) < R.sectorMin) continue;
    if (finite(benchmark) && sign(benchmark) === sign(change) && Math.abs(change) - Math.abs(benchmark) < R.sectorOutpace) continue;
    if (!best || Math.abs(change) > Math.abs(best.change) || (Math.abs(change) === Math.abs(best.change) && m.marketCap > best.marketCap)) {
      best = { id: m.id, name: m.name.trim(), change, marketCap: m.marketCap, excludesSelf: true, leader: null };
    }
  }
  return best;
}

/** BTC for every coin but BTC, which is measured against the total crypto market cap. */
function benchmarkOf(coin: Pick<MoverCoin, "id">, market: { btc24h: number | null; total24h: number | null }): { label: string; change: number } | null {
  if (coin.id === "bitcoin") return finite(market.total24h) ? { label: "total crypto market cap", change: market.total24h } : null;
  return finite(market.btc24h) ? { label: "BTC", change: market.btc24h } : null;
}

/* ---------- The why-builder ---------- */

export type WhyInput = {
  coin: MoverCoin;
  /** The snapshot time (ms): the 24h window ends here */
  now: number;
  /** An Analyst key is set (so missing headlines are a failure, not a plan limit) */
  keyed: boolean;
  /** Null when not checked (no key, or the call failed) */
  insights: MoverInsight[] | null;
  headlines: MoverHeadline[] | null;
  /** Category names from /coins/{id}; null when they didn't load */
  categories: string[] | null;
  /** /coins/categories; null when it didn't load */
  categoryMoves: CategoryMove[] | null;
  market: { btc24h: number | null; total24h: number | null };
  /** The other shown coins with their categories, to name a coin that leads a sector move */
  peers?: Peer[];
};

/** A shown coin, for "led by ZEC" when it is most of a category. */
export type Peer = { id: string; symbol: string; marketCap: number | null; categories: string[] | null };

type Evidence =
  | { kind: "insight"; title: string; postedAt: number }
  | { kind: "headline"; title: string; url: string; source: string; postedAt: number }
  | { kind: "sector"; move: SectorMove }
  | { kind: "market"; label: string; change: number };

/** Insights tied to the coin in the window, never one describing the opposite move; best fit first. */
function tiedInsights(input: WhyInput): MoverInsight[] {
  const { coin, now } = input;
  const ch = coin.change24h;
  return (input.insights ?? []).filter((i) => inWindow(i.postedAt, now) && clean(i.title) && tiedTo(i, coin) && !contradicts(i.title, ch, coin)).sort(byFit(ch, coin));
}

/** Headlines (not guides) tied to the coin and naming it, in the window, never one describing the opposite move; best fit first. */
function tiedHeadlines(input: WhyInput): MoverHeadline[] {
  const { coin, now } = input;
  const ch = coin.change24h;
  return (input.headlines ?? [])
    .filter(
      (n) =>
        n.type !== "guide" && inWindow(n.postedAt, now) && clean(n.title) && /^https?:\/\//.test(n.url) && tiedTo(n, coin) && namesCoin(clean(n.title), coin) && !contradicts(n.title, ch, coin),
    )
    .sort(byFit(ch, coin));
}

/** The shown coin (not this one) that is more than sectorLeadShare of what's left of the category. */
function leaderOf(m: SectorMove, coin: Pick<MoverCoin, "id" | "marketCap">, peers: Peer[] | undefined): string | null {
  if (!peers?.length || !finite(coin.marketCap)) return null;
  const rest = m.marketCap - coin.marketCap;
  if (!(rest > 0)) return null;
  const key = m.name.trim().toLowerCase();
  for (const p of peers) {
    if (p.id === coin.id || !finite(p.marketCap) || !p.categories || !p.symbol) continue;
    if (p.marketCap > MOVER_RULES.sectorLeadShare * rest && p.categories.some((c) => c.trim().toLowerCase() === key)) return p.symbol;
  }
  return null;
}

/**
 * Evidence for a coin's move, strongest first (a to d). An insight or
 * headline counts only when its own words describe the move the same way.
 * Exported for the checks.
 */
export function evidenceFor(input: WhyInput): Evidence[] {
  const { coin } = input;
  const out: Evidence[] = [];
  const ch = coin.change24h;
  const insight = tiedInsights(input).find((i) => describesMove(i.title, ch, coin));
  if (insight) out.push({ kind: "insight", title: clean(insight.title), postedAt: insight.postedAt });
  const headline = tiedHeadlines(input).find((n) => describesMove(n.title, ch, coin));
  if (headline) out.push({ kind: "headline", title: clean(headline.title), url: headline.url, source: clean(headline.source), postedAt: headline.postedAt });
  const bench = benchmarkOf(coin, input.market);
  if (input.categories && input.categoryMoves && finite(ch)) {
    const move = sectorMove(coin, input.categories, input.categoryMoves, bench?.change ?? null);
    if (move) out.push({ kind: "sector", move: { ...move, leader: leaderOf(move, coin, input.peers) } });
  }
  if (bench && finite(ch) && Math.abs(bench.change) >= MOVER_RULES.marketMin && sign(ch) === sign(bench.change)) {
    const ratio = ch / bench.change;
    if (ratio >= MOVER_RULES.marketBand[0] && ratio <= MOVER_RULES.marketBand[1]) out.push({ kind: "market", label: bench.label, change: bench.change });
  }
  return out;
}

/**
 * The insight or headline shown on its own line beside the reason: beside an
 * insight reason, the best headline ("Also in the news"); beside a headline
 * reason, the best insight; otherwise the best item whose words didn't
 * describe the move, labelled for what it is. Null when there is none.
 */
export function mentionFor(input: WhyInput, top: Evidence | undefined): MoverMention | null {
  const { now } = input;
  const insights = tiedInsights(input).filter((i) => !(top?.kind === "insight" && clean(i.title) === top.title));
  const headlines = tiedHeadlines(input).filter((n) => !(top?.kind === "headline" && n.url === top.url));
  const asInsight = (i: MoverInsight): MoverMention => ({ kind: "insight", label: "In CoinGecko insights", text: clean(i.title), meta: utcClock(i.postedAt * 1000, now), href: null });
  const asHeadline = (n: MoverHeadline, label: string): MoverMention => ({
    kind: "headline",
    label,
    text: clean(n.title),
    meta: [clean(n.source), utcClock(n.postedAt * 1000, now)].filter(Boolean).join(" "),
    href: n.url,
  });
  if (top?.kind === "insight") return headlines[0] ? asHeadline(headlines[0], "Also in the news") : null;
  if (top?.kind === "headline") return insights[0] ? asInsight(insights[0]) : null;
  if (insights[0]) return asInsight(insights[0]);
  if (headlines[0]) return asHeadline(headlines[0], "In the news");
  return null;
}

const upDown = (v: number) => (v > 0 ? "up" : "down");
const sectorText = (m: SectorMove, symbol: string) =>
  `${m.name} ${upDown(m.change)} ${pctAbs(m.change)} as a group${m.excludesSelf && symbol ? `, excluding ${symbol}` : ""}${m.leader ? `, led by ${m.leader}` : ""}`;
/** The window comes early, so a clamped line never loses it. */
const sectorBrief = (m: SectorMove, symbol: string) =>
  `${m.name} ${upDown(m.change)} ${pctAbs(m.change)} in 24h${m.excludesSelf && symbol ? ` without ${symbol}` : ""}${m.leader ? `, led by ${m.leader}` : ""}`;

/** "a, b and c" */
const listWords = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const lowFirst = (s: string) => (s && !/^[A-Z]{2}/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** A supporting fact for evidence that wasn't picked as the reason. */
function evidenceFact(e: Evidence, symbol: string): string | null {
  switch (e.kind) {
    case "sector":
      return `${sectorText(e.move, symbol)} (24h)`;
    case "market":
      return `${e.label === "BTC" ? "BTC" : "Total crypto market cap"} ${pctSigned(e.change)} in the same 24h`;
    default:
      return null;
  }
}

/** Checkable facts about the coin itself, most telling first, as [fact, notable]. */
function coinFacts(coin: MoverCoin, now: number, bench: { label: string; change: number } | null): [string, boolean][] {
  const out: [string, boolean][] = [];
  const ch = coin.change24h;
  if (finite(ch) && bench && Math.abs(bench.change) >= MOVER_RULES.marketMin && sign(ch) !== 0 && sign(ch) === -sign(bench.change)) {
    const who = bench.label === "BTC" ? "BTC" : "the crypto market";
    out.push([`${ch > 0 ? "Rose" : "Fell"} while ${who} ${bench.change > 0 ? "rose" : "fell"} ${pctAbs(bench.change)} (24h)`, true]);
  }
  if (finite(ch) && ch > 0 && finite(coin.athDate) && coin.athDate >= now - MOVER_RULES.windowMs && coin.athDate <= now + 10 * 60_000) {
    out.push(["Set a new all-time high in the last 24h", true]);
  }
  if (finite(coin.volume24h) && finite(coin.marketCap) && coin.marketCap > 0) {
    const t = coin.volume24h / coin.marketCap;
    const share = t >= 1 ? `${t >= 10 ? Math.round(t) : t.toFixed(1)}x its market cap` : `${t >= 0.1 ? Math.round(t * 100) : (t * 100).toFixed(1)}% of its market cap`;
    out.push([`Traded ${share} in 24h`, t >= MOVER_RULES.turnoverNotable]);
  }
  const w = coin.change7d;
  if (finite(w) && Math.abs(w) >= 1) {
    const still = finite(ch) && sign(ch) !== 0 && sign(w) !== sign(ch);
    out.push([`${still ? "Still " : ""}${w > 0 ? (still ? "up" : "Up") : still ? "down" : "Down"} ${pctAbs(w)} over 7d`, Math.abs(w) >= MOVER_RULES.weekNotable]);
  }
  return out;
}

/** Up to two facts: other evidence first, then the notable coin facts, then any coin fact. */
function pickFacts(rest: Evidence[], coin: MoverCoin, now: number, bench: { label: string; change: number } | null, max = 2): string[] {
  const facts: string[] = [];
  for (const e of rest) {
    const f = evidenceFact(e, coin.symbol);
    if (f && facts.length < max) facts.push(f);
  }
  const own = coinFacts(coin, now, bench);
  for (const [f, notable] of own) if (notable && facts.length < max && !facts.includes(f)) facts.push(f);
  for (const [f] of own) if (facts.length < max && !facts.includes(f)) facts.push(f);
  return facts;
}

/** Which evidence was actually looked at for this coin. */
export function checkedFor(input: WhyInput): Checked {
  return {
    news: input.insights !== null && input.headlines !== null,
    sector: input.categories !== null && input.categoryMoves !== null,
    market: benchmarkOf(input.coin, input.market) !== null,
  };
}

/** One coin's reason: the strongest evidence in plain words, its source, up to two facts, and a labelled mention. */
export function buildReason(input: WhyInput): MoverReason {
  const { coin, now } = input;
  const ch = coin.change24h;
  const bench = benchmarkOf(coin, input.market);
  if (!finite(ch)) return { source: "none", text: "The 24h change didn't load", brief: "The 24h change didn't load", meta: "", href: null, facts: [], also: null };

  const ev = evidenceFor(input);
  const [top, ...rest] = ev;
  const facts = pickFacts(rest, coin, now, bench);
  const also = mentionFor(input, top);

  if (top?.kind === "insight") return { source: "insight", text: top.title, brief: top.title, meta: utcClock(top.postedAt * 1000, now), href: null, facts, also };
  if (top?.kind === "headline") {
    const meta = [top.source, utcClock(top.postedAt * 1000, now)].filter(Boolean).join(" ");
    return { source: "headline", text: top.title, brief: top.title, meta, href: top.url, facts, also };
  }
  if (top?.kind === "sector") {
    return { source: "sector", text: sectorText(top.move, coin.symbol), brief: sectorBrief(top.move, coin.symbol), meta: "CoinGecko category, 24h", href: null, facts, also };
  }
  if (top?.kind === "market") {
    // Worded as evidence (the coin moved the way the benchmark did over the same window), never as the cause.
    const what = top.label === "BTC" ? `BTC ${pctSigned(top.change)}` : `total crypto market cap ${pctSigned(top.change)}`;
    return { source: "market", text: `Moved with the market: ${what} over the same 24h`, brief: "Moved with the market", meta: "", href: null, facts, also };
  }

  if (Math.abs(ch) < MOVER_RULES.flat) {
    return { source: "flat", text: "Little changed over 24h", brief: "Little changed over 24h", meta: "", href: null, facts: pickFacts([], coin, now, bench, 1), also };
  }

  // Nothing explains it: say what was looked at ("found", never "there is none"), and what didn't load.
  const checked = checkedFor(input);
  const looked = [checked.news ? "news" : null, checked.sector ? "sector" : null, checked.market ? "market" : null].filter((w): w is string => !!w);
  const everything = checked.sector && checked.market && (checked.news || !input.keyed);
  const text = everything
    ? checked.news
      ? "No catalyst found in CoinGecko's data"
      : "No catalyst found in sector or market data"
    : looked.length
      ? `No catalyst found in ${looked.join(" or ")} data`
      : "Couldn't check for a catalyst";
  const missing = [input.keyed && !checked.news ? "headlines" : null, !checked.sector ? "sector data" : null, !checked.market ? "market data" : null].filter((w): w is string => !!w);
  const meta = missing.length ? `${capFirst(listWords(missing))} didn't load` : "";
  // The smaller tiles show the first notable fact with it (a coin rising while BTC fell says more than "nothing found").
  // When everything was checked the short form drops the list; otherwise it keeps what was looked at.
  const notable = coinFacts(coin, now, bench).find(([, n]) => n)?.[0];
  const brief = notable ? `${everything ? "No catalyst found" : text}; ${lowFirst(notable)}` : text;
  return { source: "none", text, brief, meta, href: null, facts, also };
}

/* ---------- Themes: what several shown movers have in common ---------- */

const THEME_STOP = new Set(
  (
    "about above after again against ahead amid among announce announces announced back been before being below between both brings call calls could does down during each from further have having here into just last like more most much need news next only other over plan plans report reports said says same should since some still such than that their them then there these they this those through today under until very what when where which while will with within without would year years week weeks month months daily price prices token tokens coin coins crypto market markets trading traders rally rallies record high highs move moves hits sees seen percent update updates latest community project projects team users holders listing launch launches relevant first major amid following group " +
    // Filler that leads many CoinGecko insight titles ("Significant ETF outflows...", "Aster Considers...")
    "significant despite analyst analysts investor investors weekly monthly reportedly considers consider considering potential possible likely expected amid signals signal shows show faces face eyes sharp sharply strong massive huge large biggest continues continue remains remain release releases released introduce introduces introduced unveil unveils unveiled competes compete new fresh concerns concern fears fear worries pressure sentiment"
  ).split(" "),
);
const MAJOR_WORDS = new Set(["bitcoin", "ethereum", "solana", "btc", "eth", "sol", "xrp", "bnb"]);

/** Umbrella categories that match nearly any day's movers: never a theme on their own. */
const BROAD_CATEGORY =
  /\b(decentrali[sz]ed finance|defi|meme|memes|meme ?coins?|artificial intelligence|ai|gaming|gamefi|play to earn|nft|nfts|infrastructure|layer 2|l2|real world assets|rwa|decentrali[sz]ed exchange|dex|governance|yield|lending|borrowing)\b/i;

/** Lower-case words of 4+ letters, plural "s" dropped, without stop words, move words, major coins or the given own-name words. */
function themeWords(text: string, own: ReadonlySet<string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split(/[^A-Za-z]+/)) {
    const w = raw.toLowerCase();
    if (w.length < 4 || THEME_STOP.has(w) || MAJOR_WORDS.has(w) || own.has(w) || UP_WORDS.test(w) || DOWN_WORDS.test(w)) continue;
    const key = w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
    if (!out.has(key)) out.set(key, raw);
  }
  return out;
}

type ThemeRow = Pick<MoverCoin, "id" | "name" | "symbol"> & {
  categories: string[] | null;
  reason: Pick<MoverReason, "source" | "text"> & { also?: Pick<MoverMention, "text"> | null };
};

/** What a lane is, for checking a category's own move: its direction, CoinGecko's category moves and BTC's 24h move. */
export type ThemeContext = { dir: 1 | -1; moves: CategoryMove[] | null; btc24h: number | null };

/** The category itself moved 5%+ the lane's way over 24h, and beat BTC by the sector margin when BTC moved that way too. */
function categoryMovedWithLane(name: string, ctx: ThemeContext | undefined): boolean {
  const m = ctx?.moves?.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
  if (!m || !finite(m.change24h) || sign(m.change24h) !== ctx!.dir || Math.abs(m.change24h) < MOVER_RULES.sectorMin) return false;
  const b = ctx!.btc24h;
  return !(finite(b) && sign(b) === ctx!.dir && Math.abs(m.change24h) - Math.abs(b) < MOVER_RULES.sectorOutpace);
}

/**
 * The strongest thing several of the shown movers share, or null:
 *   keyword   a word in the CoinGecko insight or headline titles shown (as a
 *             reason or a labelled mention), also credited to a mover whose
 *             CoinGecko category is named with it ("quantum" in two insights
 *             plus two coins tagged Quantum-Resistant: 4). It needs 3+ titles,
 *             or 2+ titles and a CoinGecko category named with the word.
 *   category  a CoinGecko category shared by 3+ (not a portfolio, listing or
 *             ecosystem tag, nor an umbrella such as DeFi, Meme or AI), when
 *             its name is in 2+ titles or the category itself moved 5%+ the
 *             lane's way and beat BTC (needs `ctx`)
 * Ties go to a keyword found in 2+ titles, then to a category. The detail
 * says what was counted, and that it is a count, not a cause.
 */
export function moverTheme(rows: ThemeRow[], noun: string, ctx?: ThemeContext): MoverTheme | null {
  if (rows.length < 2) return null;
  // A coin's own name never counts for its own title ("Quantum" in Quantum Resistant Ledger's), but may for another's.
  const ownOf = (r: ThemeRow) => new Set([...r.name.toLowerCase().split(/[^a-z]+/), r.symbol.toLowerCase()].filter((w) => w.length >= 3));
  const none = new Set<string>();
  const sectors = rows.map((r) => (r.categories ?? []).map((c) => c.trim()).filter((c) => c && !NOT_A_SECTOR.test(c)));
  const titles = rows.map((r) => {
    const shown = [r.reason.source === "insight" || r.reason.source === "headline" ? r.reason.text : "", r.reason.also?.text ?? ""].join(" ");
    return themeWords(shown, ownOf(r));
  });
  const catWords = sectors.map((cs) => cs.map((c) => ({ name: c, words: themeWords(c, none) })));
  const titleHits = (words: Map<string, string>) => titles.filter((t) => [...words.keys()].some((k) => t.has(k))).length;

  type Candidate = { label: string; basis: "keyword" | "category"; members: number[]; fromTitles: number; viaCategories: string[] };
  const cands: Candidate[] = [];

  const byCategory = new Map<string, { name: string; members: number[] }>();
  sectors.forEach((cs, i) => {
    for (const c of new Set(cs)) {
      const k = c.toLowerCase();
      const e = byCategory.get(k) ?? { name: c, members: [] };
      e.members.push(i);
      byCategory.set(k, e);
    }
  });
  for (const e of byCategory.values()) {
    if (e.members.length < MOVER_RULES.themeMinCategory || BROAD_CATEGORY.test(e.name)) continue;
    if (titleHits(themeWords(e.name, none)) < 2 && !categoryMovedWithLane(e.name, ctx)) continue;
    cands.push({ label: e.name, basis: "category", members: e.members, fromTitles: 0, viaCategories: [] });
  }

  const keys = new Map<string, string>();
  for (const t of titles) for (const [k, surface] of t) if (!keys.has(k)) keys.set(k, surface);
  for (const [k, surface] of keys) {
    const members: number[] = [];
    const via = new Set<string>();
    let fromTitles = 0;
    rows.forEach((_, i) => {
      if (titles[i].has(k)) {
        members.push(i);
        fromTitles++;
        return;
      }
      const cat = catWords[i].find((c) => c.words.has(k));
      if (cat) {
        members.push(i);
        via.add(cat.name);
      }
    });
    // A word in two titles may be chance ("Significant..."); it also needs a CoinGecko category named with it, or a third title.
    const inCategoryName = catWords.some((cs) => cs.some((c) => c.words.has(k)));
    if (members.length >= 2 && (fromTitles >= 3 || (fromTitles >= 2 && inCategoryName))) {
      const label = surface.length <= 4 && surface === surface.toUpperCase() ? surface : surface[0].toUpperCase() + surface.slice(1).toLowerCase();
      cands.push({ label, basis: "keyword", members, fromTitles, viaCategories: [...via] });
    }
  }
  if (!cands.length) return null;
  const rank = (c: Candidate) => (c.basis === "keyword" && c.fromTitles >= 2 ? 2 : c.basis === "category" ? 1 : 0);
  cands.sort((a, b) => b.members.length - a.members.length || rank(b) - rank(a) || b.fromTitles - a.fromTitles || a.label.localeCompare(b.label));
  const best = cands[0];
  const symbols = best.members.map((i) => rows[i].symbol).join(", ");
  const n = best.members.length;
  let detail: string;
  if (best.basis === "category") {
    detail = `${n} of the ${rows.length} ${noun} shown (${symbols}) are in CoinGecko's ${best.label} category.`;
  } else {
    const parts = [`${best.fromTitles} with \u201c${best.label.toLowerCase()}\u201d in a CoinGecko insight or headline title shown`];
    const viaCount = n - best.fromTitles;
    if (viaCount > 0) parts.push(`${viaCount} in a CoinGecko category named for it (${best.viaCategories.join(", ")})`);
    detail = `${n} of the ${rows.length} ${noun} shown (${symbols}): ${parts.join(", ")}.`;
  }
  // A category's own short form when it has one: "Decentralized Finance (DeFi)" reads "DeFi" (the detail keeps the full name).
  const short = best.basis === "category" ? /\(([^()]{2,8})\)\s*$/.exec(best.label)?.[1] : undefined;
  return {
    label: short ?? best.label,
    basis: best.basis,
    count: n,
    total: rows.length,
    ids: best.members.map((i) => rows[i].id),
    detail: `${detail} A count of what's shown here, not a cause.`,
  };
}

/* ---------- Lane presentation: the lane scale, one reason per card, the 7d chip ---------- */

/**
 * The lane scale (design-v4-refined 6.9): 0 to the lane's largest |24h
 * change|, rounded up to the next 10 below 100%, the next 50 below 500%,
 * otherwise the next 100. When #01 moved more than 3x #02 the scale is
 * log10(1 + |v|), so #02 to #06 never collapse at 0; the page captions it
 * "log scale" and says so in the label.
 */
export type LaneScale = { max: number; log: boolean };

export function laneScale(changes: (number | null | undefined)[]): LaneScale | null {
  const abs = changes.filter(finite).map((v) => Math.abs(v));
  if (!abs.length) return null;
  const sorted = [...abs].sort((a, b) => b - a);
  const top = sorted[0];
  if (!(top > 0)) return null;
  const step = top < 100 ? 10 : top < 500 ? 50 : 100;
  const max = Math.ceil(top / step) * step;
  return { max, log: sorted.length >= 2 && top > 3 * sorted[1] };
}

/** Where |v| sits on the scale, 0 to 100 (one decimal). */
export function scalePos(v: number, s: LaneScale): number {
  const a = Math.min(Math.abs(v), s.max);
  const p = s.log ? Math.log10(1 + a) / Math.log10(1 + s.max) : a / s.max;
  return Math.round(p * 1000) / 10;
}

/**
 * The scale's graduations as positions 0 to 100: quarters and every 5% of
 * the span on a linear scale; 0, each power of ten and the end (majors) and
 * 2 to 9 of each decade (minors) on a log scale.
 */
export function scaleTicks(s: LaneScale): { majors: number[]; minors: number[] } {
  if (!s.log) {
    const majors = [0, 25, 50, 75, 100];
    const minors: number[] = [];
    for (let p = 5; p < 100; p += 5) if (p % 25) minors.push(p);
    return { majors, minors };
  }
  const majors = [0];
  const minors: number[] = [];
  for (let d = 1; d <= s.max; d *= 10) {
    majors.push(scalePos(d, s));
    for (let m = 2; m <= 9 && m * d < s.max; m++) minors.push(scalePos(m * d, s));
  }
  if (majors[majors.length - 1] !== 100) majors.push(100);
  return { majors, minors };
}

/** "Top gainer +52.6%; others +10.1% to +43.1%; linear scale to 60%" (only figures the lane already shows). */
export function scaleLabel(noun: "gainer" | "loser", changes: (number | null | undefined)[], s: LaneScale): string {
  const [top, ...rest] = changes;
  const others = rest.filter(finite);
  const lo = others.length ? Math.min(...others.map((v) => Math.abs(v))) : null;
  const hi = others.length ? Math.max(...others.map((v) => Math.abs(v))) : null;
  const dir = noun === "gainer" ? 1 : -1;
  const parts = [finite(top) ? `Top ${noun} ${pctSigned(top)}` : `Top ${noun}`];
  if (lo != null && hi != null) parts.push(lo === hi ? `next ${pctSigned(dir * lo)}` : `others ${pctSigned(dir * lo)} to ${pctSigned(dir * hi)}`);
  parts.push(`${s.log ? "log" : "linear"} scale to ${scaleMaxLabel(s)}`);
  return parts.join("; ");
}

/** The scale's end label: a whole number ("60%", "1,400%"). */
export const scaleMaxLabel = (s: LaneScale) => `${s.max.toLocaleString("en-US")}%`;

/** The #01 lede's lead sentence, from its own figures only: "QRL is up 52.6% in 24 hours." Empty when the change didn't load. */
export function leadLine(coin: Pick<MoverCoin, "symbol" | "change24h">): string {
  const ch = coin.change24h;
  if (!finite(ch)) return "";
  if (Number(Math.abs(ch).toFixed(Math.abs(ch) >= 100 ? 0 : 1)) === 0) return `${coin.symbol} is little changed in 24 hours.`;
  return `${coin.symbol} is ${ch > 0 ? "up" : "down"} ${pctAbs(ch)} in 24 hours.`;
}

/** What a supporting fact is about, so a card that shows the same figure elsewhere can leave the sentence out. */
export type FactKind = "total" | "btc" | "turnover" | "week" | "other";

export function factKind(f: string): FactKind {
  if (/^Total crypto market cap [+−]?[\d,.]+% in the same 24h$/.test(f)) return "total";
  if (/^BTC [+−]?[\d,.]+% in the same 24h$/.test(f)) return "btc";
  if (/^Traded .+ in 24h$/.test(f)) return "turnover";
  if (/^(Still )?(up|down|Up|Down) [\d,.]+% over 7d$/.test(f)) return "week";
  return "other";
}

/** The 7-day change drawn by a line: last over first, from 12 points or more; null with fewer. */
export function weekChange(spark: number[], minPoints = 12): number | null {
  const v = spark.filter((x) => finite(x) && x > 0);
  if (v.length < minPoints) return null;
  return (v[v.length - 1] / v[0] - 1) * 100;
}

/** Day graduations under an hourly 7-day line: indices n - 1 - 24k, oldest first, only from 150 points. */
export function dayTicks(n: number): number[] {
  if (n < 150) return [];
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i -= 24) out.unshift(i);
  return out;
}

/**
 * One printed reason per card (design-v4-refined 6.9): a lane never prints
 * the same words twice. #01 prints its full reason, or the short form of a
 * market reason when the lane head carries BTC's move; #02 on print the
 * short form ("Moved with the market", with no BTC figure). When a card's
 * words would repeat words already printed in the lane, it prints its own
 * facts instead (worded as facts, never as a cause), and `standsFor` keeps
 * the reason for screen readers. With no unprinted fact left it keeps its
 * words.
 */
export type LaneLine = { text: string; facts: string[]; standsFor: string | null };

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const clauses = (s: string) => s.split(/;\s+/).map(norm);

export function laneLines(reasons: Pick<MoverReason, "source" | "text" | "brief" | "facts">[], opts: { btcInHead: boolean }): LaneLine[] {
  const seen = new Set<string>();
  const remember = (s: string) => {
    seen.add(norm(s));
    for (const c of clauses(s)) seen.add(c);
  };
  return reasons.map((r, i) => {
    const words = i === 0 ? (r.source === "market" && opts.btcInHead ? r.brief : r.text) : r.brief;
    if (i === 0 || !seen.has(norm(words))) {
      remember(words);
      // #01 prints its facts too; a later card never repeats one of them.
      if (i === 0) for (const f of r.facts) remember(f);
      return { text: words, facts: [], standsFor: null };
    }
    const own = r.facts.filter((f) => !seen.has(norm(f)));
    if (!own.length) return { text: words, facts: [], standsFor: null };
    for (const f of own) remember(f);
    return { text: own.map((f, k) => (k ? lowFirst(f) : f)).join("; "), facts: own, standsFor: words };
  });
}
