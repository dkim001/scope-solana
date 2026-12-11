"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Segmented } from "@/components/ui/primitives";
import { useHotkeys } from "@/components/ui/controls";
import { fmtAxisPrice, MINUS } from "@/components/ui/figure";
import { LensControl } from "@/components/site/lens";
import type { TradePlan } from "@/lib/analysis/trade-plan";
import type { TokenReport } from "@/lib/report";
import { ChartPanel } from "./chart-panel";
import { CatalystFeed } from "./catalyst-feed";
import { useDeskState, type DeskMobileTab } from "./desk-state";
import { IdentityHero } from "./identity-hero";
import { snapshotOf } from "./identity-snapshot";
import { BottomTabs } from "./tabs-bottom";
import { PHONE_ORDER } from "./tabs-phone";
import { ShareButton } from "./share-sheet";
import { toggleTokenWatch, useTokenWatch, type Snapshot } from "./watch";

/**
 * The token workspace (spec 6.3, 6.4): a locked desk at 1024px+ (and 720px+
 * tall) with the identity bar across the top, the "Why it moved" feed
 * (1400px+), the chart over the bottom tabs, and the rail. On a desk shorter
 * than 720px the lock lifts and each column takes its own height (so a long
 * feed never stretches the chart). Below 1024px it flows as one column:
 * identity, the lens, the chart, the segmented tabs and whatever the selected
 * tab owns, with a fixed Watch and Share bar.
 *
 * Must render inside <LensProvider> and <DeskStateProvider>. Server pieces
 * (identity block, pairs, rail, tables) arrive as slots.
 */

type Breakpoint = "wide" | "mid" | "phone";

const WIDE = "(min-width: 1400px)";
const DESK = "(min-width: 1024px)";

function subscribeBreakpoint(cb: () => void): () => void {
  const a = window.matchMedia(WIDE);
  const b = window.matchMedia(DESK);
  a.addEventListener("change", cb);
  b.addEventListener("change", cb);
  return () => {
    a.removeEventListener("change", cb);
    b.removeEventListener("change", cb);
  };
}

/**
 * Which layout is live. The server renders the wide desk (the feed column),
 * and hydration switches to the 1024 to 1399px or phone layout, so exactly
 * one catalyst feed is mounted at a time.
 */
function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(
    subscribeBreakpoint,
    () => (window.matchMedia(WIDE).matches ? "wide" : window.matchMedia(DESK).matches ? "mid" : "phone"),
    () => "wide",
  );
}

/**
 * The title's change, written the way the hero's <Signed digits={1}> writes
 * it (one decimal, like the rest of the page): "−0.6%" (U+2212) under 100,
 * "+1,299%" from 100 up, "0.0%" with no sign at zero.
 */
function titleChange(v: number | null): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  const abs = Math.abs(v);
  const d = abs >= 100 ? 0 : 1;
  const body = abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (Number(abs.toFixed(d)) === 0) return `${body}%`;
  return `${v > 0 ? "+" : MINUS}${body}%`;
}

/**
 * Live document title, "BONK $0.00000213 −0.6% | Scope" (spec 6.3). It
 * changes when a new snapshot renders. Next streams the metadata <title>
 * into <body>, and it can arrive after hydration and is re-applied by every
 * router.refresh(), so an observer on the whole document puts the live title
 * back while this token's page is the one showing (one string compare per
 * batch of mutations). Observer callbacks run after a navigation has
 * committed its URL, so a page navigated to keeps its own title.
 */
function useLiveTitle(r: TokenReport) {
  const { symbol, priceUsd, change24h } = r;
  const live = `${[symbol, priceUsd != null && Number.isFinite(priceUsd) ? fmtAxisPrice(priceUsd, "price") : null, titleChange(change24h)].filter(Boolean).join(" ")} | Scope`;
  useEffect(() => {
    const path = window.location.pathname;
    const apply = () => {
      if (window.location.pathname === path && document.title !== live) document.title = live;
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [live]);
}

/**
 * Phones: the Watch and Share bar steps aside while the reader scrolls down (it tucks under the tab bar) and comes
 * back on any scroll up, near the top and near the end of the page, the way native toolbars do. With the top bar,
 * the stuck section tabs and the tab bar, a fourth fixed band would leave the chart and the lists boxed in. Off
 * on the desk, where the buttons live in the identity bar.
 */
function useBarTucked(active: boolean): boolean {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    if (!active) return;
    let last = window.scrollY;
    let raf = 0;
    const check = () => {
      raf = 0;
      const y = window.scrollY;
      const dy = y - last;
      const end = y + window.innerHeight >= document.documentElement.scrollHeight - 160;
      if (y < 120 || end) setTucked(false);
      else if (dy > 8) setTucked(true);
      else if (dy < -8) setTucked(false);
      // Small moves (a finger resting, momentum's tail) neither tuck nor bring back the bar.
      if (Math.abs(dy) > 8 || y < 120 || end) last = y;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
      setTucked(false);
    };
  }, [active]);
  return tucked;
}

export function TokenWorkspace({
  r,
  plan,
  largeCap,
  identity,
  pairs,
  rail,
  holders,
  holderCount,
  zones,
  pools,
  attention,
}: {
  r: TokenReport;
  plan: TradePlan;
  /** Large-cap status (lib/share/large-cap), streamed from the server; the share post skips the exit check for large caps */
  largeCap: Promise<boolean>;
  /** Server-rendered identity block (avatar, name, address, chips) */
  identity: ReactNode;
  /** Server-rendered identity pairs (a fragment of grid cells) */
  pairs: ReactNode;
  /** Server-rendered rail sections */
  rail: ReactNode;
  /** Bottom-tab panels; a missing one has no data and gets no tab */
  holders?: ReactNode;
  holderCount: number | null;
  zones?: ReactNode;
  pools?: ReactNode;
  attention: ReactNode;
}) {
  const { expanded, setExpanded, mobileTab, setMobileTab } = useDeskState();
  const bp = useBreakpoint();
  const snap = snapshotOf(r);
  useLiveTitle(r);
  useHotkeys({ e: () => setExpanded(!expanded) }, bp !== "phone");
  const tucked = useBarTucked(bp === "phone");

  // One catalyst feed at a time: the feed column on the wide desk, else the "Why it moved" panel
  // (headless under the 1024-1399px tab bar, with its own head on phones).
  const feed = <CatalystFeed r={r} variant={bp === "mid" ? "tab" : "column"} />;

  // Phones: switching the segmented tab keeps the new content's top just under the stuck tab bar
  // (the bar's own sticky offset, read live, so a taller top bar never hides the first card).
  const chartRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const pickPhoneTab = (t: DeskMobileTab) => {
    setMobileTab(t);
    const chart = chartRef.current;
    if (!chart) return;
    const offset = tabsRef.current ? parseFloat(getComputedStyle(tabsRef.current).top) || 52 : 52;
    const stick = chart.getBoundingClientRect().bottom + window.scrollY - offset;
    if (window.scrollY > stick) window.scrollTo({ top: stick });
  };

  return (
    <>
      <main
        className="desk desk-locked token-ws group max-lg:flex max-lg:flex-col max-lg:gap-6 max-lg:px-4 max-lg:pt-4 [@media(min-width:1024px)_and_(max-height:719px)]:items-start"
        data-mtab={mobileTab}
        aria-label={`${r.name} (${r.symbol})`}
      >
        {/*
          The identity bar (v4.1 6.17), with no keyline or accent (v5.1). z-10 lifts the bar's stacking context
          (tile-hero isolates it) above the panes that follow it, so its tooltips open over the desk instead of under
          the chart.
        */}
        <section
          className={clsx(
            "identity tile-hero z-10 max-lg:grid-cols-2 max-lg:items-start max-lg:gap-x-4 max-lg:px-4 max-lg:pt-4 max-lg:pb-1.5",
            PHONE_ORDER.identity,
          )}
          aria-label="Token"
        >
          {identity}
          <IdentityHero r={r} className="max-lg:col-span-2 max-lg:mt-3.5 max-lg:mb-3" />
          {/*
            Phones: the window lens sits in the header, under the change it drives, so the chart follows the header
            directly. 44px touch targets: the track loses its vertical padding, the thumb keeps its 3px inset.
          */}
          <div className="col-span-2 mb-1.5 lg:hidden">
            <LensControl primary className="h-11 w-full py-0" />
          </div>
          {pairs}
          <div className="flex min-w-0 gap-2 max-lg:hidden lg:col-[-2/-1] lg:justify-end">
            {/* Wide enough for "Watching", so the label flipping after hydration doesn't resize the pairs. */}
            <WatchButton r={r} snap={snap} className="min-w-[92px]" />
            <ShareButton r={r} largeCap={largeCap} />
          </div>
        </section>

        {/*
          No first-paint stagger (data-enter) on the panes below: they are server-rendered and already painted, and
          `.ready [data-enter]` would replay them from opacity 0 after hydration.
        */}
        <section className="feed tile-flush max-[1399px]:hidden" aria-label="Why it moved">
          {bp === "wide" ? feed : null}
        </section>

        <div className="main max-lg:contents [@media(min-width:1024px)_and_(max-height:719px)]:grid-rows-[480px_auto]" data-expanded={expanded}>
          <div ref={chartRef} className={clsx("grid min-h-0 min-w-0", PHONE_ORDER.chart)}>
            <ChartPanel r={r} levels={plan.levels} />
          </div>
          {/*
            Sticky under the 52px top bar and its top safe-area inset (--topbar-h when the chrome sets one), on the
            page colour with a hairline under it so cards scrolling beneath read as passing under a bar, not
            colliding with the tabs. The 8px band above and below keeps the 44px tabs clear of the bar's edge.
          */}
          <div
            ref={tabsRef}
            className={clsx("sticky z-20 -mx-4 bg-bg px-4 py-2 shadow-[0_1px_0_var(--line-hair)] lg:hidden", PHONE_ORDER.tabs)}
            style={{ top: "var(--topbar-h, calc(52px + env(safe-area-inset-top, 0px)))" }}
          >
            <Segmented<DeskMobileTab>
              options={[
                { value: "overview", label: "Overview" },
                { value: "why", label: "Why" },
                { value: "risk", label: "Risk" },
                { value: "holders", label: "Holders" },
              ]}
              value={mobileTab}
              onChange={pickPhoneTab}
              label="Sections"
              className="h-11 w-full py-0"
            />
          </div>
          <BottomTabs
            r={r}
            feed={bp === "wide" ? null : feed}
            showWhyTab={bp === "mid"}
            holders={holders}
            holderCount={holderCount}
            zones={zones}
            pools={pools}
            attention={attention}
          />
        </div>

        <aside className="rail tile max-lg:contents" aria-label="Flow, safety and holders">
          {rail}
        </aside>
      </main>

      {/*
        Phone action bar (below 1024px only), liquid glass like the bars around it. It sits on top of the phone tab
        bar (bottom: --mobile-nav-h, which already carries the home-indicator inset); with no tab bar (768 to
        1023px) it takes the inset itself. The page keeps ACTION_BAR_SPACE free under it (tabs-phone, page.tsx), so
        the end of the page is never covered when it comes back. Scrolling down tucks it under the tab bar
        (useBarTucked); inert while tucked, so nothing hidden takes focus or taps.
      */}
      <div
        inert={tucked}
        className={clsx(
          "fixed inset-x-0 z-30 px-4 pt-2 lg:hidden",
          "transition-[translate,opacity] duration-[var(--dur-state)] ease-[var(--ease-std)] motion-reduce:transition-none",
          tucked && "pointer-events-none translate-y-full opacity-0",
          "[background:linear-gradient(180deg,rgb(255_255_255/0.055),rgb(255_255_255/0.02)),rgb(9_9_10/0.8)] backdrop-blur-[24px] backdrop-saturate-[1.6]",
          "shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
          "[@media(prefers-reduced-transparency:reduce)]:bg-none [@media(prefers-reduced-transparency:reduce)]:bg-bg [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none",
        )}
        style={{ bottom: "var(--mobile-nav-h, 0px)", paddingBottom: "calc(8px + max(0px, env(safe-area-inset-bottom) - var(--mobile-nav-h, 0px)))" }}
      >
        <div className="mx-auto flex max-w-[600px] gap-3">
          <WatchButton r={r} snap={snap} className="h-11 flex-1 text-[15px]" />
          <ShareButton r={r} largeCap={largeCap} className="h-11 flex-1 text-[15px]" />
        </div>
      </div>
    </>
  );
}

export function WatchButton({ r, snap, className }: { r: TokenReport; snap?: Snapshot; className?: string }) {
  // On the top-bar watchlist (the site's one list), so a watched token shows in the top bar at once.
  const w = useTokenWatch(r);
  return (
    <button
      type="button"
      aria-pressed={w.watched}
      disabled={w.full}
      title={w.full ? "The watchlist holds 12 entries. Remove one in the top bar to add this token." : undefined}
      onClick={() => toggleTokenWatch(w, r.address, snap ?? snapshotOf(r))}
      className={clsx("btn btn-quiet edge-lit", className)}
    >
      {w.watched ? "Watching" : w.full ? "Watchlist full" : "Watch"}
    </button>
  );
}
