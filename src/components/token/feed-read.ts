import type { ReadPart, ReadSentence } from "@/lib/analysis/read";
import { isSolPegged, isWrapper } from "@/lib/ranges";

/**
 * The Read as the page prints it (Summary, and anything else that quotes the
 * Read). Pure, so server code (the share card and post) can use it too.
 *
 * - SOL itself (wrapped SOL): the market step compares SOL with SOL, so it's
 *   dropped. A wrapper's supply is the wrapped amount, so a cap built on it
 *   (wSOL: about $0.9B, while SOL's market cap is about 40x that) is not the
 *   coin's market cap: the lede loses its cap clause, and a reading whose
 *   figure is such a cap is dropped.
 * - Everywhere: "so most of this is the market, not the token" states a cause
 *   as fact. It's a reading of two numbers, so it's worded as one ("which
 *   points to the market rather than the token").
 */

type Token = { address: string; info?: { coingeckoId?: string | null } | null };

const isCap = (p: ReadPart) => typeof p !== "string" && /\b(market cap|FDV)$/.test(p.t);
const capFigure = (s: ReadSentence) => s.parts.some((p) => typeof p !== "string" && /\b(market cap|FDV)\b/.test(p.t));

/** The lede without its cap clause: ", to $915M market cap" / " at ..." / ", at ..." go, the full stop stays. */
function withoutCap(s: ReadSentence): ReadSentence | null {
  const i = s.parts.findIndex(isCap);
  if (i < 0) return s;
  const before = s.parts[i - 1];
  if (typeof before === "string" && /^(, to |, at | at )$/.test(before)) {
    return { ...s, parts: [...s.parts.slice(0, i - 1), ...s.parts.slice(i + 1)] };
  }
  // "SOL trades at $915M market cap." has nothing left to say without the cap.
  return null;
}

/** "SOL moved −6.3% over the same day, which points to the market rather than the token." */
function asReading(s: ReadSentence): ReadSentence {
  const verdict = s.parts.findIndex((p) => typeof p !== "string" && p.t === "most of this is the market");
  if (s.kind !== "market" || verdict < 0) return s;
  const parts: ReadPart[] = s.parts.slice(0, verdict).map((p) => (typeof p === "string" ? p.replace(/, so $/, ", which ") : p));
  return { ...s, parts: [...parts, { t: "points to the market", tone: "strong" }, " rather than the token."] };
}

export function readForPage(read: ReadSentence[], r: Token): ReadSentence[] {
  const coin = r.info?.coingeckoId ?? null;
  const self = isSolPegged(r.address, coin);
  const wrapped = isWrapper(r.address, coin);
  const out: ReadSentence[] = [];
  for (const s of read) {
    if (self && s.kind === "market") continue;
    if (wrapped && s.kind === "what") {
      const lede = withoutCap(s);
      if (lede) out.push(lede);
      continue;
    }
    if (wrapped && capFigure(s)) continue;
    out.push(asReading(s));
  }
  return out;
}
