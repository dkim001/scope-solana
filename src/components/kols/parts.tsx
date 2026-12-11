import clsx from "clsx";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { KolAvatar } from "./avatar";
import type { KolRef, TokenRef } from "./types";

export { fmtAgo, fmtUtc, namesLine, usd } from "./format";

/* ------------------------------------------------------------------ marks */

/** KOL mark: their X profile picture as a rounded square (never a circle), falling back to one or two letters. */
export function KolMark({ kol, size = 32, className, style }: { kol: KolRef; size?: number; className?: string; style?: CSSProperties }) {
  return <KolAvatar src={kol.avatar} fallback={kol.avatarFallback} initials={kol.initials} size={size} className={className} style={style} />;
}

/**
 * Up to `max` KOL pictures side by side, slightly overlapped, each cut out of
 * the page with a ring of the page colour so the stack reads as separate faces.
 */
export function KolStack({ kols, max = 3, size = 24 }: { kols: KolRef[]; max?: number; size?: number }) {
  if (!kols.length) return null;
  return (
    <span className="flex shrink-0 items-center" aria-hidden="true">
      {kols.slice(0, max).map((k, i) => (
        <KolMark
          key={k.wallet}
          kol={k}
          size={size}
          style={{ marginLeft: i ? -Math.round(size * 0.22) : 0, boxShadow: "0 0 0 2px var(--color-bg)", zIndex: max - i }}
        />
      ))}
    </span>
  );
}

/**
 * Token: image, symbol (bold) and its name in grey, linking to the token page.
 * The name sits after the symbol from 640px up and under it on phones, so two
 * tokens sharing a symbol stay distinguishable.
 */
export function TokenCell({ token, size = 28, name = true, className }: { token: TokenRef; size?: number; name?: boolean; className?: string }) {
  const showName = name && token.name && token.name !== token.symbol;
  return (
    <Link href={`/t/${token.mint}`} className={clsx("group flex min-w-0 items-center gap-3", className)}>
      <TokenAvatar src={token.image} symbol={token.symbol} size={size} />
      <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
        <span className="truncate font-semibold text-ink transition-colors group-hover:text-ink-hi">{token.symbol}</span>
        {showName ? <span className="truncate text-label text-ink-3 sm:text-cell">{token.name}</span> : null}
      </span>
    </Link>
  );
}

/** KOL name linking to their wallet dossier. */
export function KolLink({ kol, className }: { kol: KolRef; className?: string }) {
  return (
    <Link href={`/w/${kol.wallet}`} className={clsx("truncate text-ink transition-colors hover:text-ink-hi", className)}>
      {kol.name}
    </Link>
  );
}

/* ------------------------------------------------------------------ layout */

/** Section head: big title, one grey descriptor line, controls on the right. */
export function SectionHead({ id, title, children, controls }: { id: string; title: string; children: ReactNode; controls?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="min-w-0 max-w-[72ch]">
        <h2 id={id} className="text-heading font-semibold text-ink-hi max-md:text-[24px] max-md:leading-[30px]">
          {title}
        </h2>
        <p className="mt-2 text-body text-ink-3">{children}</p>
      </div>
      {controls ? <div className="flex flex-wrap items-center gap-3">{controls}</div> : null}
    </div>
  );
}

/** Quiet text button (36px, 44px on phones), the one control style on the page besides the segmented tabs. */
export function QuietButton({ pressed, onClick, children, className }: { pressed?: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" className={clsx("preset max-md:h-11 max-md:px-4", className)} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}
