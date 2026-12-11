import type { TokenReport } from "../report";
import type { Catalyst } from "../types";
import type { RiskCheck } from "../analysis/risk";
import { fmtPct, fmtUsd } from "../format";
import { agreesWith, isPriceMove, nearbyEvents } from "../analysis/catalysts";

/**
 * The share card's one headline: the most share-worthy fact in the report,
 * picked by fixed rules so the card never says more than the data supports.
 *
 * Priority:
 *  1. The developer wallet sold in the last 24h (and sold more than it bought).
 *     Tied to a price drop when the sell came up to 6h before it or during it.
 *  2. Exit check: the largest wallets (the 10, or as many as the concentration
 *     figure sums) selling at once would cut the price by more than 50%.
 *  3. The biggest price move of the last 24h, with the same-direction event that lined up with it.
 *  4. The same move when the move was checked and nothing onchain lined up with it.
 *     A move the trade data doesn't cover is stated without a cause.
 *  5. Risk: the first red flag, or the risk headline when enough checks came back.
 *  6. The first sentence of the Read, then a plain "not enough data" line.
 *
 * Rules 3 and 4 use the same matching as the Read's "why" sentence (largest
 * |move| in the last day, events from 2h before the move began to its end,
 * snapshot and market events excluded, same-direction events first), so the
 * card and the page never disagree.
 */

export type HeadlineTone = "up" | "down" | "warn" | "strong";
export type HeadlinePart = string | { t: string; tone?: HeadlineTone };
export type HeadlineKind = "dev_sell" | "exit" | "explained_move" | "unexplained_move" | "move" | "risk" | "read" | "basic";
export type Headline = { kind: HeadlineKind; parts: HeadlinePart[]; text: string };

export type HeadlineInput = Pick<
  TokenReport,
  "symbol" | "name" | "generatedAt" | "catalysts" | "exit" | "risk" | "read" | "info"
>;

const HOUR = 3600;
const DAY = 24 * HOUR;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const pct0 = (v: number) => fmtPct(Math.abs(v), { signed: false, digits: 0 });
const partText = (p: HeadlinePart) => (typeof p === "string" ? p : p.t);
const sum = (cs: Catalyst[]) => cs.reduce((s, c) => s + (c.usd ?? 0), 0);
/** "$18K" rather than "$18.0K" in prose. */
const usdShort = (v: number) => fmtUsd(v).replace(/\.0(?=[KMB]$)/, "");

/** Episode start (first candle open). `time` is the peak-volume candle. */
const moveStart = (m: Catalyst) => {
  if (m.startTime != null) return Math.min(m.startTime, m.time);
  const t = Number(m.id.replace(/^move-/, ""));
  return Number.isFinite(t) && t > 0 ? Math.min(t, m.time) : m.time;
};

const hoursText = (h: number) => (h === 1 ? "an hour" : `${h < 10 ? WORDS[h] : h} hours`);

function moveSpan(m: Catalyst): string {
  const h = Number(/in (\d+)h$/.exec(m.label)?.[1]);
  return Number.isFinite(h) && h > 0 ? ` in ${hoursText(h)}` : "";
}

function causeClause(c: Catalyst): HeadlinePart[] {
  const usd = c.usd != null && c.usd > 0 ? usdShort(c.usd) : null;
  const rank = /#(\d+)/.exec(c.label)?.[1];
  const fallback: HeadlinePart[] = ["alongside ", { t: lowerFirst(c.title), tone: "strong" }];
  switch (c.kind) {
    case "dev_sell":
      return usd ? ["as ", { t: `the developer wallet sold ${usd}`, tone: "down" }] : fallback;
    case "dev_buy":
      return usd ? ["as ", { t: `the developer wallet bought ${usd}`, tone: "up" }] : fallback;
    case "top_holder_sell":
      return usd && rank ? ["as ", { t: `top holder #${rank} sold ${usd}`, tone: "down" }] : fallback;
    case "top_holder_buy":
      return usd && rank ? ["as ", { t: `top holder #${rank} bought ${usd}`, tone: "up" }] : fallback;
    case "whale_sell":
      return usd ? ["as ", { t: `one wallet sold ${usd}`, tone: "down" }] : fallback;
    case "whale_buy":
      return usd ? ["as ", { t: `one wallet bought ${usd}`, tone: "up" }] : fallback;
    case "liquidity_remove":
      return usd ? ["as ", { t: `${usd} of liquidity was pulled`, tone: "down" }] : fallback;
    case "liquidity_add":
      return usd ? ["as ", { t: `${usd} of liquidity was added`, tone: "up" }] : fallback;
    case "new_pool":
      return ["as ", { t: `a ${lowerFirst(c.label)} opened`, tone: "strong" }];
    case "launch":
      if (c.id.startsWith("grad-")) return ["as ", { t: "it graduated from its launchpad", tone: "strong" }];
      return ["as ", { t: `it ${lowerFirst(c.label)}`, tone: "strong" }];
    case "trending":
      return rank ? ["while ", { t: `it trended at #${rank} on GeckoTerminal`, tone: "strong" }] : fallback;
    case "holder_surge":
      return ["as ", { t: `it ${lowerFirst(c.title)}`, tone: "up" }];
    case "holder_drop":
      return ["as ", { t: `it ${lowerFirst(c.title)}`, tone: "down" }];
    default:
      return fallback;
  }
}

function devSellHeadline(r: HeadlineInput, recent: Catalyst[], moves: Catalyst[]): HeadlinePart[] | null {
  const sells = recent.filter((c) => c.kind === "dev_sell");
  const sold = sum(sells);
  const bought = sum(recent.filter((c) => c.kind === "dev_buy"));
  if (!sells.length || !(sold > 0) || sold < bought) return null;

  // Tie the sells to the largest drop that began within 6h after a sell, or that a sell landed inside.
  const drops = moves.filter((m) => m.kind === "breakdown").sort((a, b) => Math.abs(b.move ?? 0) - Math.abs(a.move ?? 0));
  for (const d of drops) {
    const start = moveStart(d);
    const end = d.endTime ?? d.time + HOUR;
    const related = sells.filter((s) => s.time >= start - 6 * HOUR && s.time <= end);
    if (!related.length) continue;
    const usd = usdShort(sum(related));
    const drop = { t: `${pct0(d.move ?? 0)} drop`, tone: "down" as const };
    const before = related.filter((s) => s.time < start);
    if (before.length) {
      const gap = start - Math.max(...before.map((s) => s.time));
      const h = Math.round(gap / HOUR);
      const when = h < 1 ? "minutes" : hoursText(h);
      return ["The developer wallet ", { t: `sold ${usd}`, tone: "down" }, ` ${when} before the `, drop, "."];
    }
    return ["The developer wallet ", { t: `sold ${usd}`, tone: "down" }, " during the ", drop, "."];
  }

  const hold = r.info?.developerHoldingPct;
  const tail: HeadlinePart[] =
    hold != null && hold >= 0.1
      ? [", and still holds ", { t: `${fmtPct(hold, { signed: false, digits: 1 })} of supply`, tone: "strong" }]
      : [];
  return ["The developer wallet ", { t: `sold ${usdShort(sold)}`, tone: "down" }, " in the last 24 hours", ...tail, "."];
}

function exitHeadline(r: HeadlineInput): HeadlinePart[] | null {
  const drop = r.exit.top10Drop;
  if (drop == null || !(drop > 50)) return null;
  const held = r.exit.top10Pct;
  const share = held != null && held > 0 ? ` (${fmtPct(held, { signed: false, digits: held >= 10 ? 0 : 1 })} of supply)` : "";
  // Name the same set the risk row sums: "the 8 largest wallets" when only 8 were visible.
  const n = r.exit.count ?? 10;
  const who = n === 1 ? "the largest wallet" : `the ${n} largest wallets`;
  // A modelled drop that rounds to 100% would read as exact; past 99% say "more than 99%" instead.
  if (drop >= 99.5) return [`If ${who}${share} sold at once, the price would fall `, { t: "more than 99%", tone: "down" }, "."];
  return [`If ${who}${share} sold at once, the price would fall about `, { t: pct0(drop), tone: "down" }, "."];
}

function moveHeadline(r: HeadlineInput, sym: string, moves: Catalyst[]): { kind: HeadlineKind; parts: HeadlinePart[] } | null {
  const big = [...moves].sort((a, b) => Math.abs(b.move ?? 0) - Math.abs(a.move ?? 0))[0];
  if (!big) return null;
  const up = (big.move ?? 0) > 0;
  const lead: HeadlinePart[] = [`${sym} `, { t: `${up ? "jumped" : "fell"} ${pct0(big.move ?? 0)}`, tone: up ? "up" : "down" }, moveSpan(big)];
  const agreeing = nearbyEvents(big, r.catalysts).filter((c) => agreesWith(c, up));
  if (agreeing.length) return { kind: "explained_move", parts: [...lead, ", ", ...causeClause(agreeing[0]), "."] };
  // Only claim "no onchain cause" for a move the trade data covered (the detector set the flag).
  if (big.unexplained) return { kind: "unexplained_move", parts: [...lead, ", and ", { t: "no onchain cause shows up", tone: "warn" }, "."] };
  return { kind: "move", parts: [...lead, "."] };
}

/** First sentence of a risk verdict, lowercased to sit after a lead-in, without the final period. */
const verdictClause = (v: string) => lowerFirst((v.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? v).replace(/[.!?]$/, ""));

/** risk.ts flags the largest wallets on their own above this share of supply (and as danger above 40). */
const WALLETS_FLAG_PCT = 20;

/**
 * The clause that states why a check was flagged. Usually the verdict's first
 * sentence. The one exception is the concentration row flagged only because
 * the largest wallets plus the accounts Scope couldn't identify pass the line:
 * its first sentence names a small, harmless-looking share, so the clause adds
 * the unidentified share that actually raised the flag.
 */
function checkClause(c: RiskCheck, r: HeadlineInput): string {
  const conc = r.risk.concentration;
  const unid = conc?.unidentifiedPct ?? 0;
  if (c.id !== "concentration" || c.level !== "caution" || !conc || conc.basis === "distribution" || !(unid > 0) || conc.pct > WALLETS_FLAG_PCT) {
    return verdictClause(c.verdict);
  }
  const n = conc.count;
  const who = n === 1 ? "the largest wallet holds" : `the ${n} largest wallets hold`;
  const held = fmtPct(conc.pct, { signed: false, digits: 0 });
  const other = fmtPct(unid, { signed: false, digits: unid < 1 ? 1 : 0 });
  return `${who} ${held} of supply, and another ${other} sits in accounts Scope couldn't identify`;
}

function riskHeadline(r: HeadlineInput): HeadlinePart[] | null {
  const danger = r.risk.checks.find((c) => c.level === "danger");
  // The label carries the color; a long verdict in amber reads as a wall.
  if (danger) return [{ t: "Biggest risk:", tone: "warn" }, ` ${checkClause(danger, r)}.`];
  // "No red flags" is only a claim worth making when the contract and most other checks actually came back.
  const known = r.risk.checks.filter((c) => c.level !== "unknown");
  const contractKnown = ["mint", "freeze"].every((id) => known.some((c) => c.id === id));
  if (!contractKnown || known.length < 3) return null;
  const caution = known.find((c) => c.level === "caution");
  if (caution) return ["No red flags. ", { t: "Worth watching:", tone: "warn" }, ` ${checkClause(caution, r)}.`];
  return [r.risk.headline];
}

function readHeadline(r: HeadlineInput): HeadlinePart[] | null {
  const first = r.read[0];
  if (!first?.parts.length) return null;
  return first.parts.map((p) => (typeof p === "string" ? p : { t: p.t, tone: p.tone }));
}

/** `large` (lib/share/large-cap) skips rule 2: a modelled exit drop from Solana pool liquidity misleads for a large cap. */
export function pickHeadline(r: HeadlineInput, opts: { large?: boolean } = {}): Headline {
  const sym = r.symbol || r.name || "This token";
  const recent = r.catalysts.filter((c) => c.time >= r.generatedAt - DAY);
  const moves = recent.filter(isPriceMove);

  const pick = (kind: HeadlineKind, parts: HeadlinePart[]): Headline => ({
    kind,
    parts,
    text: parts.map(partText).join("").replace(/\s+/g, " ").trim(),
  });

  const dev = devSellHeadline(r, recent, moves);
  if (dev) return pick("dev_sell", dev);
  const exit = opts.large ? null : exitHeadline(r);
  if (exit) return pick("exit", exit);
  const move = moveHeadline(r, sym, moves);
  if (move) return pick(move.kind, move.parts);
  const risk = riskHeadline(r);
  if (risk) return pick("risk", risk);
  const read = readHeadline(r);
  if (read) return pick("read", read);
  return pick("basic", [`Not enough onchain data yet to say why ${r.symbol || r.name || "this token"} moved.`]);
}

/**
 * The headline rules one by one, for surfaces that rank them their own way
 * (the token rail's key read puts a red flag ahead of a move). Each is null
 * when its rule doesn't fire; the wording is exactly the share card's.
 */
export function headlineCandidates(r: HeadlineInput): {
  devSell: Headline | null;
  exit: Headline | null;
  move: Headline | null;
  risk: Headline | null;
} {
  const sym = r.symbol || r.name || "This token";
  const recent = r.catalysts.filter((c) => c.time >= r.generatedAt - DAY);
  const moves = recent.filter(isPriceMove);
  const make = (kind: HeadlineKind, parts: HeadlinePart[] | null): Headline | null =>
    parts ? { kind, parts, text: parts.map(partText).join("").replace(/\s+/g, " ").trim() } : null;
  const move = moveHeadline(r, sym, moves);
  return {
    devSell: make("dev_sell", devSellHeadline(r, recent, moves)),
    exit: make("exit", exitHeadline(r)),
    move: move ? make(move.kind, move.parts) : null,
    risk: make("risk", riskHeadline(r)),
  };
}
