import clsx from "clsx";
import { Fragment } from "react";
import { fmtUsd } from "@/lib/format";
import { isPriceMove } from "@/lib/analysis/catalysts";
import type { TokenReport } from "@/lib/report";
import { headlineCandidates, type HeadlinePart, type HeadlineTone } from "@/lib/share/headline";
import { sentenceToPlainText } from "@/lib/share/text";
import { flowSides } from "./rail-rank";

/**
 * The rail's lead (v5.1): the single most important fact about this token
 * right now, in large type, above every section. Picked by fixed rules, in
 * this order, so it never says more than the data supports:
 *
 *  1. A red-flag safety check (mint or freeze authority, honeypot, a danger-level concentration...)
 *  2. The developer wallet sold in the last 24 hours
 *  3. The exit check: the largest wallets selling at once would cut the price by more than half (small caps only)
 *  4. A price move the trade data ties to an onchain event, or a large move nothing explains
 *  5. The flow verdict: who outnumbers whom in the main pool over 24 hours, with large wallets' net
 *  6. A caution-level check
 *  7. The first sentence of the Read
 *
 * The wording of 1 to 4 and 6 is the share card's (lib/share/headline), so the
 * rail, the card and "Copy the read" agree. Each lead names its basis.
 */

export type Lead = {
  label: string;
  parts: HeadlinePart[];
  basis: string;
  /** The safety check the lead states, so the Safety section doesn't repeat its verdict right below */
  checkId?: string;
};

const TONE: Record<HeadlineTone, string> = { up: "text-up", down: "text-down", warn: "text-warn", strong: "text-ink-hi" };

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Drop a leading "Biggest risk:" or "Worth watching:" (the lead's label already says it) and capitalise what follows. */
function withoutLabel(parts: HeadlinePart[]): HeadlinePart[] {
  const out = [...parts];
  const at = out.findIndex((p) => typeof p !== "string" && /^(Biggest risk|Worth watching):$/.test(p.t));
  if (at < 0) return out;
  const rest = out.slice(at + 1);
  if (typeof rest[0] === "string") rest[0] = upperFirst(rest[0].trimStart());
  return rest;
}

function flowLead(r: TokenReport): Lead | null {
  const sides = flowSides(r);
  if (!sides) return null;
  const { buy, sell, traders } = sides;
  const [bn, sn] = traders ? ["buyers", "sellers"] : ["buys", "sells"];
  const ratio = Math.max(buy, sell) / Math.max(1, Math.min(buy, sell));
  const parts: HeadlinePart[] =
    ratio >= 1.15
      ? buy > sell
        ? [upperFirst(bn), ` outnumber ${sn} `, { t: `${ratio.toFixed(1)} to 1`, tone: "up" }, " over 24 hours."]
        : [upperFirst(sn), ` outnumber ${bn} `, { t: `${ratio.toFixed(1)} to 1`, tone: "down" }, " over 24 hours."]
      : [`${upperFirst(bn)} and ${sn} are about even over 24 hours.`];

  // Large wallets' net over the day, only when the large trades cover the whole day.
  const now = r.generatedAt;
  const from = r.coverage.whaleFrom;
  const to = r.coverage.whaleTo;
  const covered = from != null && to != null && now - to <= 15 * 60 && Math.min(from, to) <= now - 86_400 + 60;
  if (covered && r.whaleTrades.length) {
    const net = r.whaleTrades.filter((t) => t.time >= now - 86_400).reduce((s, t) => s + (t.kind === "buy" ? t.usd : -t.usd), 0);
    if (Math.abs(net) >= r.whaleMinUsd) {
      parts.push(" Large wallets net ", { t: `${net > 0 ? "bought" : "sold"} ${fmtUsd(Math.abs(net))}`, tone: net > 0 ? "up" : "down" }, ".");
    }
  }
  return {
    label: "Flow verdict",
    parts,
    basis: `${traders ? "Distinct wallets" : "Trades"} in the main pool over the last 24 hours, per GeckoTerminal${covered ? `; large means over ${fmtUsd(r.whaleMinUsd)}` : ""}.`,
  };
}

/** A check lead's basis: the rest of its verdict (the qualifiers that keep it honest, which the Safety row then leaves out) and its source. */
function checkBasis(check: { label: string; verdict: string; source: string }): string {
  const rest = check.verdict.replace(/^.*?[.!?](?=\s|$)/, "").trim();
  return `${rest ? `${rest} ` : ""}Safety check: ${check.label}, from ${check.source}.`;
}

export function pickLead(r: TokenReport, large: boolean): Lead | null {
  const c = headlineCandidates(r);
  const danger = r.risk.checks.find((x) => x.level === "danger");
  if (danger && c.risk) {
    return { label: "Biggest risk", parts: withoutLabel(c.risk.parts), basis: checkBasis(danger), checkId: danger.id };
  }
  if (c.devSell) return { label: "Developer sold", parts: c.devSell.parts, basis: "The developer wallet's trades over the last 24 hours, from CoinGecko onchain data." };
  if (c.exit && !large) {
    return {
      label: "Exit risk",
      parts: c.exit.parts,
      basis: "A constant-product estimate from pool liquidity and the largest wallets' share of supply. Treat it as an order of magnitude.",
    };
  }
  const big = c.move;
  // The same move the headline names: the largest price move of the last day.
  const bigMove = Math.max(0, ...r.catalysts.filter((x) => x.time >= r.generatedAt - 86_400 && isPriceMove(x)).map((x) => Math.abs(x.move ?? 0)));
  if (big && (big.kind === "explained_move" || (big.kind === "unexplained_move" && bigMove >= 10))) {
    return { label: "Why it moved", parts: big.parts, basis: "The largest price move of the last 24 hours, matched to onchain events around it." };
  }
  const flow = flowLead(r);
  if (flow) return flow;
  const caution = r.risk.checks.find((x) => x.level === "caution");
  if (caution && c.risk) {
    return { label: "Worth watching", parts: withoutLabel(c.risk.parts), basis: checkBasis(caution), checkId: caution.id };
  }
  const first = r.read[0];
  if (first) return { label: "The read", parts: [sentenceToPlainText(first)], basis: "Scope's summary of this report." };
  return null;
}

export function KeyRead({ lead, className }: { lead: Lead | null; className?: string }) {
  if (!lead) return null;
  return (
    <section className={clsx("pt-5 pb-5", className)} aria-labelledby="key-read-title">
      <h3 id="key-read-title" className="text-label font-medium text-ink-3">
        {lead.label}
      </h3>
      <p className="mt-2 text-[20px] leading-7 font-medium tracking-[-0.016em] text-pretty text-ink-hi">
        {lead.parts.map((p, i) =>
          typeof p === "string" ? (
            <Fragment key={i}>{p}</Fragment>
          ) : (
            <span key={i} className={p.tone ? TONE[p.tone] : undefined}>
              {p.t}
            </span>
          ),
        )}
      </p>
      <p className="mt-2 text-label text-ink-3">{lead.basis}</p>
    </section>
  );
}
