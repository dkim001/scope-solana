import clsx from "clsx";
import { Fragment, type ReactNode } from "react";
import { ExternalLink } from "@/components/ui/primitives";
import { compactParts, fmtCompactUsd } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { fmtPct } from "@/lib/format";
import { dexName } from "@/lib/analysis/catalysts";
import type { TokenReport } from "@/lib/report";
import { FlowSection, SellSizeSection } from "./pulse";
import { SafetySection } from "./risk-sheet";
import { HoldersSection } from "./holders-panel";
import { PerformanceSection } from "./perf-strip";
import { KolsSection } from "./kols-panel";
import { PerpsPanel } from "./perps-panel";
import { PHONE_ORDER, RAIL_HEAD, RAIL_SECTION, phoneTab } from "./tabs-phone";
import { KeyRead, pickLead } from "./key-read";
import { Fold } from "./rail-fold";
import { QUIET, railScores, type RailKey } from "./rail-rank";
import { isLargeCap } from "@/lib/share/large-cap";

/**
 * The token rail (v5.1): dynamic and unequal. A lead "key read" (the single
 * most important fact right now, in large type) sits on top, then the
 * sections in order of how much they matter for this token today
 * (rail-rank's fixed rules: a flagged check lifts Safety, a lopsided day lifts
 * Flow, a thin pool lifts Sell size...), and low-value sections fold to one
 * line. Large caps (wrapped SOL, majors, CoinGecko's top 200, or more than $5M
 * of liquidity) get no Sell size section and no exit-check lead.
 *
 * Server-rendered and passed into the workspace's `.rail` tile inside
 * <Suspense>: it waits on the page's CoinGecko rank lookup (lib/share/rank). On
 * phones the rail dissolves (display: contents) and each section becomes its
 * own tile under the segmented tab that owns it (spec 6.4).
 */
export async function Rail({ r, rank: rankP }: { r: TokenReport; rank: Promise<number | null> }) {
  const rank = await rankP;
  const large = isLargeCap(r, rank);
  const score = railScores(r, large);
  const quiet = (k: RailKey) => score[k] <= QUIET;
  const sec = (tab: Parameters<typeof phoneTab>[0]) => clsx(RAIL_SECTION, phoneTab(tab));
  const lead = pickLead(r, large);

  const sections: { key: RailKey; node: ReactNode }[] = [
    { key: "perf", node: <PerformanceSection r={r} className={sec("overview")} /> },
    { key: "flow", node: <FlowSection r={r} className={sec("overview")} /> },
    { key: "kols", node: <KolsSection r={r} className={sec("overview")} /> },
    { key: "perps", node: <PerpsPanel r={r} className={sec("overview")} /> },
    { key: "safety", node: <SafetySection risk={r.risk} quiet={quiet("safety")} stated={lead?.checkId} className={sec("risk")} /> },
    { key: "tokenomics", node: <TokenomicsSection r={r} folded={quiet("tokenomics")} className={sec("risk")} /> },
    { key: "holders", node: <HoldersSection r={r} className={sec("holders")} /> },
    ...(large ? [] : [{ key: "sell" as const, node: <SellSizeSection r={r} folded={quiet("sell")} className={sec("overview")} /> }]),
  ];
  // Stable sort: equal scores keep the order above.
  const ordered = sections.map((s, i) => ({ ...s, i })).sort((a, b) => score[b.key] - score[a.key] || a.i - b.i);

  return (
    <>
      <KeyRead lead={lead} className={sec("overview")} />
      {ordered.map((s) => (
        <Fragment key={s.key}>{s.node}</Fragment>
      ))}
      <RailFooter r={r} />
    </>
  );
}

/** The rail while its rank streams in: the lead's shape, then a section's. Same frame, so nothing jumps. */
export function RailSkeleton() {
  return (
    <div className="grid gap-4 p-4 max-lg:hidden" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-[18px] w-24" />
      <div className="skeleton h-14 w-full" />
      <div className="skeleton h-[18px] w-4/5" />
      <div className="skeleton mt-4 h-5 w-32" />
      <div className="grid grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="grid gap-1">
            <div className="skeleton h-[18px] w-8" />
            <div className="skeleton h-6 w-16" />
          </div>
        ))}
      </div>
      <div className="skeleton mt-4 h-5 w-36" />
      <div className="skeleton h-24 w-full" />
    </div>
  );
}

/** A plain count with a unit: 88.9T, 1.02B, 412K. */
function compactCount(v: number): string {
  const { num, unit } = compactParts(v);
  return `${num}${unit}`;
}

type TkCell = { key: string; label: ReactNode; value: ReactNode; word?: boolean };

/**
 * Rail section 3: facts that appear nowhere else on the desk, in an open
 * two-column grid (label over value, no boxes and no bars). An odd count
 * drops the main DEX (Flow's head already names it), so no cell is orphaned.
 */
export function TokenomicsSection({ r, folded = false, className }: { r: TokenReport; folded?: boolean; className?: string }) {
  let cells: TkCell[] = [];
  const mc = r.marketCap;
  const fdv = r.market?.fdvUsd ?? null;
  // When the hero is an FDV, an FDV cell would repeat it; when the supply is fully circulating, FDV equals the hero.
  if (!r.mcIsFdv && fdv != null && fdv > 0 && mc != null && mc > 0) {
    const share = Math.min(1, mc / fdv);
    if (share < 0.99) {
      cells.push({
        key: "fdv",
        label: <Term tip="Fully diluted value: price times total supply, including tokens not yet circulating.">FDV</Term>,
        value: fmtCompactUsd(fdv),
      });
    }
    cells.push({
      key: "circ",
      label: <Term tip="Share of the total supply in circulation: market cap over fully diluted value. At 100%, FDV equals the market cap.">Circulating</Term>,
      value: share >= 0.99 ? "100%" : fmtPct(share * 100, { signed: false, digits: 0 }),
    });
  }
  if (r.supply != null && Number.isFinite(r.supply) && r.supply > 0) cells.push({ key: "supply", label: "Total supply", value: compactCount(r.supply) });
  if (r.pools.length) cells.push({ key: "pools", label: "Pools", value: r.poolsTruncated ? `${r.pools.length}+` : String(r.pools.length) });
  const locked = r.mainPool?.lockedLiquidityPct;
  if (locked != null && Number.isFinite(locked)) {
    cells.push({
      key: "lp",
      label: <Term tip="Share of the main pool's liquidity tokens that are locked or burned, per GeckoTerminal. Locked liquidity can't be pulled out at once.">LP locked</Term>,
      value: fmtPct(locked, { signed: false, digits: 0 }),
    });
  }
  if (r.mainPool) cells.push({ key: "dex", label: "Main DEX", value: dexName(r.mainPool.dex), word: true });
  if (cells.length > 1 && cells.length % 2 === 1) cells = cells.filter((c) => c.key !== "dex");
  if (!cells.length) return null;

  const grid = (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 pt-1">
      {cells.map((c, i) => (
        <div key={c.key} className="grid min-w-0 content-start gap-1">
          <dt className="text-label text-ink-3">{c.label}</dt>
          {/* The first figure (FDV or circulating share) is the one that matters; the rest are reference. */}
          <dd className={clsx("truncate", c.word ? "text-cell leading-6 font-medium text-ink-2" : i === 0 ? "num num-17 text-ink" : "num num-15 text-ink-2")}>{c.value}</dd>
        </div>
      ))}
    </dl>
  );
  if (folded) {
    const circ = cells.find((c) => c.key === "circ");
    const supply = cells.find((c) => c.key === "supply");
    const summary = [circ ? `${circ.value} circulating` : null, supply ? `${supply.value} supply` : null].filter(Boolean).join(", ");
    return (
      <Fold id="tokenomics-title" title="Tokenomics" summary={summary || undefined} className={className}>
        {grid}
      </Fold>
    );
  }
  return (
    <section className={className} aria-labelledby="tokenomics-title">
      <header className={RAIL_HEAD}>
        <h3 id="tokenomics-title">Tokenomics</h3>
      </header>
      {grid}
    </section>
  );
}

/** The rail's footer row (not a section): where to look next. */
export function RailFooter({ r }: { r: TokenReport }) {
  const links = [
    { label: "Solscan", href: `https://solscan.io/token/${r.address}` },
    r.info?.coingeckoId ? { label: "CoinGecko", href: `https://www.coingecko.com/en/coins/${r.info.coingeckoId}` } : null,
    { label: "GeckoTerminal", href: r.mainPool ? `https://www.geckoterminal.com/solana/pools/${r.mainPool.address}` : `https://www.geckoterminal.com/solana/tokens/${r.address}` },
    { label: "Trade on Jupiter", href: `https://jup.ag/swap/SOL-${r.address}` },
  ].filter((l): l is { label: string; href: string } => l != null);
  return (
    // Phones: a two-by-two grid of quiet 44px link plates, so each is an easy tap.
    <div className={clsx("flex flex-wrap gap-x-5 gap-y-2 px-4 py-4 text-cell max-lg:grid max-lg:grid-cols-2 max-lg:gap-2 max-lg:p-0", PHONE_ORDER.footer)}>
      {links.map((l) => (
        <ExternalLink
          key={l.label}
          href={l.href}
          className="max-lg:flex max-lg:h-11 max-lg:items-center max-lg:justify-between max-lg:rounded-[10px] max-lg:bg-white/[0.035] max-lg:px-3.5 max-lg:text-[15px] max-lg:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
        >
          {l.label}
        </ExternalLink>
      ))}
    </div>
  );
}
