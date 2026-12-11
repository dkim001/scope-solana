import type { Catalyst } from "../types";
import type { RiskSnapshot } from "./risk";
import type { HolderAnalysis } from "./holders";
import { profileSpan, type VolumeProfile } from "./volume-profile";
import { agreesWith, isPriceMove, nearbyEvents, noCauseText, type TradeCoverage } from "./catalysts";
import { fmtPct, fmtUsd } from "../format";

/**
 * "The Read": a short paragraph that says what happened and why, built from
 * rules over the detected catalysts. No language model writes it, so every
 * clause traces back to a number or a transaction.
 */

export type ReadPart = string | { t: string; tone?: "up" | "down" | "warn" | "strong"; ref?: string };
export type ReadSentence = { parts: ReadPart[]; refs: string[]; kind: "what" | "why" | "market" | "flow" | "watch" };

export type ReadInputs = {
  /** Ticker; null when no name is known, so sentences say "This token" / "this token" */
  symbol: string | null;
  change24h: number | null;
  /** Hours change24h really covers. Under 24 when the main pool is younger than a day. */
  changeWindowHours?: number;
  marketCap: number | null;
  /** True when marketCap is an FDV (no verified circulating supply) */
  mcIsFdv?: boolean;
  /** Current USD price. Break-even levels are compared as prices, never as caps. */
  price?: number | null;
  /** Multiply a USD price by this for the cap level shown ("market cap" or "FDV") */
  levelSupply?: number | null;
  levelLabel?: "MC" | "FDV";
  /** Total supply. Only used, as an FDV basis, when levelSupply is not given. */
  supply?: number | null;
  catalysts: Catalyst[];
  sol24h: number | null;
  /** The main pool's unique buyers and sellers over its h24 window */
  buyers24h: number | null;
  sellers24h: number | null;
  /** Hours buyers24h and sellers24h really cover: 24, or the main pool's age when it is younger than a day */
  flowWindowHours?: number;
  risk: RiskSnapshot;
  holders: HolderAnalysis | null;
  profile: VolumeProfile | null;
  /** Number of hourly candles loaded */
  candleCount?: number;
  /** True when the candle fetch failed (as opposed to the token having no history yet) */
  candlesFailed?: boolean;
  /** @deprecated use candleCount */
  hasCandles?: boolean;
  /** What the trade and liquidity data cover; drives what "no cause" can claim */
  coverage?: TradeCoverage | null;
  whaleMinUsd?: number;
  /**
   * Net USD (buys minus sells) across every large trade between
   * coverage.whaleFrom and coverage.whaleTo, the same figure the Whale flow
   * module shows. The sentence names that span (up to 7 days on the Analyst plan).
   */
  whaleNetUsd?: number | null;
  /** Distinct wallets behind whaleNetUsd */
  whaleNetWallets?: number | null;
  now: number;
};

const utcHour = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC";

function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

const hoursAgo = (h: number) => (h < 1 ? "under an hour ago" : `${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"} ago`);

/** "across the day's biggest trades", "across the biggest trades of the last 7 days": the span large trades were read for. */
function tradeSpanText(hours: number): string {
  if (hours >= 23 && hours <= 25) return "across the day's biggest trades";
  if (hours >= 47) {
    const days = Math.round(hours / 24);
    return `across the biggest trades of the last ${days} days`;
  }
  const h = Math.max(1, Math.round(hours));
  return `across the biggest trades of the last ${h} hour${h === 1 ? "" : "s"}`;
}

export function buildRead(i: ReadInputs): ReadSentence[] {
  const out: ReadSentence[] = [];
  // Sentence-initial and mid-sentence forms, so an unknown name never reads "specific to This token".
  const sym = i.symbol || "This token";
  const symMid = i.symbol || "this token";
  const ch = i.change24h;
  const mc = i.marketCap;
  const dayAgo = i.now - 24 * 3600;
  const recent = i.catalysts.filter((c) => c.time >= dayAgo);
  const win = i.changeWindowHours ?? 24;
  const fullDay = win >= 24;
  const capText = mc != null ? `${fmtUsd(mc)} ${i.mcIsFdv ? "FDV" : "market cap"}` : null;
  const level = i.levelSupply !== undefined ? { supply: i.levelSupply, word: i.levelLabel === "FDV" ? "FDV" : "market cap" } : { supply: i.supply ?? null, word: "FDV" };

  // 1. What happened
  if (ch == null) {
    if (capText) out.push({ kind: "what", refs: [], parts: [`${sym} trades at `, { t: capText, tone: "strong" }, "."] });
  } else if (Math.abs(ch) < 2) {
    out.push({
      kind: "what",
      refs: [],
      parts: fullDay
        ? [`${sym} is roughly flat over 24 hours`, ...(capText ? [" at ", { t: capText, tone: "strong" as const }] : []), "."]
        : [`${sym} is roughly flat since its main pool opened ${hoursAgo(win)}`, ...(capText ? [", at ", { t: capText, tone: "strong" as const }] : []), "."],
    });
  } else {
    out.push({
      kind: "what",
      refs: [],
      parts: [
        `${sym} is `,
        { t: `${ch > 0 ? "up" : "down"} ${fmtPct(Math.abs(ch), { signed: false, digits: Math.abs(ch) >= 10 ? 0 : 1 })}`, tone: ch > 0 ? "up" : "down" },
        fullDay ? " in 24 hours" : ` since its main pool opened ${hoursAgo(win)}`,
        ...(capText ? [", to ", { t: capText, tone: "strong" as const }] : []),
        ".",
      ],
    });
  }

  // 2. Why: the biggest move in the last day, and what sits next to it
  const moves = recent.filter(isPriceMove).sort((a, b) => Math.abs(b.move ?? 0) - Math.abs(a.move ?? 0));
  const big = moves[0];
  if (big) {
    const up = (big.move ?? 0) > 0;
    const near = nearbyEvents(big, i.catalysts);
    const agreeing = near.filter((c) => agreesWith(c, up));
    const leg = `${fmtPct(big.move ?? 0, { digits: 0 })} around ${utcHour(big.time)}`;
    const legPart = { t: leg, tone: up ? ("up" as const) : ("down" as const), ref: big.id };
    if (agreeing.length) {
      const c = agreeing[0];
      const others = near.length - 1;
      const extra = others > 0 ? `, alongside ${others} other event${others > 1 ? "s" : ""}` : "";
      out.push({
        kind: "why",
        refs: [big.id, ...near.map((x) => x.id)],
        parts: ["The biggest leg, ", legPart, ", lined up with ", { t: lowerFirst(c.title), tone: "strong", ref: c.id }, `${extra}.`],
      });
    } else if (big.unexplained && i.coverage) {
      const { checked, unchecked } = noCauseText(up, i.coverage, i.whaleMinUsd ?? 0);
      const against = near[0];
      out.push({
        kind: "why",
        refs: [big.id, ...(against ? [against.id] : [])],
        parts: [
          "The biggest leg, ",
          legPart,
          ", has ",
          { t: "no onchain cause we can see", tone: "warn" },
          unchecked ? `. ${checked}, but ${unchecked} weren't checked.` : `. ${checked}, so look at socials around that time.`,
          ...(against
            ? [
                near.length === 1 ? " The only nearby event went the other way: " : ` All ${near.length} nearby events went the other way, led by `,
                { t: lowerFirst(against.title), tone: "strong" as const, ref: against.id },
                ".",
              ]
            : []),
        ],
      });
    } else if (near.length) {
      const c = near[0];
      out.push({
        kind: "why",
        refs: [big.id, ...near.map((x) => x.id)],
        parts: ["The biggest leg, ", legPart, ", came alongside an event that went the other way: ", { t: lowerFirst(c.title), tone: "strong", ref: c.id }, "."],
      });
    } else {
      const reason =
        i.coverage?.whaleFrom != null
          ? "Large-trade data doesn't cover that time, so we can't say what drove it."
          : "Large trades didn't load, so we can't say what drove it.";
      out.push({ kind: "why", refs: [big.id], parts: ["The biggest leg was ", legPart, `. ${reason}`] });
    }
  } else {
    const top = [...recent].filter((c) => c.family !== "market").sort((a, b) => b.weight - a.weight)[0];
    const bigDay = ch != null && Math.abs(ch) >= 15;
    const n = i.candleCount ?? (i.hasCandles ? 12 : 0);
    // Only describe the shape of the day when the candles can show it.
    let shape: string | null;
    if (n === 0) {
      shape = bigDay
        ? i.candlesFailed
          ? "Price history didn't load, so we can't pin down when the move happened."
          : "There's no hourly price history yet, so we can't pin down when the move happened."
        : null;
    } else if (n < 12) {
      shape = bigDay ? `Only ${n} hour${n === 1 ? "" : "s"} of price history so far, too little to time the move.` : null;
    } else {
      shape = bigDay
        ? "The move built steadily rather than in one sharp jump."
        : win >= 23.5
          ? "No sharp moves in the last 24 hours."
          : "No sharp moves since the pool opened.";
    }
    if (top) {
      out.push({
        kind: "why",
        refs: [top.id],
        parts: [shape ? `${shape} ` : "", "The most notable event: ", { t: lowerFirst(top.title), tone: "strong", ref: top.id }, "."],
      });
    } else if (shape) {
      out.push({ kind: "why", refs: [], parts: [shape] });
    }
  }

  // 3. Market context: token or SOL? Only when both figures cover the same day.
  if (ch != null && fullDay && i.sol24h != null && Math.abs(ch) >= 2) {
    const s = i.sol24h;
    const same = Math.sign(s) === Math.sign(ch);
    if (Math.abs(s) < 1.5) {
      out.push({ kind: "market", refs: [], parts: [`SOL was flat (${fmtPct(s, { digits: 1 })}), so this move is specific to ${symMid}.`] });
    } else if (same && Math.abs(ch) <= Math.abs(s) * 1.5) {
      out.push({
        kind: "market",
        refs: [],
        parts: ["SOL moved ", { t: fmtPct(s, { digits: 1 }), tone: s > 0 ? "up" : "down" }, " over the same day, so ", { t: "most of this is the market", tone: "strong" }, ", not the token."],
      });
    } else if (same) {
      out.push({
        kind: "market",
        refs: [],
        parts: ["SOL moved ", { t: fmtPct(s, { digits: 1 }), tone: s > 0 ? "up" : "down" }, ` too, which explains only part of it. ${sym} moved about ${Math.round(Math.abs(ch / s))}x as much.`],
      });
    } else {
      out.push({
        kind: "market",
        refs: [],
        parts: [`${sym} moved against SOL (`, { t: fmtPct(s, { digits: 1 }), tone: s > 0 ? "up" : "down" }, "), so this is about the token itself."],
      });
    }
  }

  // 4. Flow: who was buying and selling
  const wallets = (cs: Catalyst[]) => new Set(cs.map((c) => c.wallet ?? c.id)).size;
  const cov = i.coverage;
  const span = cov?.whaleFrom != null && cov.whaleTo != null ? { from: cov.whaleFrom, to: cov.whaleTo } : null;
  const dev = recent.filter((c) => c.kind === "dev_sell" || c.kind === "dev_buy");
  const holderSells = recent.filter((c) => c.kind === "top_holder_sell");
  if (dev.length) {
    const sold = dev.filter((c) => c.kind === "dev_sell").reduce((s, c) => s + (c.usd ?? 0), 0);
    const bought = dev.filter((c) => c.kind === "dev_buy").reduce((s, c) => s + (c.usd ?? 0), 0);
    out.push({
      kind: "flow",
      refs: dev.map((c) => c.id),
      parts: sold >= bought
        ? ["The developer wallet ", { t: `sold ${fmtUsd(sold)}`, tone: "down", ref: dev[0].id }, " in the last day."]
        : ["The developer wallet ", { t: `bought ${fmtUsd(bought)}`, tone: "up", ref: dev[0].id }, " in the last day."],
    });
  } else if (holderSells.length) {
    const usd = holderSells.reduce((s, c) => s + (c.usd ?? 0), 0);
    const n = wallets(holderSells);
    out.push({
      kind: "flow",
      refs: holderSells.map((c) => c.id),
      parts:
        n === 1
          ? [{ t: "One of the largest holders", tone: "strong", ref: holderSells[0].id }, " sold ", { t: fmtUsd(usd), tone: "down" }, " in the last day."]
          : [{ t: `${n} of the largest holders`, tone: "strong", ref: holderSells[0].id }, " sold a combined ", { t: fmtUsd(usd), tone: "down" }, " in the last day."],
    });
  } else {
    const isWhale = (c: Catalyst) => c.kind === "whale_buy" || c.kind === "whale_sell" || c.kind === "top_holder_buy";
    // The net covers every large trade in the window read (the Whale flow module's
    // figure), so the sentence names that window. Without it, fall back to the
    // last day's whale events and the part of the day the trades cover.
    const useNet = i.whaleNetUsd != null && span != null;
    const whales = span && useNet ? i.catalysts.filter((c) => isWhale(c) && c.time >= span.from && c.time <= span.to) : recent.filter(isWhale);
    const net = useNet ? (i.whaleNetUsd as number) : whales.reduce((s, c) => s + (c.kind === "whale_sell" ? -1 : 1) * (c.usd ?? 0), 0);
    const walletCount = useNet && i.whaleNetWallets != null ? i.whaleNetWallets : wallets(whales);
    const spanH = span ? (span.to - (useNet ? span.from : Math.max(span.from, dayAgo))) / 3600 : 24;
    if (walletCount >= 2 && Math.abs(net) > 0) {
      out.push({
        kind: "flow",
        refs: whales.map((c) => c.id),
        parts: [
          "Large wallets were net ",
          { t: `${net > 0 ? "buyers" : "sellers"} of ${fmtUsd(Math.abs(net))}`, tone: net > 0 ? "up" : "down" },
          ` ${tradeSpanText(spanH)}${cov?.whaleScope === "main" ? " in the main pool" : ""}.`,
        ],
      });
    } else if (i.buyers24h && i.sellers24h) {
      const r = i.buyers24h / i.sellers24h;
      // The counts are the main pool's own 24-hour window, which only reaches back to when the pool opened.
      const flowH = i.flowWindowHours ?? win;
      const when = flowH >= 24 ? " over 24 hours in the main pool." : ` in the main pool since it opened ${hoursAgo(flowH)}.`;
      if (r >= 1.15 || r <= 0.87) {
        out.push({
          kind: "flow",
          refs: [],
          parts: r > 1
            ? [{ t: `Buyers outnumbered sellers ${r.toFixed(1)} to 1`, tone: "up" }, when]
            : [{ t: `Sellers outnumbered buyers ${(1 / r).toFixed(1)} to 1`, tone: "down" }, when],
        });
      }
    }
  }

  // 5. What to watch
  const danger = i.risk.checks.find((c) => c.level === "danger");
  const be50 = i.holders?.breakEven.find((b) => b.q === 0.5);
  if (danger) {
    out.push({ kind: "watch", refs: [], parts: ["Biggest risk: ", { t: lowerFirst(danger.verdict.replace(/\.$/, "")), tone: "warn" }, "."] });
  } else if (be50 && level.supply && i.holders && i.holders.confidence !== "low" && i.price != null && i.price > 0) {
    const at = `${fmtUsd(be50.price * level.supply)} ${level.word}`;
    // Compare prices: a cap level and the header's cap can sit on different supply bases.
    const above = be50.price > i.price;
    out.push({
      kind: "watch",
      refs: [],
      parts: above
        ? ["At least half of the top holders' tracked supply is already underwater. Their break-even sits at ", { t: at, tone: "strong" }, ", which is likely resistance on the way up."]
        : ["Watch ", { t: at, tone: "strong" }, ". Below it, at least half of the top holders' tracked supply is underwater."],
    });
  } else if (i.profile && level.supply) {
    const va = i.profile.valueArea;
    out.push({
      kind: "watch",
      refs: [],
      parts: [
        `Most trading over the last ${profileSpan(i.profile)} happened between `,
        { t: `${fmtUsd(va.lo * level.supply)} and ${fmtUsd(va.hi * level.supply)} ${level.word}`, tone: "strong" },
        ".",
      ],
    });
  }

  return out;
}
