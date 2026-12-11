"use client";

import { useState } from "react";
import { Disclosure } from "@/components/ui/controls";
import { Term } from "@/components/ui/viz";
import type { RiskCheck, RiskLevel, RiskSnapshot } from "@/lib/analysis/risk";
import { RAIL_HEAD } from "./tabs-phone";

/**
 * Rail section 2, Safety (spec 6.3): severity checks (Birdeye), sorted
 * danger, then caution, then the ones Scope couldn't read, then fine. "Issues
 * only" is pressed by default when there are issues; the fine rows then
 * collapse under "All checks N". A check that couldn't be read says so
 * ("Can't check") instead of leaving a blank that would read as a pass.
 */

const ORDER: RiskLevel[] = ["danger", "caution", "unknown", "ok"];

/** The "All checks" toggle: a quiet text button, 44px tall on phones. */
const DISCLOSE = "txt-btn max-lg:min-h-11";

/** v4 renames (spec 10). */
const RENAME: Record<string, string> = { gtscore: "GeckoTerminal score" };

/** `stated`: the rail's key read already says this check's verdict, so the row shows its label and value only. */
function CheckRow({ c, stated = false }: { c: RiskCheck; stated?: boolean }) {
  const label = RENAME[c.id] ?? c.label;
  const value = c.value && c.value !== "n/a" ? c.value : c.level === "unknown" ? "Can't check" : null;
  const level = c.level === "danger" || c.level === "caution" ? c.level : undefined;
  const why = (
    <>
      {c.verdict} <span className="text-ink-3">Source: {c.source}.</span>
    </>
  );
  return (
    <div className="check" data-level={level}>
      <span className="t min-w-0">
        <Term tip={why}>{label}</Term>
      </span>
      {value ? <span className={c.level === "unknown" ? "v text-ink-3" : "v"}>{value}</span> : <span aria-hidden />}
      {/* The whole verdict: its closing qualifier is what keeps the check honest, so it is never clamped. */}
      {c.level !== "ok" && !stated ? <span className="why">{c.verdict}</span> : null}
    </div>
  );
}

/**
 * `quiet` (v5.1, nothing flagged and the rail ranks Safety low): the verdict
 * line stays and every row folds under "All checks N", so a clean token's
 * rail spends its space on what matters.
 */
export function SafetySection({ risk, quiet = false, stated, className }: { risk: RiskSnapshot; quiet?: boolean; stated?: string; className?: string }) {
  const sorted = [...risk.checks].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
  const issues = sorted.filter((c) => c.level !== "ok");
  const fine = sorted.filter((c) => c.level === "ok");
  const flagged = risk.dangers + risk.cautions;
  const unread = issues.length - flagged;
  const [issuesOnly, setIssuesOnly] = useState(issues.length > 0);
  const canFilter = issues.length > 0 && fine.length > 0;
  const collapsed = canFilter && issuesOnly;
  const sub = flagged ? `${flagged} to watch` : unread ? `${unread} not checked` : "no red flags";

  if (quiet && flagged === 0) {
    return (
      <section className={className} aria-labelledby="safety-title">
        <header className={RAIL_HEAD}>
          <h3 id="safety-title">
            Safety<span>{sub}</span>
          </h3>
        </header>
        <p className="lede sm">{risk.headline}</p>
        <Disclosure
          className="mt-2"
          buttonClassName={DISCLOSE}
          summary={
            <>
              All checks <span className="num">{sorted.length}</span>
            </>
          }
          openSummary="Hide checks"
        >
          {sorted.map((c) => (
            <CheckRow key={c.id} c={c} />
          ))}
        </Disclosure>
      </section>
    );
  }

  return (
    <section className={className} aria-labelledby="safety-title">
      <header className={RAIL_HEAD}>
        <h3 id="safety-title">
          Safety<span>{sub}</span>
        </h3>
        {canFilter ? (
          <div className="tools">
            <button type="button" className="preset max-lg:h-11" aria-pressed={issuesOnly} onClick={() => setIssuesOnly(!issuesOnly)}>
              Issues only
            </button>
          </div>
        ) : null}
      </header>
      <p className="lede sm pb-2">{risk.headline}</p>
      <div>
        {(collapsed ? issues : sorted).map((c) => (
          <CheckRow key={c.id} c={c} stated={c.id === stated} />
        ))}
      </div>
      {collapsed ? (
        <Disclosure
          className="mt-2"
          buttonClassName={DISCLOSE}
          summary={
            <>
              All checks <span className="num">{sorted.length}</span>
            </>
          }
          openSummary="Hide passed checks"
        >
          {fine.map((c) => (
            <CheckRow key={c.id} c={c} />
          ))}
        </Disclosure>
      ) : null}
    </section>
  );
}
