import clsx from "clsx";
import { Suspense, type CSSProperties } from "react";
import { Figure, Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { getSectorMoves, SECTOR_RULES, type SectorRow } from "@/lib/cg/markets";
import { Block, SectionHead, TAP } from "./section";
import { Logos } from "./trending";

/**
 * Sector moves: the strongest and weakest CoinGecko categories by 24h
 * market-cap change, among categories worth $1B+ with $50M+ of 24h volume.
 * Two open columns; each row a name, its three largest coins' logos, a
 * magnitude bar on one shared scale, the change and the category's cap.
 */
export function SectorMovesSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="sectors-title" className={clsx("min-w-0", className)}>
      <Suspense fallback={<SectorsSkeleton />}>
        <SectorsBody />
      </Suspense>
    </section>
  );
}

const TIP = `CoinGecko categories worth $${SECTOR_RULES.minCapUsd / 1e9}B or more with $${SECTOR_RULES.minVolumeUsd / 1e6}M or more of 24h volume, leaving out portfolios, ecosystems, stablecoins, wrapped, bridged, staked and tokenized lists. The change is the category's 24h market-cap change as CoinGecko reports it. Bars share one scale, set by the largest move shown.`;

function Head({ considered }: { considered?: number }) {
  return (
    <SectionHead
      id="sectors-title"
      title="Sector moves"
      desc="CoinGecko categories that led and lagged over 24h."
      aside={
        <>
          {considered ? (
            <span>
              <span className="num text-ink-2">{considered}</span> categories, CoinGecko
            </span>
          ) : null}
          <Term tip={TIP} align="right" className={TAP}>
            Method
          </Term>
        </>
      }
    />
  );
}

async function SectorsBody() {
  const s = await getSectorMoves();
  if (s.status !== "ok" || !s.strongest.length) {
    return (
      <>
        <Head />
        <p className="mt-6 text-[15px] leading-[22px] text-ink-3">CoinGecko&rsquo;s category moves didn&rsquo;t load just now.</p>
      </>
    );
  }
  const max = Math.max(...[...s.strongest, ...s.weakest].map((r) => Math.abs(r.change24h)), 0.1);
  return (
    <>
      <Head considered={s.considered} />
      <div className="mt-8 grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-2">
        <Column title="Strongest" rows={s.strongest} max={max} />
        <Column title="Weakest" rows={s.weakest} max={max} />
      </div>
    </>
  );
}

function Column({ title, rows, max }: { title: string; rows: SectorRow[]; max: number }) {
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-[minmax(0,1fr)_120px_72px_72px] items-end gap-x-4 pb-2 text-label text-ink-3 max-sm:grid-cols-[minmax(0,1fr)_72px]">
        <h3 className="text-[17px] leading-6 font-semibold text-ink">{title}</h3>
        <span className="max-sm:hidden" />
        <span className="text-right">24h</span>
        <span className="text-right max-sm:hidden">Cap</span>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <a
              href={r.href}
              target="_blank"
              rel="noreferrer noopener"
              className="grid min-h-[56px] grid-cols-[minmax(0,1fr)_120px_72px_72px] items-center gap-x-4 py-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] transition-colors duration-100 hover:bg-[var(--ov-1)] focus-visible:shadow-[var(--ring-focus)] max-sm:grid-cols-[minmax(0,1fr)_72px]"
              aria-label={`${r.name} on CoinGecko`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Logos urls={r.top3} slot />
                <span className="min-w-0 truncate text-[15px] leading-5 text-ink">{r.name}</span>
              </span>
              <Bar v={r.change24h} max={max} />
              <Signed value={r.change24h} className="num-15 text-right" />
              <Figure value={r.marketCap} size={14} className="text-right text-ink-2 max-sm:hidden" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A magnitude bar on the shared scale, in the move's muted tone. */
function Bar({ v, max }: { v: number; max: number }) {
  const p = Math.min(1, Math.abs(v) / max);
  return (
    <span className="relative block h-1.5 rounded-[3px] bg-[rgb(226_222_215/0.07)] max-sm:hidden" aria-hidden>
      <span
        className={clsx("absolute inset-y-0 left-0 rounded-[3px]", v >= 0 ? "bg-up-mute" : "bg-down-mute")}
        style={{ width: `max(2px, calc(100% * var(--p)))`, "--p": p.toFixed(3) } as CSSProperties}
      />
    </span>
  );
}

function SectorsSkeleton() {
  return (
    <div aria-busy="true">
      <Head />
      <div className="mt-8 grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-2">
        {[0, 1].map((k) => (
          <div key={k}>
            <Block className="h-6 w-28" />
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="mt-2 flex h-[48px] items-center gap-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
                <Block className="h-4 flex-1" />
                <Block className="h-1.5 w-[120px] max-sm:hidden" />
                <Block className="h-4 w-14" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
