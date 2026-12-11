import { sellImpactPct } from "@/lib/analysis/risk";
import type { TokenReport } from "@/lib/report";

/**
 * Section relevance for the token rail (v5.1). The large-cap rule lives in
 * lib/share/large-cap (the share card and post use it too).
 */

export type RailKey = "perf" | "flow" | "kols" | "perps" | "safety" | "tokenomics" | "holders" | "sell";

/** Trades or traders in the main pool over 24 hours as [buy side, sell side, noun pair]; null when too few to read. */
export function flowSides(r: TokenReport): { buy: number; sell: number; traders: boolean } | null {
  const t = r.mainPool?.txns.h24;
  if (!t) return null;
  const traders = t.buyers != null && t.sellers != null && t.buyers + t.sellers >= 20;
  const buy = traders ? (t.buyers as number) : t.buys;
  const sell = traders ? (t.sellers as number) : t.sells;
  if (!(buy + sell >= 20)) return null;
  return { buy, sell, traders };
}

/**
 * How much each rail section matters for this token right now (higher comes
 * first). Fixed rules, so the order is explainable: a flagged check lifts
 * Safety to the top, a lopsided day lifts Flow, a thin pool lifts Sell size,
 * a low circulating share lifts Tokenomics. Sections under QUIET fold to one
 * line.
 */
export function railScores(r: TokenReport, large: boolean): Record<RailKey, number> {
  const dangers = r.risk.dangers;
  const cautions = r.risk.cautions;
  const sides = flowSides(r);
  const lopsided = sides ? Math.max(sides.buy, sides.sell) / Math.max(1, Math.min(sides.buy, sides.sell)) >= 1.5 : false;
  const conc = r.risk.checks.find((c) => c.id === "concentration")?.level;
  const fdv = r.market?.fdvUsd ?? null;
  const circ = !r.mcIsFdv && fdv && r.marketCap ? r.marketCap / fdv : null;
  const impact10k = r.liquidityUsd > 0 && !r.liquidityUnconfirmed ? sellImpactPct(10_000, r.liquidityUsd) : null;
  return {
    safety: dangers > 0 ? 90 : cautions > 0 ? 64 : 24,
    holders: conc === "danger" ? 80 : conc === "caution" ? 56 : 38,
    flow: !r.mainPool ? 0 : lopsided ? 76 : large ? 56 : 62,
    perf: large ? 70 : 50,
    perps: 52,
    kols: large ? 34 : 46,
    tokenomics: circ != null && circ < 0.5 ? 58 : 20,
    sell: impact10k == null ? 0 : impact10k > 5 ? 72 : impact10k > 1 ? 48 : 26,
  };
}

/** Sections scored at or under this fold to their header line. */
export const QUIET = 26;
