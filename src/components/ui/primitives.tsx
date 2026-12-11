import clsx from "clsx";
import Link from "next/link";
import type { AriaAttributes, CSSProperties, ReactNode } from "react";
import { COLORS } from "@/lib/theme";
import { AvatarImg } from "./avatar-img";

/**
 * Shared building blocks for Scope v4 "Desk" (docs/design-v4.md 3, 5, 11.2).
 * Server-safe: no hooks. Rules: 13px minimum type, no dots, no generic icons,
 * no glow, rings are box-shadows, and a missing value renders nothing.
 */

type DataAttrs = { [key: `data-${string}`]: string | number | boolean | undefined };

const TILE: Record<"pane" | "hero" | "flush" | "frame", string> = {
  pane: "tile",
  hero: "tile-hero",
  flush: "tile-flush",
  frame: "tile-frame",
};

/* ------------------------------------------------------------------ Section */

/** A titled pane: T1 by default (or the variant) with a 48px `pane-head`. */
export function Section({
  title,
  verdict,
  aside,
  children,
  className,
  id,
  flush = false,
  variant = "pane",
  count,
}: {
  title: ReactNode;
  /** One plain-English line that states the conclusion of this section */
  verdict?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
  className?: string;
  id?: string;
  /** Children run edge to edge (tables, lists) instead of inside padding */
  flush?: boolean;
  variant?: "pane" | "hero" | "frame";
  count?: number;
}) {
  return (
    <section id={id} className={clsx(TILE[variant], className)}>
      <header className={clsx("pane-head", verdict ? "py-3" : null)}>
        <div className="min-w-0">
          <h2 className="pane-title truncate">
            {title}
            {count != null ? <span className="count">{count.toLocaleString("en-US")}</span> : null}
          </h2>
          {verdict ? <p className="verdict">{verdict}</p> : null}
        </div>
        {aside ? <div className="tools text-label text-ink-3">{aside}</div> : null}
      </header>
      {flush ? children : <div className="p-4">{children}</div>}
    </section>
  );
}

/* ------------------------------------------------------------------ Stats */

const TONE_TEXT = { up: "text-up", down: "text-down", warn: "text-warn" } as const;

/** Keyline stat without a visual; the value is num-22. */
export function Stat({
  label,
  value,
  sub,
  tone,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "up" | "down" | "warn";
  className?: string;
}) {
  return (
    <dl className={clsx("kstat", className)}>
      <dt>{label}</dt>
      <dd className={clsx("num num-22 truncate", tone ? TONE_TEXT[tone] : "text-ink")}>{value}</dd>
      {sub ? <dd className="sub">{sub}</dd> : null}
    </dl>
  );
}

/** Keyline stat (Apple): label, value (num-22, num-32 when `lead`), optional visual and sub line. */
export function KeyStat({
  label,
  value,
  viz,
  sub,
  tone,
  lead = false,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  viz?: ReactNode;
  sub?: ReactNode;
  tone?: "up" | "down" | "warn";
  lead?: boolean;
  className?: string;
}) {
  return (
    <dl className={clsx("kstat", className)}>
      <dt>{label}</dt>
      <dd className={clsx("num", lead ? "num-32" : "num-22", !tone && "text-ink")} data-tone={tone}>
        {value}
      </dd>
      {viz ? <dd className="viz">{viz}</dd> : null}
      {sub ? <dd className="sub">{sub}</dd> : null}
    </dl>
  );
}

/** Identity-bar pair (pump.fun, GMGN): label over a num-17 value; tone recolours the value. */
export function Pair({
  label,
  value,
  line2,
  viz,
  tone,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  line2?: ReactNode;
  viz?: ReactNode;
  tone?: "warn" | "down";
  className?: string;
}) {
  return (
    <dl className={clsx("pair", className)}>
      <dt>{label}</dt>
      <dd className="num num-17 whitespace-nowrap" data-tone={tone}>
        {value}
      </dd>
      {line2 ? <dd className="line2">{line2}</dd> : null}
      {viz ? <dd className="viz">{viz}</dd> : null}
    </dl>
  );
}

/* ------------------------------------------------------------------ Avatar */

/**
 * Token image as a rounded square (radius = round(size x 0.24)), or a quiet
 * monogram when the token has none. Per the owner review (spec 0.1) there is
 * no bonding frame: `graduation` and `completed` are accepted for
 * compatibility and render nothing extra.
 */
export function TokenAvatar({
  src,
  symbol,
  size = 40,
  className,
  eager = false,
}: {
  src?: string | null;
  symbol: string;
  size?: number;
  className?: string;
  graduation?: number | null;
  completed?: boolean;
  /** Load immediately (first-viewport identity avatars). Lazy by default. */
  eager?: boolean;
}) {
  const r = Math.round(size * 0.24);
  const clean = (symbol || "?").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const letters = (size < 28 ? clean.slice(0, 1) : clean.slice(0, 2)) || "?";
  return (
    <span
      className={clsx("avatar", className)}
      style={{ width: size, height: size, borderRadius: r, fontSize: Math.max(13, Math.round(size * 0.34)) }}
    >
      {src ? <AvatarImg src={src} size={size} eager={eager} letters={letters} /> : <span aria-hidden>{letters}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ Chips */

/** Deprecated: a neutral word chip. Tone colours the text only, never a tinted fill. */
export function Tag({ children, tone = "neutral", className }: { children: ReactNode; tone?: "up" | "down" | "warn" | "neutral" | "info"; className?: string }) {
  const t = tone === "up" || tone === "down" || tone === "warn" ? tone : tone === "info" ? "ink" : undefined;
  return (
    <span className={clsx("wchip", className)} data-tone={t}>
      {children}
    </span>
  );
}

/** Outlined fact chip: "Holders 412". Only the value takes colour, and only past a threshold. */
export function FactChip({ label, value, tone, className }: { label: string; value: ReactNode; tone?: "warn" | "down"; className?: string }) {
  return (
    <span className={clsx("fact", className)}>
      {label}
      <b data-tone={tone}>{value}</b>
    </span>
  );
}

/** Word chip: "Meteora", "Pump.fun", "Bonding 93%". `gold` is reserved for "Trending #N". */
export function WordChip({ children, gold = false, logo, className }: { children: ReactNode; gold?: boolean; logo?: string | null; className?: string }) {
  return (
    <span className={clsx("wchip", gold && "gold", className)}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" width={16} height={16} decoding="async" loading="lazy" />
      ) : null}
      {children}
    </span>
  );
}

/** Safety check row (Birdeye severity): a 2px keyline for danger and caution, value recoloured. */
export function SafetyCheck({
  title,
  value,
  level,
  why,
  className,
}: {
  title: string;
  value?: ReactNode;
  level: "danger" | "caution" | "ok";
  why?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("check", className)} data-level={level}>
      <span className="t">{title}</span>
      {value != null && value !== "" ? <span className="v">{value}</span> : <span aria-hidden />}
      {why ? <span className="why">{why}</span> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Controls */

/**
 * Segmented control with a CSS-only thumb (equal-width segments). Buttons
 * carry aria-pressed inside role="group". Use from client components (it
 * takes an onChange handler). `primary` is the inverted Apple thumb: at most
 * one per screen.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  className,
  primary = false,
  variant,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
  /** Same as variant="primary" (kept for existing callers) */
  primary?: boolean;
  /** "track" (default): flat track and thumb. "primary": the inverted thumb, at most one per screen. "quiet": text options over a 2px rule. */
  variant?: "track" | "primary" | "quiet";
  label?: string;
}) {
  const i = options.findIndex((o) => o.value === value);
  const v = variant ?? (primary ? "primary" : "track");
  return (
    <div
      role="group"
      aria-label={label}
      className={clsx("seg", size === "sm" && "sm", v === "primary" && "primary", v === "quiet" && "quiet", className)}
      style={{ "--n": Math.max(1, options.length), "--i": Math.max(0, i) } as CSSProperties}
    >
      <span className="thumb" aria-hidden hidden={i < 0} />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Keycap. Shown in the status bar, palette footer and tooltips only, and hidden below 1024px by callers. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={className}>{children}</kbd>;
}

/* ------------------------------------------------------------------ Disclosure-style notes and links */

/** "How this is measured": the method and coverage note, collapsed so panes stay clean. */
export function Coverage({ children }: { children: ReactNode }) {
  return (
    <details className="group mt-4 pt-3 shadow-[inset_0_1px_0_var(--color-line)]">
      <summary className="txt-btn cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">How this is measured</span>
        <span className="hidden group-open:inline">Hide method</span>
      </summary>
      <p className="mt-1 text-label text-ink-3">{children}</p>
    </details>
  );
}

/** External link: words plus a mono ↗ ("Solscan ↗"). */
export function ExternalLink({
  href,
  children,
  className,
  arrow = true,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  arrow?: boolean;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={clsx("lnk", className)}>
      {children}
      {arrow ? (
        <span className="go" aria-hidden>
          ↗
        </span>
      ) : null}
    </a>
  );
}

/* ------------------------------------------------------------------ Bars */

export type DistSegment = { label: string; value: number; color?: string; display?: ReactNode };

/**
 * Shared renderer for ShareBar and viz DistributionBar: 2px canvas gaps,
 * radius 4 on the outer ends, a monochrome ramp, and optional direct labels
 * (label 13 ink-3 over value num-15 ink). With `merge`, two or more segments
 * under 8% collapse into "Other". No legend swatches.
 */
export function DistBar({
  segments,
  height = 12,
  labels = true,
  merge = true,
  className,
  ariaLabel,
}: {
  segments: DistSegment[];
  height?: number;
  labels?: boolean;
  merge?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const clean = segments.filter((s) => Number.isFinite(s.value) && s.value >= 0);
  const total = clean.reduce((a, s) => a + s.value, 0);
  if (!clean.length || total <= 0) return null;
  let rows = clean.map((s, i) => ({ ...s, share: s.value / total, color: s.color ?? COLORS.ramp[Math.min(i, COLORS.ramp.length - 1)] }));
  if (merge) {
    const small = rows.filter((r) => r.share > 0 && r.share < 0.08);
    if (small.length >= 2) {
      const rest = rows.filter((r) => !(r.share > 0 && r.share < 0.08));
      const value = small.reduce((a, r) => a + r.value, 0);
      rows = [...rest, { label: "Other", value, share: value / total, color: COLORS.ramp[COLORS.ramp.length - 1], display: undefined }];
    }
  }
  const pct = (share: number) => {
    const p = share * 100;
    return `${p > 0 && p < 10 ? p.toFixed(1) : Math.round(p)}%`;
  };
  const drawn = rows.filter((r) => r.share > 0);
  const radius = Math.min(4, height / 2);
  return (
    <div className={clsx("min-w-0", className)}>
      <div
        className="flex w-full gap-[2px]"
        style={{ height }}
        role="img"
        aria-label={ariaLabel ?? rows.map((r) => `${r.label} ${pct(r.share)}`).join(", ")}
      >
        {drawn.map((r, i) => (
          <div
            key={`${r.label}-${i}`}
            style={{
              flex: `${r.share} 1 0%`,
              minWidth: 2,
              background: r.color,
              borderTopLeftRadius: i === 0 ? radius : 0,
              borderBottomLeftRadius: i === 0 ? radius : 0,
              borderTopRightRadius: i === drawn.length - 1 ? radius : 0,
              borderBottomRightRadius: i === drawn.length - 1 ? radius : 0,
            }}
          />
        ))}
      </div>
      {labels ? (
        <dl className="dist-labels" aria-hidden>
          {rows.map((r, i) => (
            <div key={`${r.label}-${i}`} style={{ flex: `${r.share} 1 0%` }}>
              <dt>{r.label}</dt>
              <dd>{r.display ?? pct(r.share)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/** Horizontal share bar. Segments are fractions that should add up to about 1. `labels` turns on direct labels. */
export function ShareBar({
  segments,
  height = 10,
  labels = false,
}: {
  segments: { value: number; color?: string; label: string }[];
  height?: number;
  labels?: boolean;
}) {
  return <DistBar segments={segments} height={height} labels={labels} merge={false} />;
}

/* ------------------------------------------------------------------ Surfaces */

type TileProps = {
  variant?: "pane" | "hero" | "flush" | "frame";
  as?: "section" | "div" | "article" | "a";
  href?: string;
  className?: string;
  children?: ReactNode;
  id?: string;
  style?: CSSProperties;
  title?: string;
  role?: string;
  tabIndex?: number;
} & AriaAttributes &
  DataAttrs;

/** One of the four tile materials (T1 pane, T2 hero, T3 flush, T4 frame). `as="a"` with `href` renders a Next link. */
export function Tile({ variant = "pane", as = "div", href, className, children, ...rest }: TileProps) {
  const cls = clsx(TILE[variant], className);
  if (as === "a" && href) {
    return (
      <Link href={href} className={cls} {...rest}>
        {children}
      </Link>
    );
  }
  const El = as === "a" ? "div" : as;
  return (
    <El className={cls} {...rest}>
      {children}
    </El>
  );
}

/** 48px pane head: two-tone title ("Trending" ink, `sub` ink-3), optional count, tools on the right. */
export function PaneHead({
  title,
  sub,
  count,
  tools,
  className,
  as: H = "h2",
}: {
  title: ReactNode;
  sub?: ReactNode;
  count?: number;
  tools?: ReactNode;
  className?: string;
  as?: "h2" | "h3";
}) {
  return (
    <header className={clsx("pane-head", className)}>
      <H className="pane-title min-w-0 truncate">
        {title}
        {sub ? <span className="sub">{sub}</span> : null}
        {count != null ? <span className="count">{count.toLocaleString("en-US")}</span> : null}
      </H>
      {tools ? <div className="tools">{tools}</div> : null}
    </header>
  );
}

/** T5 recessed well, always nested inside a tile. */
export function Well({ className, children, style }: { className?: string; children?: ReactNode; style?: CSSProperties }) {
  return (
    <div className={clsx("well", className)} style={style}>
      {children}
    </div>
  );
}

const GRID_COLS = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-4",
  5: "sm:grid-cols-5",
  6: "sm:grid-cols-6",
} as const;
const GRID_MOBILE = { 1: "grid-cols-1", 2: "grid-cols-2" } as const;

/** Collapsed hairline grid inside one tile (Shift5): no doubled lines. `mobileCols` applies below 640px. */
export function CellGrid({
  cols,
  mobileCols,
  className,
  children,
}: {
  cols: 2 | 3 | 4 | 5 | 6;
  mobileCols?: 1 | 2;
  className?: string;
  children?: ReactNode;
}) {
  return <div className={clsx("cell-grid", GRID_MOBILE[mobileCols ?? 2], GRID_COLS[cols], className)}>{children}</div>;
}

/**
 * Band head (v5): a section head, not a sticky shelf. Big 28px title, the `sub` as one grey descriptor
 * line under it, and `aside` (tools or a stamp) on the right. `index` is accepted for compatibility and
 * no longer rendered: the "01, 02" band numbers are retired.
 */
export function BandHead({
  title,
  sub,
  aside,
  id,
  className,
}: {
  index?: string;
  title: string;
  sub?: ReactNode;
  aside?: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={clsx("band-head", className)} id={id}>
      <div className="bh-text">
        <h2>{title}</h2>
        {sub ? <p className="desc">{sub}</p> : null}
      </div>
      {aside ? <div className="aside">{aside}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ v5 page rhythm */

/**
 * Page head for the scrolling pages (Markets, Solana, KOLs, Wallets): a 40px title (32px on phones)
 * and one grey descriptor line. Children follow it (usually the <Sentence/> of the day).
 */
export function PageHead({ title, desc, children, className }: { title: ReactNode; desc?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={clsx("page-head", className)}>
      <h1>{title}</h1>
      {desc ? <p className="desc">{desc}</p> : null}
      {children}
    </header>
  );
}

/**
 * The sentence of the day (TradingView "Key facts today", Finviz's market line): one honest 24px
 * sentence and its attribution under it ("CoinGecko insight, 3 Dec 21:57 UTC"). Mark figures with
 * <b> (ink-hi) or spans with `up` / `down`. Render nothing rather than an empty sentence.
 */
export function Sentence({ children, source, className }: { children: ReactNode; source?: ReactNode; className?: string }) {
  return (
    <div className={clsx("sentence", className)}>
      <p>{children}</p>
      {source ? <p className="src">{source}</p> : null}
    </div>
  );
}

/**
 * Section head: 28px title, one grey descriptor line, and a row of 36px controls on the right
 * (pills, quiet dropdowns), aligned to the title's baseline. Pair with `className="section"` on the
 * wrapping <section> for the 96 / 72 / 56px rhythm.
 */
export function SectionHead({
  title,
  desc,
  tools,
  id,
  as: H = "h2",
  className,
}: {
  title: ReactNode;
  desc?: ReactNode;
  tools?: ReactNode;
  id?: string;
  as?: "h2" | "h3";
  className?: string;
}) {
  return (
    <div className={clsx("section-head", className)} id={id}>
      <div className="sh-text">
        <H>{title}</H>
        {desc ? <p className="desc">{desc}</p> : null}
      </div>
      {tools ? <div className="tools">{tools}</div> : null}
    </div>
  );
}

/** Status bar item: label in ink-3, value in num ink-2. `priority` sets the drop order (sb-p1 drops last). */
export function StatusItem({ label, children, priority, className }: { label: string; children: ReactNode; priority?: 1 | 2 | 3; className?: string }) {
  return (
    <span className={clsx("sb-item", priority === 1 && "sb-p1", priority === 2 && "sb-p2", priority === 3 && "sb-p3", className)}>
      <span>{label}</span>
      <span className="v">{children}</span>
    </span>
  );
}
