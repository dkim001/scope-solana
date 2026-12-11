import clsx from "clsx";
import type { ReactNode } from "react";

/**
 * Markets page section head (v5, the sophistication pass): a 28px title, one
 * grey descriptor line, and an optional quiet aside (provenance, method) on
 * the right. Matches the heat map's head so every section reads the same.
 */
export function SectionHead({
  title,
  desc,
  aside,
  id,
  size = "lg",
  className,
}: {
  title: ReactNode;
  desc?: ReactNode;
  aside?: ReactNode;
  id?: string;
  /** lg for page sections (28px), md for a column inside one (22px) */
  size?: "lg" | "md";
  className?: string;
}) {
  return (
    <div className={clsx("flex flex-wrap items-end justify-between gap-x-8 gap-y-2", className)}>
      <div className="min-w-0">
        <h2
          id={id}
          className={clsx(
            "font-semibold text-ink-hi",
            size === "lg" ? "text-[28px] leading-[34px] tracking-[-0.01em] max-sm:text-[24px] max-sm:leading-[30px]" : "text-[22px] leading-[28px] tracking-[-0.012em]",
          )}
        >
          {title}
        </h2>
        {desc ? <p className="mt-1.5 max-w-[72ch] text-[15px] leading-[22px] text-ink-3">{desc}</p> : null}
      </div>
      {aside ? <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 text-label text-ink-3 max-sm:w-full max-sm:justify-between">{aside}</div> : null}
    </div>
  );
}

/**
 * A small text target (a Term label, an inline source link) gets an invisible
 * layer that stretches its hit area to at least 44px tall on touch screens
 * without moving the layout. The element must be positioned (Term already is).
 */
export const TAP = "before:absolute before:inset-x-[-8px] before:inset-y-[-14px] before:content-['']";

/** "14:02" in UTC. */
export function hhmm(ms: number): string {
  return new Date(ms).toISOString().slice(11, 16);
}

/** "3 Dec" in UTC. */
export function dayMonth(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`;
}

/** "12m ago", "3h ago", "2d ago". */
export function ago(ms: number, now: number): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/** A skeleton block. */
export function Block({ className }: { className?: string }) {
  return <span className={clsx("skeleton block rounded-[6px]", className)} aria-hidden />;
}
