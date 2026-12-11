import clsx from "clsx";
import type { ReactNode } from "react";
import { heatFill } from "@/lib/theme";

/**
 * Shared pieces of the /solana page (v5): the section head (a big title with
 * one grey descriptor line, tools on the same row), a quiet status line for
 * failures and empty states, and the heat legend with labelled stops.
 */

export function SectionHead({ id, title, sub, tools, className }: { id: string; title: ReactNode; sub?: ReactNode; tools?: ReactNode; className?: string }) {
  return (
    <header className={clsx("mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4", className)}>
      <div className="min-w-0 max-w-[78ch]">
        <h2 id={id} className="text-[28px] leading-8 font-semibold tracking-[-0.02em] text-ink-hi max-sm:text-[24px] max-sm:leading-7">
          {title}
        </h2>
        {sub ? <p className="mt-2 text-body text-pretty text-ink-3">{sub}</p> : null}
      </div>
      {tools ? <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 max-md:w-full">{tools}</div> : null}
    </header>
  );
}

/** One plain sentence for a module that has nothing to show, saying why. */
export function StatusLine({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx("rounded-[10px] bg-pane px-5 py-4 text-cell text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)]", className)}>{children}</p>;
}

/**
 * Liquid glass (v5.1, the lead's one recipe): a faint white gradient over a
 * 24px backdrop blur, a hairline edge, a lit top inset and a soft drop shadow,
 * 16px radius. No glow. With reduced transparency it is a solid raised face.
 */
export const GLASS =
  "relative isolate rounded-[16px] border border-[rgb(255_255_255/0.10)] bg-[linear-gradient(180deg,rgb(255_255_255/0.07),rgb(255_255_255/0.025))] shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_8px_32px_rgb(0_0_0/0.35)] backdrop-blur-[24px] backdrop-saturate-[1.6] [@media(prefers-reduced-transparency:reduce)]:bg-raised [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none";

/** The space between page sections: 80px on desktop, 48px on tablets, 40px on phones. */
export const SECTION = "mt-20 max-lg:mt-12 max-sm:mt-10 scroll-mt-20";

/** Page frame: one width for every section, 16px gutters on phones. */
export const FRAME = "mx-auto w-full max-w-[1360px] px-10 max-lg:px-6 max-sm:px-4";

const STOPS = [-30, -15, -5, 0, 5, 15, 30] as const;

/** Heat legend: seven swatches on the page's own scale, with every stop labelled. */
export function HeatLegend({ caption = "24h change", className }: { caption?: string; className?: string }) {
  return (
    <div className={clsx("flex items-center gap-3", className)} title="Colour strength grows with the size of the move and is full at ±30% over 24h. Grey means a move under 1.5%.">
      <span className="text-label whitespace-nowrap text-ink-3">{caption}</span>
      <span className="grid grid-cols-7 gap-[2px]" role="img" aria-label="Colour scale from down 30% or more to up 30% or more">
        {STOPS.map((s) => (
          <span key={s} className="flex w-9 flex-col items-center gap-1">
            <span className="block h-2.5 w-full rounded-[2px]" style={{ background: s === 0 ? heatFill(0, "24h") : heatFill(s, "24h") }} />
            <span className="num text-label leading-4 text-ink-3">{s === 0 ? "0" : `${s > 0 ? "+" : "−"}${Math.abs(s)}`}</span>
          </span>
        ))}
      </span>
    </div>
  );
}

/** "14:02 UTC" for a stamp within the day, "3 Dec, 14:02 UTC" otherwise. */
export function stampUtc(ms: number, now: number): string {
  const d = new Date(ms);
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  if (now - ms < 20 * 3600 * 1000) return `${hm} UTC`;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${hm} UTC`;
}

/** "45m ago", "6h ago", "2d ago" against a request-time clock. */
export function agoShort(ms: number, now: number): string {
  const m = Math.max(0, Math.round((now - ms) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
