import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { PaneHead, TokenAvatar } from "@/components/ui/primitives";
import { fmtCompactUsd } from "@/components/ui/figure";

/**
 * Shared pieces for the hub modules (v4 "Desk"): the titled band pane, the
 * one token identity block, honest quiet lines, skeleton bones and small
 * formatters. Every formatter returns "" for a missing value, so nothing on
 * the page ever shows a placeholder for it.
 */

/* ---------- Panes ---------- */

/**
 * A band pane: a T1 tile (or T3 flush lane) with a 48px two-tone head
 * ("New pools" ink, `sub` ink-3), tools on the right, an optional one-line
 * verdict under the head, then the body.
 */
export function Pane({
  title,
  sub,
  tools,
  verdict,
  children,
  className,
  flush = false,
  label,
  data,
}: {
  title: ReactNode;
  sub?: ReactNode;
  tools?: ReactNode;
  verdict?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** T3 flush lane (clips; a head plus a list) instead of a T1 pane */
  flush?: boolean;
  /** Accessible name for the section, when the title holds markup */
  label?: string;
  /** data-* attributes for the section (layout hooks for the band around it) */
  data?: Record<`data-${string}`, string>;
}) {
  return (
    <section className={clsx(flush ? "tile-flush" : "tile flex flex-col", "min-w-0", className)} aria-label={label} {...data}>
      <PaneHead as="h3" title={title} sub={sub} tools={tools ? <span className="flex items-center gap-3 text-label text-ink-3">{tools}</span> : undefined} />
      {verdict ? <p className="px-4 py-2.5 text-label text-ink-2 shadow-[inset_0_-1px_0_var(--color-line)]">{verdict}</p> : null}
      {children}
    </section>
  );
}

/** A module's single quiet line when its data is missing: worded as what happened, never as a fact. */
export function Quiet({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx("px-4 py-4 text-label text-ink-3", className)}>{children}</p>;
}

/* ---------- Token identity ---------- */

/**
 * Logo (rounded square), name at 600 on line 1, a quiet line 2 (ticker,
 * venue, age). Line 2 always renders, so rows keep one rhythm.
 */
export function TokenId({
  image,
  name,
  symbol,
  line2,
  size = 32,
  nameClass = "text-cell font-semibold",
  className,
  eager = false,
}: {
  image: string | null;
  name: string;
  symbol: string;
  /** Replaces the ticker on line 2 */
  line2?: ReactNode;
  size?: number;
  nameClass?: string;
  className?: string;
  eager?: boolean;
}) {
  const ticker = symbol.trim().toUpperCase();
  const primary = name.trim() || ticker || "Unknown token";
  return (
    <span className={clsx("flex min-w-0 items-center", size >= 40 ? "gap-3.5" : size >= 28 ? "gap-3" : "gap-2.5", className)}>
      <TokenAvatar src={image} symbol={symbol || name} size={size} eager={eager} />
      <span className="min-w-0 flex-1 text-left">
        <span className={clsx("block truncate text-ink", nameClass)}>{primary}</span>
        <span className="flex h-[18px] min-w-0 items-center gap-2 text-label leading-[18px] text-ink-3">
          {line2 ?? (ticker && ticker !== primary.toUpperCase() ? <span className="truncate">{ticker}</span> : null)}
        </span>
      </span>
    </span>
  );
}

/**
 * Overlapping 20px rounded-square logos (6px overlap, 2px canvas ring), a
 * compact visual for "which tokens".
 */
export function AvatarStack({ tokens, size = 20, max = 5, ring = "var(--color-pane)" }: { tokens: { key: string; image: string | null; symbol: string }[]; size?: number; max?: number; ring?: string }) {
  if (!tokens.length) return null;
  const r = Math.round(size * 0.24) + 2;
  return (
    <span className="flex" aria-hidden>
      {tokens.slice(0, max).map((t, i) => (
        <span key={t.key} className={clsx("inline-flex", i > 0 && "-ml-1.5")} style={{ borderRadius: r, boxShadow: `0 0 0 2px ${ring}` }} title={t.symbol}>
          <TokenAvatar src={t.image} symbol={t.symbol} size={size} />
        </span>
      ))}
    </span>
  );
}

/** "61K / 44K": the two sides of a split, the first in up and the second in down. */
export function SplitCount({ left, right, className, compact = true }: { left: number; right: number; className?: string; compact?: boolean }) {
  const f = compact ? fmtCountShort : (n: number) => n.toLocaleString("en-US");
  return (
    <span className={clsx("num whitespace-nowrap", className)}>
      <span className="text-up">{f(left)}</span>
      <span className="text-ink-3"> / </span>
      <span className="text-down">{f(right)}</span>
    </span>
  );
}

/* ---------- Time ---------- */

/** UTC clock time, "19:06". Formatted in UTC so server and browser agree. */
export function utcTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}

/** "Wed 2 Dec 2026", UTC. */
export function utcDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "GeckoTerminal 19:06 UTC": a source and its snapshot time. */
export function AsOf({ source, ms }: { source: string; ms: number }) {
  return (
    <>
      {source} <span className="num text-ink-2">{utcTime(ms)}</span> UTC
    </>
  );
}

/* ---------- Formatters (all return "" for a missing value) ---------- */

export const CAP_TIP = "Market cap uses circulating supply. When CoinGecko has none, FDV (the price times total supply) is shown instead.";

/** Compact age: "45m", "6h", "1d 4h". */
export function fmtAge(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours) || hours < 0) return "";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  // Round the total first, so 47.6 hours reads "2d", never "1d 24h".
  const t = Math.round(hours);
  if (t < 24) return `${t}h`;
  const d = Math.floor(t / 24);
  const h = t % 24;
  return h ? `${d}d ${h}h` : `${d}d`;
}

/**
 * Pool age in one short token for a row's second line: "45m", "20h", "12d",
 * "8mo", "3.5y". Minutes and hours are whole units passed (a 23.6-hour pool is
 * "23h"), so an age never reads as a full window the pool hasn't lived.
 */
export function ageShort(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours) || hours < 0) return "";
  if (hours < 1) return `${Math.max(1, Math.floor(hours * 60))}m`;
  if (hours < 48) return `${Math.floor(hours)}h`;
  const d = hours / 24;
  if (d < 60) return `${Math.round(d)}d`;
  if (d < 730) return `${Math.round(d / 30)}mo`;
  return `${(d / 365).toFixed(1).replace(/\.0$/, "")}y`;
}

/** "84", "1,240", "12.3K": a count that fits a narrow cell. */
export function fmtCountShort(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  return a >= 1e4 ? `${(n / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K` : n.toLocaleString("en-US");
}

/** "1.6x", "13x": a ratio as a multiple. */
export function fmtTimes(x: number): string {
  if (!Number.isFinite(x)) return "";
  return x >= 10 ? `${Math.round(x).toLocaleString("en-US")}x` : `${x.toFixed(1)}x`;
}

/** Compact USD for market-wide totals: "$2.07T", "$412M". */
export function fmtTotalUsd(value: number | null | undefined): string {
  return fmtCompactUsd(value);
}

/** "48%" or "4.2%": a share in the number face. */
export function fmtShare(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "";
  return `${pct > 0 && pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
}

/** Board grid classes, shared by the readout island and its fallback: 4 columns on phones, 6 from 1024px, 8 from 1280px (board.tsx packs tiles for each). */
export const BOARD_GRID = "board overflow-y-auto max-lg:grid-cols-4 max-lg:auto-rows-[76px] lg:grid-cols-6 xl:grid-cols-8";

/* ---------- Skeleton bones ---------- */

export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={clsx("skeleton", className)} style={style} aria-hidden />;
}

/** Skeleton of a 48px pane head. */
export function HeadBone({ title = "w-32", tools = false }: { title?: string; tools?: boolean }) {
  return (
    <div className="pane-head">
      <Bone className={clsx("h-4", title)} />
      {tools ? <Bone className="ml-auto h-4 w-16" /> : null}
    </div>
  );
}

/** Skeleton of a TokenId. */
export function TokenBone({ size = 32 }: { size?: number }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Bone className="shrink-0" style={{ width: size, height: size, borderRadius: Math.round(size * 0.24) }} />
      <div className="min-w-0 space-y-1.5">
        <Bone className="h-4 w-24" />
        <Bone className="h-3.5 w-14" />
      </div>
    </div>
  );
}
