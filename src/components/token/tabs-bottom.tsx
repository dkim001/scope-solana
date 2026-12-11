"use client";

import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { CategoryTabs, type TabSpec } from "@/components/ui/controls";
import type { TokenReport } from "@/lib/report";
import { useDeskState, type DeskMobileTab } from "./desk-state";
import { TradesPanel, useWindowTrades } from "./tabs-trades";
import { PHONE_ORDER } from "./tabs-phone";
import { RegNote } from "./rail-marks";
import { buildEntries } from "@/components/chart/catalyst-index";

/**
 * The bottom tabs under the chart (spec 6.3; v4.1 6.20: the recessed M1F
 * frame, D6 thick-thin tabs, an edge-lit Expand with its keycap): Why it moved (only
 * at 1024 to 1399px, where the feed column is hidden, and first there),
 * Large trades, Top holders, Trading zones, Pools and Attention. Tabs with no
 * data are not rendered, and the first one left is the default.
 *
 * Every panel is rendered once. On the desk only the selected panel shows; on
 * phones the tab bar hides, the frame dissolves and each panel becomes its
 * own tile under the segmented tab that owns it (spec 6.4).
 */

export type PanelId = "why" | "trades" | "holders" | "zones" | "pools" | "attention";

const PHONE_GROUP: Record<PanelId, DeskMobileTab> = {
  why: "why",
  trades: "overview",
  pools: "overview",
  attention: "overview",
  holders: "holders",
  zones: "holders",
};

const TITLE: Record<PanelId, string> = {
  why: "Why it moved",
  trades: "Large trades",
  holders: "Top holders",
  zones: "Trading zones",
  pools: "Pools",
  attention: "Attention",
};

export function BottomTabs({
  r,
  feed,
  showWhyTab,
  holders,
  holderCount,
  zones,
  pools,
  attention,
}: {
  r: TokenReport;
  /** The catalyst feed, when this pane hosts it (below 1400px). */
  feed: ReactNode | null;
  /** True at 1024 to 1399px, where the feed column is hidden. */
  showWhyTab: boolean;
  holders?: ReactNode;
  holderCount: number | null;
  zones?: ReactNode;
  pools?: ReactNode;
  attention: ReactNode;
}) {
  const { mobileTab, expanded, setExpanded } = useDeskState();
  const { inWindow } = useWindowTrades(r);
  const [picked, setPicked] = useState<PanelId | null>(null);
  const whalesFailed = r.coverage.degraded.includes("whales");

  const has: Record<PanelId, boolean> = {
    why: feed != null,
    // A failed large-trades read keeps its tab and says so, instead of the tab silently disappearing.
    trades: r.whaleTrades.length > 0 || whalesFailed,
    holders: holders != null,
    zones: zones != null,
    pools: pools != null,
    attention: true,
  };
  const tabs: TabSpec<PanelId>[] = [];
  // A count of 0 would drop the tab (CategoryTabs), so an empty window shows the tab without a count.
  if (showWhyTab && has.why) tabs.push({ id: "why", label: TITLE.why, count: buildEntries(r.catalysts).length || null });
  if (has.trades) tabs.push({ id: "trades", label: TITLE.trades, count: inWindow.length || null });
  if (has.holders) tabs.push({ id: "holders", label: TITLE.holders, count: holderCount || null });
  if (has.zones) tabs.push({ id: "zones", label: TITLE.zones });
  // "20+" when the pool list was cut off at its page size, as Tokenomics writes it.
  const poolCount = r.pools.length ? `${r.pools.length.toLocaleString("en-US")}${r.poolsTruncated ? "+" : ""}` : null;
  if (has.pools) {
    tabs.push({
      id: "pools",
      label: poolCount ? (
        <>
          {TITLE.pools}
          <span className="count">{poolCount}</span>
        </>
      ) : (
        TITLE.pools
      ),
    });
  }
  tabs.push({ id: "attention", label: TITLE.attention });
  const active: PanelId = picked && tabs.some((t) => t.id === picked) ? picked : tabs[0].id;

  const content: Record<PanelId, ReactNode> = {
    why: feed,
    trades: r.whaleTrades.length ? (
      <TradesPanel r={r} />
    ) : whalesFailed ? (
      // Phones: the note's own 16px inset lines its text up with the card title.
      <div className="px-4 py-3 max-lg:px-0 max-lg:pt-0 max-lg:pb-1">
        <RegNote>Large trades didn&apos;t load from CoinGecko. Reload in a minute to retry.</RegNote>
      </div>
    ) : null,
    holders,
    zones,
    pools,
    attention,
  };
  const order: PanelId[] = ["why", "trades", "pools", "attention", "holders", "zones"];

  return (
    <section className="tile-frame max-lg:contents" aria-label="Details">
      <div className="pane-head max-lg:hidden">
        <CategoryTabs tabs={tabs} value={active} onChange={setPicked} variant="detail" label="Details" className="min-w-0" />
        <div className="tools">
          {/* An edge-lit control (D17) carrying its keycap (D18), Raycast style. */}
          <button
            type="button"
            className="btn btn-quiet sm edge-lit gap-2 pl-1 text-label"
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
            title="Give the tables more room (E)"
          >
            <kbd>E</kbd>
            {expanded ? "Collapse" : "Expand"}
          </button>
        </div>
      </div>
      {order.map((id) => {
        if (!has[id]) return null;
        const onDesk = id === active && (id !== "why" || showWhyTab);
        const onPhone = mobileTab === PHONE_GROUP[id];
        const why = id === "why";
        return (
          <div
            key={id}
            role="tabpanel"
            aria-label={TITLE[id]}
            className={clsx(
              why ? "flex min-h-0 flex-1 flex-col" : "pane-body",
              !onDesk && "lg:hidden",
              why && "min-[1400px]:hidden",
              !onPhone && "max-lg:hidden",
              "max-lg:flex-none",
              PHONE_ORDER.tables,
            )}
          >
            <div className={clsx(why && "flex min-h-0 flex-1 flex-col", "max-lg:tile-frame")}>
              {why ? null : (
                <div className="pane-head lg:hidden">
                  <h2 className="pane-title">
                    {TITLE[id]}
                    {id === "trades" && inWindow.length ? <span className="count">{inWindow.length}</span> : null}
                    {id === "holders" && holderCount ? <span className="count">{holderCount}</span> : null}
                    {id === "pools" && poolCount ? <span className="count">{poolCount}</span> : null}
                  </h2>
                </div>
              )}
              {content[id]}
            </div>
          </div>
        );
      })}
    </section>
  );
}
