"use client";

import clsx from "clsx";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { ReadSentence } from "@/lib/analysis/read";
import type { Catalyst } from "@/lib/types";
import { blurPreview, focusPreview } from "./lane-catalysts";

/** Punctuation that must stay on the line of the button before it. */
const LEAD_PUNCT = /^[.,;:!?)]+/;

/**
 * The Summary (docs/design-v4.md 6.3, refined 6.18). The first sentence, what
 * happened, is the lede: its lead clause in ink-hi ("<b>Bonk is down 5.4% in
 * 24 hours</b>, to $181M market cap."), the rest in ink-3, the move in its
 * direction's colour. The remaining readings are a ledger of 15/22 ink-2
 * rows with figures and strong spans in ink and hairlines between them; a
 * sentence that names a risk is set in ink (no keyline or side bar). Phrases that
 * point at a catalyst are buttons: hovering one previews it on the chart and
 * the hero, clicking pins it. No language model writes these; every clause
 * traces back to a number or a transaction. Callers pass the Read through
 * readForPage (feed-read.ts), which drops the SOL benchmark on SOL itself and
 * a wrapper's supply value posing as a market cap.
 */

// Typography only: runs of digits (with a sign, $, separators and a K/M/B/T, % or x
// unit) are set in the figure face. The words and values come from the Read as written.
const NUM_RUN = /([+−-]?\$?\d[\d,]*(?:\.\d+)?(?:[KMBT](?![a-z])|%|x(?![a-z]))?)/g;

function withFigures(text: string, numClass: string): ReactNode {
  const bits = text.split(NUM_RUN);
  if (bits.length === 1) return text;
  return bits.map((b, i) =>
    i % 2 ? (
      <span key={i} className={clsx("num", numClass)}>
        {b}
      </span>
    ) : (
      <Fragment key={i}>{b}</Fragment>
    ),
  );
}

/** A "watch" sentence that carries a warning: set in ink, the only emphasis it gets. */
const isRisk = (s: ReadSentence) => s.kind === "watch" && s.parts.some((p) => typeof p !== "string" && p.tone === "warn");

/**
 * Where the lede's lead clause ends: the first plain part after the opening
 * that starts the continuation (", to $181M", " at $184M", the full stop).
 */
function leadEnd(s: ReadSentence): number {
  for (let i = 1; i < s.parts.length; i++) {
    const p = s.parts[i];
    if (typeof p === "string" && /^(,|\.|\s+at\s)/.test(p)) return i;
  }
  return s.parts.length;
}

type Ctx = {
  activeId: string | null;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
  lede: boolean;
  /** The risk reading: its words stay ink (warn is never body text, 5.2). */
  risk?: boolean;
};

/** One sentence's parts. `numClass` colours plain figures (ink in readings; ink-hi inside the lede's lead clause). */
function Parts({ s, from, to, numClass, ctx }: { s: ReadSentence; from: number; to: number; numClass: string; ctx: Ctx }) {
  const out: ReactNode[] = [];
  for (let pi = from; pi < to; pi++) {
    const p = s.parts[pi];
    if (typeof p === "string") {
      // Punctuation right after a catalyst button is drawn with the button (below).
      const prev = s.parts[pi - 1];
      const text = prev && typeof prev !== "string" && prev.ref ? p.replace(LEAD_PUNCT, "") : p;
      out.push(<Fragment key={pi}>{withFigures(text, numClass)}</Fragment>);
      continue;
    }
    const dir = p.tone === "up" ? "text-up" : p.tone === "down" ? "text-down" : p.tone === "warn" && !ctx.risk ? "text-warn" : null;
    // Strong spans keep the word weight (4.1 polarity) and step up in ink instead.
    const tone = dir ?? (ctx.lede ? numClass || "text-ink" : "text-ink");
    const body = withFigures(p.t, dir ?? tone);
    if (!p.ref) {
      out.push(
        <span key={pi} className={tone}>
          {body}
        </span>,
      );
      continue;
    }
    const ref = p.ref;
    const on = ctx.activeId === ref;
    // A button is an atomic inline, so a line could break before the period
    // after it and leave it alone on the next line: keep them together.
    const next = s.parts[pi + 1];
    const punct = typeof next === "string" ? (LEAD_PUNCT.exec(next)?.[0] ?? "") : "";
    out.push(
      <span key={pi} className={punct ? "whitespace-nowrap" : undefined}>
        <button
          type="button"
          aria-pressed={on}
          onPointerEnter={(e) => e.pointerType === "mouse" && ctx.onHover(ref)}
          onPointerLeave={(e) => e.pointerType === "mouse" && ctx.onHover(null)}
          onFocus={focusPreview(() => ctx.onHover(ref))}
          onBlur={blurPreview(() => ctx.onHover(null))}
          onClick={() => ctx.onPick(ref)}
          className={clsx(
            "inline rounded-[3px] text-left underline decoration-1 underline-offset-4 transition-[background-color,text-decoration-color] duration-[var(--dur-hover)]",
            tone,
            on ? "bg-(--ov-3) decoration-current" : "decoration-white/20 hover:decoration-current",
          )}
        >
          {body}
        </button>
        {punct}
      </span>,
    );
  }
  return <>{out}</>;
}

export function SummaryRows({
  sentences,
  activeId,
  onHover,
  onPick,
}: {
  sentences: ReadSentence[];
  /** Kept for callers; the family keylines are gone (6.18), so catalysts aren't needed here. */
  catalysts?: Catalyst[];
  /** The hovered or pinned catalyst */
  activeId: string | null;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  if (!sentences.length) return null;
  const lead = sentences[0].kind === "what" ? sentences[0] : null;
  const rest = lead ? sentences.slice(1) : sentences;
  const ctx = { activeId, onHover, onPick };
  return (
    <>
      {lead ? (
        <p className="lede">
          <b>
            <Parts s={lead} from={0} to={leadEnd(lead)} numClass="text-ink-hi" ctx={{ ...ctx, lede: true }} />
          </b>
          <Parts s={lead} from={leadEnd(lead)} to={lead.parts.length} numClass="" ctx={{ ...ctx, lede: true }} />
        </p>
      ) : null}
      {rest.length ? (
        <ul className={clsx("ledger", lead && "mt-2")} style={{ "--rule-x": "0px" } as CSSProperties}>
          {rest.map((s, si) => (
            <li key={si} className={clsx("py-2.5 text-body text-ink-2", isRisk(s) && "text-ink")}>
              <Parts s={s} from={0} to={s.parts.length} numClass="text-ink" ctx={{ ...ctx, lede: false, risk: isRisk(s) }} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
