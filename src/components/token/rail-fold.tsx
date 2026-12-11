import clsx from "clsx";
import type { ReactNode } from "react";

/**
 * A low-value section folded to its header line (v5.1): the title, a one-line
 * summary on the right and "Show". Native <details>, so it works without
 * client code; the body opens under the same header.
 */
export function Fold({ id, title, sub, summary, className, children }: { id: string; title: string; sub?: string; summary?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={clsx(className, "pb-0")} aria-labelledby={id}>
      <details className="group/fold">
        <summary className="-mx-4 flex h-12 cursor-pointer list-none items-center gap-3 px-4 select-none [&::-webkit-details-marker]:hidden">
          <h3 id={id} className="shrink-0 text-[15px] leading-5 font-semibold tracking-[-0.01em] text-ink">
            {title}
            {sub ? <span className="ml-1.5 font-normal text-ink-3">{sub}</span> : null}
          </h3>
          {summary ? <span className="min-w-0 flex-1 truncate text-right text-label text-ink-3">{summary}</span> : <span className="flex-1" />}
          <span className="shrink-0 text-label text-ink-2 group-open/fold:hidden">Show</span>
          <span className="hidden shrink-0 text-label text-ink-2 group-open/fold:inline">Hide</span>
        </summary>
        <div className="pb-4">{children}</div>
      </details>
    </section>
  );
}
