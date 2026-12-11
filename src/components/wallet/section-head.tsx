import clsx from "clsx";
import type { ReactNode } from "react";

/**
 * A dossier section head: a 24px title with a one-line grey descriptor under
 * it, and quiet controls or a count aligned on the title's row.
 */
export function SectionHead({
  id,
  title,
  sub,
  aside,
  className,
}: {
  id: string;
  title: ReactNode;
  sub?: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <header className={clsx("flex flex-wrap items-end justify-between gap-x-8 gap-y-3", className)}>
      <div className="min-w-0">
        <h2 id={id} className="text-[24px] leading-[30px] font-semibold tracking-[-0.02em] text-ink-hi">
          {title}
        </h2>
        {sub ? <p className="mt-1.5 max-w-[760px] text-body text-ink-3">{sub}</p> : null}
      </div>
      {aside ? <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">{aside}</div> : null}
    </header>
  );
}

/** A failure or empty state, worded as what happened, in the section's own space. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-y border-line py-6">
      <p className="text-lead text-ink">{title}</p>
      {children ? <p className="mt-1 text-body text-ink-3">{children}</p> : null}
    </div>
  );
}
