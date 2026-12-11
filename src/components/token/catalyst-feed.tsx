"use client";

import clsx from "clsx";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ExternalLink } from "@/components/ui/primitives";
import { Signed } from "@/components/ui/figure";
import { useReducedMotion } from "@/components/ui/controls";
import { buildEntries, entryOf, hhmm, monDay, sameUtcDay, type FeedEntry } from "@/components/chart/catalyst-index";
import { onRowScrollRequest, useVisibleSpan } from "@/components/chart/visible-range";
import { timeAgo } from "@/lib/format";
import type { Catalyst } from "@/lib/types";
import type { TokenReport } from "@/lib/report";
import { useDeskState } from "./desk-state";
import { emptyFeedMessage, feedGapNote } from "./feed-coverage";
import { SummaryRows } from "./the-read";
import { readForPage } from "./feed-read";
import { blurPreview, focusPreview } from "./lane-catalysts";

/**
 * "Why it moved" (docs/design-v4.md 6.3 and 7.1, refined 6.18): a lead pane
 * head that names its counts in words, the Summary (a lede, then a ledger of readings), then
 * the clustered catalyst ledger, named in words (no index numbers) and keyed
 * to the lane under the chart by the family colour. Hovering a row previews
 * it on the chart and the hero; clicking pins it (#c=<id>). Hovering a lane
 * marker scrolls the matching row into view. On phones a row tap scrolls to
 * the chart and pins the marker. What wasn't checked sits under the
 * Catalysts head as a quiet line, where it qualifies the list.
 *
 * `variant="tab"` drops the head for the bottom "Why it moved" tab, whose tab
 * label already names it. Everything else is the same in every placement.
 */

const PHONE = "(max-width: 1023px)";
const isPhone = () => typeof window !== "undefined" && window.matchMedia(PHONE).matches;
const visible = (el: Element | null) => !!el && el.getClientRects().length > 0;

export function CatalystFeed({ r, variant = "column" }: { r: TokenReport; variant?: "column" | "tab" }) {
  const { pinned, active, setHovered, setPinned } = useDeskState();
  const entries = useMemo(() => buildEntries(r.catalysts), [r.catalysts]);
  // SOL is never benchmarked against itself, and a wrapper's supply is never printed as a market cap.
  const read = useMemo(() => readForPage(r.read, r), [r]);
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const setRow = useCallback((id: string, el: HTMLElement | null) => {
    if (el) rows.current.set(id, el);
    else rows.current.delete(id);
  }, []);

  const activeEntry = entryOf(entries, active);
  const pinnedEntry = entryOf(entries, pinned);

  // Lane hover (desktop): bring the matching row into view inside this column only, never the page.
  useEffect(() => {
    if (!activeEntry || isPhone()) return;
    const box = scrollRef.current;
    if (!visible(rootRef.current) || !box || box.scrollHeight <= box.clientHeight) return;
    const el = (active && rows.current.get(active)) || rows.current.get(activeEntry.id);
    if (!el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const bottom = top + el.offsetHeight;
    const pad = 36; // clear the sticky sub-head
    const behavior: ScrollBehavior = reduce ? "auto" : "smooth";
    if (top - pad < box.scrollTop) box.scrollTo({ top: Math.max(0, top - pad), behavior });
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTo({ top: bottom - box.clientHeight, behavior });
  }, [active, activeEntry, reduce]);

  // Phone hand-off: "Read why" under the lane opens the Why tab; once it shows, the visible feed brings the
  // row's top just under the stuck section tabs (ROW_SNAP), so an opened cluster reads from its title down.
  const reduceRef = useRef(reduce);
  useEffect(() => {
    reduceRef.current = reduce;
  }, [reduce]);
  useEffect(() => {
    let timer = 0;
    const off = onRowScrollRequest((id) => {
      window.clearTimeout(timer);
      // After the tap's render has committed, so the Why tab is showing and the row has a box.
      timer = window.setTimeout(() => {
        if (!visible(rootRef.current)) return;
        rows.current.get(id)?.scrollIntoView({ block: "start", behavior: reduceRef.current ? "auto" : "smooth" });
      }, 0);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, []);

  /** Click or tap: toggle the pin on desktop; on phones pin and scroll up to the chart. */
  const pick = useCallback(
    (id: string) => {
      if (isPhone()) {
        setPinned(id);
        document.getElementById("chart")?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
        return;
      }
      setPinned(pinned === id ? null : id);
    },
    [pinned, setPinned, reduce],
  );
  const hover = useCallback((id: string | null) => setHovered(id), [setHovered]);

  const coverage = r.coverage;
  // The empty-feed message already names what wasn't checked, so the note is only for a non-empty feed.
  const gap = r.catalysts.length ? feedGapNote(coverage) : null;
  const head = variant !== "tab";
  // Sticky sub-heads take their host's fill: the feed column is a pane (M1), the bottom tab a recessed frame (M1F).
  const subBg = variant === "tab" ? "lg:bg-well" : "lg:bg-pane";
  // One count everywhere (sub-head, chart toggle): the numbered entries. When clusters fold several
  // events into one entry, the raw total is said once, in words, so the two never share a label.
  const events = r.catalysts.length;
  const folded = events > entries.length;
  // The head says what the numbers are in words ("12 events in 1 catalyst"), so a bare count beside the
  // title never sits next to a different bare count.
  const n = entries.length;
  const eventsNote = n ? (
    <span className="text-label whitespace-nowrap text-ink-3">
      {folded ? (
        <>
          <span className="num">{events}</span> events in <span className="num">{n}</span> {n === 1 ? "catalyst" : "catalysts"}
        </>
      ) : (
        <>
          <span className="num">{n}</span> {n === 1 ? "catalyst" : "catalysts"}
        </>
      )}
    </span>
  ) : null;

  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-1 flex-col" role={head ? undefined : "region"} aria-label={head ? undefined : "Why it moved"}>
      {head ? (
        // Lead head (D4): 17px ink-hi title over a 32x2 start-mark. No tone: the feed explains, it doesn't take a side.
        <header className="pane-head lead shrink-0">
          <h2 className="pane-title">Why it moved</h2>
          {eventsNote ? <div className="tools">{eventsNote}</div> : null}
        </header>
      ) : null}

      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col lg:overflow-y-auto lg:overscroll-contain [scrollbar-color:rgb(255_255_255/0.12)_transparent] [scrollbar-width:thin]"
      >
        {read.length ? (
          <section aria-label="Summary" className="shrink-0">
            <h3 className={clsx("z-[2] flex h-10 items-center px-4 text-body font-semibold text-ink lg:sticky lg:top-0", subBg)}>Summary</h3>
            <div className="px-4 pb-3">
              <SummaryRows sentences={read} activeId={active} onHover={hover} onPick={pick} />
            </div>
          </section>
        ) : null}

        <section aria-label="Catalysts" className="shrink-0">
          <h3
            className={clsx(
              "z-[2] flex h-10 items-center gap-1.5 px-4 text-body font-semibold text-ink shadow-[inset_0_var(--hair)_0_var(--line-hair-strong)] lg:sticky lg:top-0",
              subBg,
            )}
          >
            Catalysts
            {entries.length ? <span className="num font-medium text-ink-3">{entries.length}</span> : null}
            {entries.length ? (
              <span className="ml-auto text-label font-normal whitespace-nowrap text-ink-3">
                {/* Without the head (the bottom tab), the event total goes here, where the tab pane has the width. */}
                {!head && folded ? (
                  <>
                    <span className="num">{events}</span> events, oldest first, UTC
                  </>
                ) : (
                  "Oldest first, UTC"
                )}
              </span>
            ) : null}
          </h3>
          {/* What wasn't checked qualifies the list, so it sits under the head, not at the foot of the pane. */}
          {gap ? <p className="px-4 pb-2 text-label text-ink-3">{gap}</p> : null}
          {entries.length ? (
            // Ledger rows (D3a): hairlines inset to the text column (16px padding + 3px family key + 12px gap).
            // Phones: the same rows as stacked cards, 8px apart, with no hairlines between them.
            <ol
              className="ledger pb-2 max-lg:flex max-lg:flex-col max-lg:gap-2 max-lg:px-3 max-lg:pb-3 max-lg:[&>li]:after:hidden"
              style={{ "--rule-x": "31px" } as CSSProperties}
            >
              {entries.map((e) => (
                <EntryRow
                  key={e.id}
                  e={e}
                  now={r.generatedAt}
                  activeId={activeEntry?.id === e.id ? active : null}
                  pinnedId={pinnedEntry?.id === e.id ? pinned : null}
                  setRow={setRow}
                  onHover={hover}
                  onPick={pick}
                />
              ))}
            </ol>
          ) : (
            // An empty state names what was checked (D11), worded exactly as before.
            <div className="reg-l mx-4 mt-1 mb-4">
              <p>
                {emptyFeedMessage(coverage, {
                  candleStart: r.candles[0]?.time ?? null,
                  candleEnd: r.candles.length ? r.candles[r.candles.length - 1].time + r.interval : null,
                  whaleMinUsd: r.whaleMinUsd,
                  now: r.generatedAt,
                })}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ rows */

/** "14:00 UTC", or "Nov 30 14:00 UTC" before the report's day. `utc: false` drops the suffix (event rows, under the "UTC" sub-head). */
function when(t: number, now: number, utc = true): string {
  return `${sameUtcDay(t, now) ? "" : `${monDay(t)} `}${hhmm(t)}${utc ? " UTC" : ""}`;
}

/** Sort key for "the max measure": the dollar size when there is one, else the measure's own number. */
function measureRank(c: Catalyst): number {
  if (c.usd != null && Number.isFinite(c.usd) && c.measure && /Size|Liquidity/.test(c.measure.label)) return c.usd;
  const v = c.measure?.value ?? "";
  const n = parseFloat(v.replace(/[^0-9.\-]/g, ""));
  if (!Number.isFinite(n)) return -Infinity;
  const unit = /([KMBT])\b/.exec(v)?.[1];
  return n * (unit === "K" ? 1e3 : unit === "M" ? 1e6 : unit === "B" ? 1e9 : unit === "T" ? 1e12 : 1);
}

/** The selected row: a neutral overlay, as on table rows (no inset bar or accent colour). */
const ROW_ACTIVE = "bg-(--ov-3)";
/** Phones: a row scrolled into view stops under the top bar and the stuck section tabs (44px track plus 16px padding) with 12px to spare. */
const ROW_SNAP = "max-lg:scroll-mt-[calc(var(--topbar-h,52px)+72px)]";

const EntryRow = memo(function EntryRow({
  e,
  now,
  activeId,
  pinnedId,
  setRow,
  onHover,
  onPick,
}: {
  e: FeedEntry;
  now: number;
  /** The active id when it belongs to this entry (the entry or one of its events) */
  activeId: string | null;
  /** The pinned id when it belongs to this entry */
  pinnedId: string | null;
  setRow: (id: string, el: HTMLElement | null) => void;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  // A cluster opens when it (or one of its events) gets pinned, and the Show/Hide button overrides that.
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const [lastPin, setLastPin] = useState(pinnedId);
  if (lastPin !== pinnedId) {
    setLastPin(pinnedId);
    setUserOpen(null);
  }
  const selected = activeId != null;
  const pinnedSelf = pinnedId === e.id;
  const open = e.cluster && (userOpen ?? pinnedId != null);
  const c = e.anchor;

  const facts = e.cluster ? clusterFacts(e, now) : singleFacts(c, now);

  return (
    <li
      ref={(el) => setRow(e.id, el)}
      data-entry={e.id}
      className={clsx(
        "relative transition-colors duration-[var(--dur-hover)] max-lg:overflow-hidden max-lg:rounded-[12px]",
        ROW_SNAP,
        selected ? ROW_ACTIVE : "max-lg:bg-(--ov-2)",
      )}
    >
      <button
        type="button"
        aria-pressed={pinnedSelf}
        aria-label={e.title}
        className={clsx(
          // No family colour bar beside the title (no side accents): the title and its facts carry the row.
          "block w-full px-4 pt-3 text-left transition-colors duration-[var(--dur-hover)]",
          !selected && "hover:bg-(--ov-2)",
          e.cluster ? "pb-2" : "pb-3",
        )}
        onPointerEnter={(ev) => ev.pointerType === "mouse" && onHover(e.id)}
        onPointerLeave={(ev) => ev.pointerType === "mouse" && onHover(null)}
        onFocus={focusPreview(() => onHover(e.id))}
        onBlur={blurPreview(() => onHover(null))}
        onClick={() => onPick(e.id)}
      >
        <span className="block min-w-0">
          <span className="line-clamp-2 text-body font-semibold text-ink">{e.title}</span>
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-label text-ink-3">{facts}</span>
        </span>
      </button>

      {e.cluster ? (
        <div className="px-4 pb-3">
          <ClusterRuler e={e} />
          <button type="button" className="txt-btn mt-1.5 max-lg:mt-0 max-lg:min-h-11" aria-expanded={open} onClick={() => setUserOpen(!open)}>
            {open ? "Hide" : `Show ${e.members.length}`}
          </button>
          <div className="disclosure" data-open={open} inert={!open}>
            <div>
              <ul className="mt-1.5">
                {e.members.map((m) => (
                  <MemberRow key={m.id} m={m} now={now} active={activeId === m.id} pinned={pinnedId === m.id} setRow={setRow} onHover={onHover} onPick={onPick} />
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="disclosure" data-open={pinnedSelf} inert={!pinnedSelf}>
          <div>
            <Detail c={c} now={now} className="px-4 pb-3" />
          </div>
        </div>
      )}
    </li>
  );
});

function singleFacts(c: Catalyst, now: number) {
  return (
    <>
      {c.measure ? (
        <span>
          {c.measure.label} <span className="num text-ink-2">{c.measure.value}</span>
        </span>
      ) : null}
      {c.move != null && Number.isFinite(c.move) ? <Signed value={c.move} /> : null}
      <span className="num text-ink-2">{when(c.time, now)}</span>
      {c.unexplained ? <span className="font-medium text-warn">No onchain cause found</span> : null}
      {c.confidence !== "high" ? <span>{c.confidence === "low" ? "Low confidence" : "Medium confidence"}</span> : null}
    </>
  );
}

function clusterFacts(e: FeedEntry, now: number) {
  const ms = e.members;
  const top = ms.filter((m) => m.measure).sort((a, b) => measureRank(b) - measureRank(a))[0];
  const moves = ms.filter((m) => m.move != null && Number.isFinite(m.move));
  const big = moves.sort((a, b) => Math.abs(b.move!) - Math.abs(a.move!))[0];
  const latest = ms[ms.length - 1];
  const unexplained = ms.filter((m) => m.unexplained).length;
  return (
    <>
      {top?.measure ? (
        <span>
          {top.measure.label} up to <span className="num text-ink-2">{top.measure.value}</span>
        </span>
      ) : null}
      {big ? (
        <span>
          Biggest <Signed value={big.move} />
        </span>
      ) : null}
      <span>
        Latest <span className="num text-ink-2">{when(latest.time, now)}</span>
      </span>
      {unexplained ? (
        <span className="font-medium text-warn">
          <span className="num">{unexplained}</span> with no onchain cause found
        </span>
      ) : null}
    </>
  );
}

/** The detail sentence and the evidence links, shown when a row is pinned. */
function Detail({ c, now, className }: { c: Catalyst; now: number; className?: string }) {
  return (
    <div className={className}>
      <p className="text-body text-ink-2">{c.detail}</p>
      {/* Phones: each evidence link is a 44px-tall target. */}
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-label max-lg:mt-0.5 max-lg:items-center max-lg:gap-y-0">
        <span className="text-ink-3">{timeAgo(c.time * 1000, now * 1000)}</span>
        {c.evidence.map((ev) =>
          ev.href ? (
            <ExternalLink key={ev.label} href={ev.href} className="max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">
              {ev.label}
            </ExternalLink>
          ) : (
            <span key={ev.label} className="text-ink-3">
              {ev.label}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/** One event inside a cluster: a 40px row, pinnable, with its detail when pinned. Oldest first, like the feed. */
function MemberRow({
  m,
  now,
  active,
  pinned,
  setRow,
  onHover,
  onPick,
}: {
  m: Catalyst;
  now: number;
  active: boolean;
  pinned: boolean;
  setRow: (id: string, el: HTMLElement | null) => void;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  return (
    <li ref={(el) => setRow(m.id, el)} className={clsx("-mx-2 rounded-[8px] transition-colors duration-[var(--dur-hover)]", ROW_SNAP, active && "bg-(--ov-3)")}>
      {/* The measure ("Volume 4.2x") never truncates: the time gives way first, and the no-cause note gets its own line. */}
      <button
        type="button"
        aria-pressed={pinned}
        className="grid min-h-10 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[8px] px-2 py-1.5 text-left hover:bg-(--ov-2) max-lg:min-h-11"
        onPointerEnter={(ev) => ev.pointerType === "mouse" && onHover(m.id)}
        onPointerLeave={(ev) => ev.pointerType === "mouse" && onHover(null)}
        onFocus={focusPreview(() => onHover(m.id))}
        onBlur={blurPreview(() => onHover(null))}
        onClick={() => onPick(m.id)}
      >
        <span className="min-w-0 text-label text-ink-2">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className={clsx("num min-w-0 truncate", active ? "text-ink" : "text-ink-3")}>{when(m.time, now, false)}</span>
            {m.measure ? (
              <span className="shrink-0 whitespace-nowrap">
                {m.measure.label} <span className="num text-ink">{m.measure.value}</span>
              </span>
            ) : (
              <span className="min-w-0 shrink-[2] truncate">{m.label}</span>
            )}
          </span>
          {m.unexplained ? <span className="block font-medium text-warn">No onchain cause found</span> : null}
        </span>
        {m.move != null && Number.isFinite(m.move) ? <Signed value={m.move} className="text-label" /> : <span />}
      </button>
      <div className="disclosure" data-open={pinned} inert={!pinned}>
        <div>
          <Detail c={m} now={now} className="px-2 pt-1 pb-3" />
        </div>
      </div>
    </li>
  );
}

/**
 * A cluster's events along the chart's visible span (7.1.2, refined 6.18 and
 * 7.8 TickRuler): one 1px tick per event on a 1px ink-4 baseline, ink-3, taller
 * for stronger events (6 to 12px, never short enough to read as a dot), the
 * latest event in ink. Events outside the span are not drawn. Before the chart
 * mounts, the span is the report's own candles.
 */
function ClusterRuler({ e }: { e: FeedEntry }) {
  const span = useVisibleSpan();
  const from = span?.from ?? e.members[0].time;
  const to = span?.to ?? e.members[e.members.length - 1].time;
  const width = Math.max(1, to - from);
  const maxW = Math.max(...e.members.map((m) => m.weight), 1);
  const latest = e.members.reduce((a, m) => (m.time > a.time ? m : a), e.members[0]);
  const ticks = e.members.filter((m) => m.time >= from && m.time <= to);
  return (
    <div className="relative h-3 shadow-[inset_0_-1px_0_var(--color-ink-4)]" aria-hidden>
      {ticks.map((m) => {
        const style: CSSProperties = {
          left: `calc(${((m.time - from) / width) * 100}% - 0.5px)`,
          height: Math.max(6, Math.round((m.weight / maxW) * 12)),
          background: m.id === latest.id ? "var(--color-ink)" : "var(--color-ink-3)",
        };
        return <span key={m.id} className="absolute bottom-0 w-px" style={style} />;
      })}
    </div>
  );
}
