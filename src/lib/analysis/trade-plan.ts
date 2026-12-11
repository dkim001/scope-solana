import type { TokenReport } from "../report";
import { fmtPct, fmtUsd } from "../format";

/**
 * "Before you trade": the four things a trader checks before sizing a
 * position, computed from the report. Facts and levels only, never a buy or
 * sell call. Each item has a short Pro value and a one-line Simple note.
 */

export type PlanTone = "up" | "down" | "warn" | "neutral";

export type PlanItem = {
  id: "size" | "levels" | "flow" | "risk";
  label: string;
  /** Headline value, e.g. "$4.2K" */
  value: string;
  tone: PlanTone;
  /** Second line under the value, e.g. "before price moves 2%" */
  sub: string;
  /** Plain-English explanation for Simple mode */
  explain: string;
  /** Extra rows for the expanded view */
  rows?: { label: string; value: string; tone?: PlanTone }[];
};

export type KeyLevel = { price: number; kind: "support" | "resistance" | "breakeven"; label: string };

export type TradePlan = { items: PlanItem[]; levels: KeyLevel[] };

/** USD you can trade before price moves `pct` (0.02 = 2%), constant-product, across combined liquidity. */
export function sizeFor(liquidityUsd: number, pct: number, side: "buy" | "sell"): number | null {
  const q = liquidityUsd / 2;
  if (!(q > 0)) return null;
  return side === "buy" ? q * (Math.sqrt(1 + pct) - 1) : q * (1 / Math.sqrt(1 - pct) - 1);
}

export function buildTradePlan(r: TokenReport): TradePlan {
  const items: PlanItem[] = [];
  const price = r.priceUsd;
  const cap = (p: number) => (r.levelSupply ? `${fmtUsd(p * r.levelSupply)} ${r.levelLabel}` : fmtUsd(p, { precise: true }));

  // 1. Size
  const b2 = sizeFor(r.liquidityUsd, 0.02, "buy");
  const b5 = sizeFor(r.liquidityUsd, 0.05, "buy");
  const s2 = sizeFor(r.liquidityUsd, 0.02, "sell");
  const s5 = sizeFor(r.liquidityUsd, 0.05, "sell");
  items.push({
    id: "size",
    label: "Size",
    value: b2 != null ? fmtUsd(b2) : "n/a",
    tone: b2 == null ? "neutral" : b2 < 500 ? "down" : b2 < 2_500 ? "warn" : "neutral",
    sub: b2 != null ? "moves price about 2%" : "no liquidity data",
    explain:
      b2 == null
        ? "We couldn't read the pools, so we can't say how much you can trade without moving the price."
        : b2 < 500
          ? `Liquidity is very thin. Even a ${fmtUsd(b2)} order shifts the price 2%, and getting out costs the same.`
          : `Orders up to about ${fmtUsd(b2)} move the price 2% or less. Bigger orders pay more in slippage, on the way in and on the way out.`,
    rows: [
      { label: "Buy, 2% impact", value: b2 != null ? fmtUsd(b2) : "n/a" },
      { label: "Buy, 5% impact", value: b5 != null ? fmtUsd(b5) : "n/a" },
      { label: "Sell, 2% impact", value: s2 != null ? fmtUsd(s2) : "n/a" },
      { label: "Sell, 5% impact", value: s5 != null ? fmtUsd(s5) : "n/a" },
    ],
  });

  // 2. Levels: nearest support below and resistance above, from where volume
  // traded and where the largest holders break even.
  const levels: KeyLevel[] = [];
  if (price && r.profile) {
    if (r.profile.supportBelow) levels.push({ price: r.profile.supportBelow.mid, kind: "support", label: "Support" });
    if (r.profile.resistanceAbove) levels.push({ price: r.profile.resistanceAbove.mid, kind: "resistance", label: "Resistance" });
  }
  const be50 = r.holders && r.holders.confidence !== "low" ? r.holders.breakEven.find((b) => b.q === 0.5) : undefined;
  if (price && be50) levels.push({ price: be50.price, kind: "breakeven", label: "Holder break-even" });
  const below = price ? levels.filter((l) => l.price < price).sort((a, b) => b.price - a.price)[0] : undefined;
  const above = price ? levels.filter((l) => l.price > price).sort((a, b) => a.price - b.price)[0] : undefined;
  items.push({
    id: "levels",
    label: "Levels",
    value: below ? cap(below.price) : above ? cap(above.price) : "n/a",
    tone: "neutral",
    sub: below ? `heaviest buying below, ${fmtPct(((below.price - (price ?? 0)) / (price ?? 1)) * 100, { digits: 0 })}` : above ? "heaviest trading above" : "not enough trading history",
    explain:
      below && above
        ? `Buyers stepped in most around ${cap(below.price)} and sellers around ${cap(above.price)}. Prices often stall near levels where lots of volume traded.`
        : below
          ? `The nearest area where lots of buying happened is ${cap(below.price)}. If price falls through it, there's less support underneath.`
          : above
            ? `The nearest area where lots of volume traded is above today's price, at ${cap(above.price)}. Holders who bought there may sell to break even.`
            : "There isn't enough trading history to find levels yet.",
    rows: [
      ...(above ? [{ label: "Resistance", value: cap(above.price), tone: "down" as const }] : []),
      ...(below ? [{ label: "Support", value: cap(below.price), tone: "up" as const }] : []),
      ...(be50 ? [{ label: "Top holders break even", value: cap(be50.price) }] : []),
    ],
  });

  // 3. Flow: who moved size in the covered window.
  const dev = r.info?.developerAddress ?? null;
  const top = new Set((r.topHolders ?? []).map((h) => h.address));
  let devNet = 0;
  let topNet = 0;
  let allNet = 0;
  for (const t of r.whaleTrades) {
    const signed = t.kind === "buy" ? t.usd : -t.usd;
    allNet += signed;
    if (dev && t.wallet === dev) devNet += signed;
    else if (top.has(t.wallet)) topNet += signed;
  }
  const covered = r.coverage.whaleFrom != null && r.coverage.whaleTo != null;
  const hours = covered ? Math.max(1, Math.round(((r.coverage.whaleTo as number) - (r.coverage.whaleFrom as number)) / 3600)) : 0;
  const window = hours >= 20 ? "24h" : `${hours}h`;
  const flowHead = !covered
    ? { value: "n/a", tone: "neutral" as PlanTone, sub: "trade data unavailable" }
    : devNet < 0
      ? { value: `Dev ${fmtUsd(devNet)}`, tone: "down" as PlanTone, sub: `developer sold, ${window}` }
      : topNet < -1
        ? { value: fmtUsd(topNet), tone: "down" as PlanTone, sub: `top holders net sold, ${window}` }
        : r.whaleTrades.length
          ? { value: `${allNet >= 0 ? "+" : ""}${fmtUsd(allNet)}`, tone: (allNet >= 0 ? "up" : "down") as PlanTone, sub: `large wallets net, ${window}` }
          : { value: "Quiet", tone: "neutral" as PlanTone, sub: `no trades over ${fmtUsd(r.whaleMinUsd)}, ${window}` };
  items.push({
    id: "flow",
    label: "Flow",
    ...flowHead,
    explain: !covered
      ? "Large-trade data didn't load, so we can't say who's been buying or selling."
      : devNet < 0
        ? "The wallet that created this token has been selling. That's the most-watched exit signal on small tokens."
        : topNet < -1
          ? "Some of the biggest holders sold more than they bought. When large holders exit, smaller buyers usually absorb the drop."
          : r.whaleTrades.length
            ? allNet >= 0
              ? "Large wallets bought more than they sold in this window."
              : "Large wallets sold more than they bought in this window."
            : "No large trades in this window, so recent moves came from smaller wallets.",
    rows: covered
      ? [
          { label: "Developer wallet", value: dev ? (devNet ? fmtUsd(devNet) : "No trades") : "Unknown", tone: devNet < 0 ? "down" : devNet > 0 ? "up" : undefined },
          { label: "Top 40 holders", value: r.topHolders ? (topNet ? fmtUsd(topNet) : "No trades") : "Needs Analyst key", tone: topNet < 0 ? "down" : topNet > 0 ? "up" : undefined },
          { label: `All trades over ${fmtUsd(r.whaleMinUsd)}`, value: r.whaleTrades.length ? fmtUsd(allNet) : "None", tone: allNet < 0 ? "down" : allNet > 0 ? "up" : undefined },
        ]
      : undefined,
  });

  // 4. Risk: the single most important flag.
  const danger = r.risk.checks.find((c) => c.level === "danger");
  const caution = r.risk.checks.find((c) => c.level === "caution");
  const worst = danger ?? caution;
  items.push({
    id: "risk",
    label: "Risk",
    value: danger ? `${r.risk.dangers} red flag${r.risk.dangers === 1 ? "" : "s"}` : caution ? `${r.risk.cautions} to watch` : "Clean",
    tone: danger ? "down" : caution ? "warn" : "up",
    sub: worst ? worst.label : "contract, holders, liquidity",
    explain: worst ? worst.verdict : "Nothing in the contract, holder spread or liquidity stood out in the checks we could run.",
  });

  return { items, levels };
}
