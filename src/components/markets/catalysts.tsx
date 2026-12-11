import Link from "next/link";
import clsx from "clsx";
import { Suspense, type ReactNode } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { catalystsOnce, moversOnce, titleKey, type Catalyst, type CatalystCoin, type Catalysts } from "@/lib/cg/markets";
import type { MoversData } from "@/lib/movers-types";
import { ago, Block, dayMonth, hhmm, SectionHead, TAP } from "./section";
import css from "./markets.module.css";

/**
 * Catalysts: CoinGecko insights and headlines from the last 72 hours as one
 * timeline, newest first, grouped by day. Each item names its coins with
 * their 24h change NOW (labelled so, never "since the news"), and says when a
 * coin is in today's movers lists, so the timeline and the movers band read
 * together. Items sit beside the moves; nothing here claims a cause. A
 * CSS-only filter (All, insights, headlines) and fold, so no client code.
 *
 * On /markets the feed (CatalystFeed) sits inside Why it moved, under its rows,
 * and leaves out every item already printed above it (the movers band, the
 * majors cards, the why rows), so each insight appears once on the page.
 * CatalystsSection stays as the standalone section for other pages.
 */
export function CatalystsSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="catalysts-title" className={clsx("min-w-0", className)}>
      <Suspense fallback={<CatalystsSkeleton />}>
        <CatalystsBody />
      </Suspense>
    </section>
  );
}

const DESC = "CoinGecko insights and headlines, last 72h.";
const FOLD = 10;

function Head({ aside }: { aside?: ReactNode }) {
  return <SectionHead id="catalysts-title" title="Catalysts" desc={DESC} aside={aside} />;
}

type MoverMark = { lane: "gainers" | "losers"; rank: number };

function moverMarks(m: MoversData): Map<string, MoverMark> {
  const out = new Map<string, MoverMark>();
  if (m.status !== "ok") return out;
  m.gainers.forEach((r, i) => out.set(r.id, { lane: "gainers", rank: i + 1 }));
  m.losers.forEach((r, i) => out.set(r.id, { lane: "losers", rank: i + 1 }));
  return out;
}

function dayLabel(sec: number, now: number): string {
  const d = new Date(sec * 1000).toISOString().slice(0, 10);
  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - 86400_000).toISOString().slice(0, 10);
  if (d === today) return `Today, ${dayMonth(sec * 1000)}`;
  if (d === yesterday) return `Yesterday, ${dayMonth(sec * 1000)}`;
  return dayMonth(sec * 1000);
}

async function CatalystsBody() {
  const [cat, movers] = await Promise.all([catalystsOnce(), moversOnce()]);
  if (cat.status === "needs-key") {
    return (
      <>
        <Head />
        <p className="mt-6 max-w-[70ch] text-[15px] leading-[22px] text-ink-3">
          Catalysts need a CoinGecko Analyst key, and this deployment runs without one. The movers above still give reasons from sector and market data.
        </p>
      </>
    );
  }
  if (cat.status !== "ok") {
    return (
      <>
        <Head />
        <p className="mt-6 text-[15px] leading-[22px] text-ink-3">CoinGecko&rsquo;s insights and headlines didn&rsquo;t load just now. The page tries again on the next refresh.</p>
      </>
    );
  }
  return (
    <>
      <Head
        aside={
          <>
            <span>
              As of <span className="num text-ink-2">{hhmm(cat.asOf)}</span> UTC, CoinGecko
            </span>
            <Term tip={feedMethod(cat)} align="right" className={TAP}>
              Method
            </Term>
          </>
        }
      />
      <CatalystFeed cat={cat} movers={movers} />
    </>
  );
}

/** How the feed is built, for its Method tip. */
export function feedMethod(cat: Catalysts, left = 0): string {
  return (
    `Insights and headlines CoinGecko posted in the last ${cat.windowHours} hours that it tagged with at least one coin (${cat.dropped.untagged} untagged items left out). ` +
    `A coin's change is its 24h price change now, from CoinGecko, not its move since the item was posted. A figure in an insight's title is CoinGecko's at posting time. ` +
    `"In today's gainers" means the coin is in the movers lists above.` +
    (left ? ` ${left} ${left === 1 ? "item" : "items"} already printed higher on the page ${left === 1 ? "is" : "are"} left out here.` : "") +
    (cat.failures.length ? ` Didn't load this time: ${cat.failures.join("; ")}.` : "")
  );
}

/**
 * The insights-and-headlines timeline: a CSS-only filter, items grouped by UTC
 * day, the first `fold` shown and the rest behind "Show all". `exclude` holds
 * titles (titleKey) already printed elsewhere on the page; those items are
 * left out. Server only.
 */
export function CatalystFeed({ cat, movers, exclude, fold = FOLD, className }: { cat: Catalysts; movers: MoversData; exclude?: Set<string>; fold?: number; className?: string }) {
  const now = cat.asOf;
  const marks = moverMarks(movers);
  const items = exclude?.size ? cat.items.filter((c) => !exclude.has(titleKey(c.title))) : cat.items;
  const nIns = items.filter((i) => i.kind === "insight").length;
  const nNews = items.length - nIns;
  if (!items.length) {
    return (
      <p className={clsx("text-[15px] leading-[22px] text-ink-3", className)}>
        {cat.items.length ? `Every tagged insight and headline from the last ${cat.windowHours} hours is already shown higher on the page.` : `No tagged insight or headline in the last ${cat.windowHours} hours.`}
      </p>
    );
  }

  // Group by UTC day, keeping each item's position for the fold.
  const groups: { label: string; items: { c: Catalyst; i: number }[] }[] = [];
  items.forEach((c, i) => {
    const label = dayLabel(c.postedAt, now);
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push({ c, i });
    else groups.push({ label, items: [{ c, i }] });
  });

  return (
    <div className={clsx(css.timeline, className)}>
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Show" className={css.filter}>
          {[
            { v: "all", label: "All", short: "All", n: items.length },
            { v: "insight", label: "CoinGecko insights", short: "Insights", n: nIns },
            { v: "headline", label: "Headlines", short: "Headlines", n: nNews },
          ].map((o, k) => (
            <label key={o.v} className={css.pill}>
              <input type="radio" name="cx-kind" value={o.v} defaultChecked={k === 0} className="sr-only" />
              <span className={css.long}>{o.label}</span>
              <span className={css.short}>{o.short}</span>
              <span className={css.n}>{o.n}</span>
            </label>
          ))}
        </div>
      </div>
      <ol className="mt-4" aria-label="Insights and headlines, newest first">
        {groups.map((g) => {
          const allFolded = g.items.every((x) => x.i >= fold);
          return (
            <li key={g.label} className="min-w-0">
              <h3
                className={clsx(css.day, "pt-6 pb-2 text-[14px] leading-5 font-medium text-ink-2")}
                data-insights={g.items.filter((x) => x.c.kind === "insight").length}
                data-headlines={g.items.filter((x) => x.c.kind === "headline").length}
                data-fold={allFolded ? "" : undefined}
              >
                {g.label}
              </h3>
              <ul>
                {g.items.map(({ c, i }) => (
                  <Item key={c.key} c={c} now={now} marks={marks} fold={i >= fold} />
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      {items.length > fold ? (
        <div className={clsx(css.more, "mt-4")}>
          {/* Phones: the same full-width 44px quiet button as every other list's "Show more" (btn btn-quiet h-11), drawn with utilities since the label stays a CSS-only toggle. */}
          <label className="txt-btn cursor-pointer text-[14px] has-[:focus-visible]:shadow-[var(--ring-focus)] max-sm:h-11 max-sm:w-full max-sm:justify-center max-sm:rounded-[10px] max-sm:bg-[var(--ctl-fill)] max-sm:text-[15px] max-sm:text-ink max-sm:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] max-sm:active:bg-[var(--ctl-fill-on)]">
            <input type="checkbox" data-more="" className="sr-only" />
            <span className={css.moreOff}>Show all {items.length}</span>
            <span className={css.moreOn}>Show the latest {fold}</span>
          </label>
        </div>
      ) : null}
    </div>
  );
}

/** One coin: logo, ticker, its 24h change now; links to Scope (Solana coins) or CoinGecko. */
function CoinTag({ coin, mark }: { coin: CatalystCoin; mark?: MoverMark }) {
  const body = (
    <>
      <TokenAvatar src={coin.image} symbol={coin.symbol} size={20} />
      <span className="text-[14px] leading-5 font-medium text-ink">{coin.symbol}</span>
      <Signed value={coin.change24h} className="num-14" />
    </>
  );
  // The tag is a small target, so an invisible layer stretches its hit area to 44px tall without moving the layout.
  const cls = "relative z-[1] inline-flex items-center gap-2 rounded-[6px] before:absolute before:inset-x-[-6px] before:inset-y-[-12px] before:content-['']";
  return (
    <span className="flex flex-col items-end gap-0.5 max-md:items-start max-sm:flex-row max-sm:items-center max-sm:gap-3">
      {coin.external ? (
        <a href={coin.href} target="_blank" rel="noreferrer noopener" className={cls} aria-label={`${coin.name} on CoinGecko`}>
          {body}
        </a>
      ) : (
        <Link href={coin.href} prefetch={false} className={cls} aria-label={coin.name}>
          {body}
        </Link>
      )}
      <span className="text-label text-ink-3">{mark ? `In today's ${mark.lane}, #${mark.rank}` : "Now, 24h"}</span>
    </span>
  );
}

function Item({ c, now, marks, fold }: { c: Catalyst; now: number; marks: Map<string, MoverMark>; fold: boolean }) {
  const lead = c.coins[0];
  const more = c.coins.length - 1;
  const at = c.postedAt * 1000;
  const title = c.url ? (
    <a href={c.url} target="_blank" rel="noreferrer noopener" className="text-ink transition-colors duration-100 hover:text-ink-hi">
      {c.title}
      <span className="ml-1 text-ink-3" aria-hidden>
        ↗
      </span>
    </a>
  ) : lead.external ? (
    <a href={lead.href} target="_blank" rel="noreferrer noopener" className="text-ink transition-colors duration-100 hover:text-ink-hi">
      {c.title}
    </a>
  ) : (
    <Link href={lead.href} prefetch={false} className="text-ink transition-colors duration-100 hover:text-ink-hi">
      {c.title}
    </Link>
  );
  return (
    <li
      className={clsx(css.item, "grid grid-cols-[64px_minmax(0,1fr)_auto] items-start gap-x-5 py-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] max-md:grid-cols-[52px_minmax(0,1fr)] max-md:gap-x-3 max-sm:grid-cols-1")}
      data-kind={c.kind}
      data-fold={fold ? "" : undefined}
    >
      <span className="flex flex-col pt-0.5 max-sm:hidden">
        <span className="num text-[15px] leading-5 text-ink-2">{hhmm(at)}</span>
        <span className="text-label text-ink-3">{ago(at, now)}</span>
      </span>
      <div className="min-w-0">
        <p className="text-label text-ink-3">
          {/* Phones drop the time column, so the posting time leads the source line. */}
          <span className="num mr-2 text-ink-2 sm:hidden">{hhmm(at)}</span>
          <span className={c.kind === "insight" ? "font-medium text-ink-2" : undefined}>{c.source}</span>
          {c.kind === "headline" ? <span>, headline</span> : null}
        </p>
        <p className="mt-0.5 text-[16px] leading-6 tracking-[-0.01em] text-pretty">{title}</p>
        {c.description ? <p className="mt-1 line-clamp-2 max-w-[80ch] text-[14px] leading-5 text-ink-3">{c.description}</p> : null}
        <div className="mt-2.5 flex flex-wrap items-start gap-x-5 gap-y-2 max-sm:mt-3 max-sm:items-center md:hidden">
          <CoinTag coin={lead} mark={marks.get(lead.id)} />
          {more > 0 ? <span className="text-label text-ink-3">+{more} more</span> : null}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1 pt-0.5 max-md:hidden">
        <CoinTag coin={lead} mark={marks.get(lead.id)} />
        {more > 0 ? (
          <span className="text-label text-ink-3">
            +{more} more: {c.coins.slice(1, 4).map((x) => x.symbol).join(", ")}
          </span>
        ) : null}
      </div>
    </li>
  );
}

function CatalystsSkeleton() {
  return (
    <div aria-busy="true">
      <Head />
      <Block className="mt-6 h-9 w-80" />
      <div className="mt-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="grid grid-cols-[64px_minmax(0,1fr)_120px] gap-x-5 py-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] max-md:grid-cols-[52px_minmax(0,1fr)]">
            <Block className="h-9 w-12" />
            <div>
              <Block className="h-[18px] w-32" />
              <Block className="mt-1.5 h-6 w-11/12" />
            </div>
            <Block className="h-9 w-full max-md:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}
