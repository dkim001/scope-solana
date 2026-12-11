"use client";

import { useId, useState, type ReactNode } from "react";
import { Term } from "@/components/ui/viz";

/**
 * The one quiet line under the holdings ("412 spam and 38 dust tokens
 * hidden"), the rules in a tooltip, and a Show / Hide toggle for the rows.
 * The rows are rendered on the server and passed in.
 */
export function HiddenTokens({
  summary,
  rules,
  rulesLabel = "How Scope decides",
  children,
}: {
  summary: string;
  rules: ReactNode;
  rulesLabel?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      {/* Phones: the count on its own line, then the toggle as a 44px button and the rules as a 44px tap target. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 py-4 max-md:gap-x-3 max-md:gap-y-3">
        <p className="text-body text-ink-3 max-md:basis-full">{summary}</p>
        <button
          type="button"
          className="txt-btn text-ink-2 md:order-last max-md:h-11 max-md:rounded-[10px] max-md:bg-[var(--ctl-fill)] max-md:px-4 max-md:text-[14px] max-md:active:bg-[var(--ctl-fill-on)]"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Hide them" : "Show them"}
        </button>
        <Term tip={rules} className="text-label text-ink-3 max-md:min-h-11 max-md:items-center max-md:px-2 max-md:text-cell">
          {rulesLabel}
        </Term>
      </div>
      <div id={id} hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}
