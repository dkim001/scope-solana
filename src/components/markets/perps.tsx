import clsx from "clsx";
import { Suspense } from "react";
import { Figure, Price, Signed } from "@/components/ui/figure";
import { TokenAvatar } from "@/components/ui/primitives";
import { getMarketUniverse } from "@/lib/cg/movers";
import { Term } from "@/components/ui/viz";
import { fundingWords, getHlPerps, HL_SOURCE, type HlPerp } from "@/lib/hyperliquid";
import { Block, hhmm, SectionHead, TAP } from "./section";

/**
 * Perpetuals (v5): perps context from Hyperliquid's public API next to
 * CoinGecko's spot data. Three open stats (total open interest, the most
 * crowded long and short by funding among liquid perps), then the twelve
 * largest perps by open interest as one-line rows, each with its token's
 * CoinGecko logo when the symbol matches a top-250 coin (the largest by
 * market cap wins a shared symbol). Funding is the current
 * hourly rate annualised; Hyperliquid's baseline is 10.95% a year, so the
 * interesting numbers are the ones far above it or below zero.
 */
export function PerpsSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="perps-title" className={clsx("min-w-0", className)}>
      <Suspense fallback={<PerpsSkeleton />}>
        <PerpsBody />
      </Suspense>
    </section>
  );
}

const BASELINE_APR = 10.95;
const LIQUID_OI = 5_000_000;
const METHOD = `Perpetual futures on Hyperliquid, read from its public API. Funding is paid every hour; the figure is the current hourly rate times 24 times 365, a snapshot rather than a forecast. ${BASELINE_APR}% a year is Hyperliquid's baseline (its interest component), so funding well above it means longs are crowded and below zero means shorts are. Open interest is contracts open, converted to USD at the mark price. "Most crowded" only considers perps with $${LIQUID_OI / 1e6}M or more of open interest. Coins quoted per 1,000 tokens (kBONK, kPEPE) are shown under their token's name.`;

function Head({ asOf }: { asOf?: number }) {
  return (
    <SectionHead
      id="perps-title"
      title="Perpetuals"
      desc="Open interest, funding and volume on Hyperliquid."
      aside={
        <>
          {asOf ? (
            <span>
              Perps data from{" "}
              <a href={HL_SOURCE.url} target="_blank" rel="noreferrer noopener" className={clsx("relative text-ink-2 hover:text-ink", TAP)}>
                Hyperliquid
              </a>
              , as of <span className="num text-ink-2">{hhmm(asOf)}</span> UTC
            </span>
          ) : null}
          <Term tip={METHOD} align="right" className={TAP}>
            Method
          </Term>
        </>
      }
    />
  );
}

/** CoinGecko logos by symbol from the top 250 (shared cache entry with the movers band; no extra call). */
async function logosBySymbol(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uni = await getMarketUniverse();
  if (uni.status !== "ok") return out;
  for (const c of uni.coins) if (c.image && !out.has(c.symbol)) out.set(c.symbol, c.image);
  return out;
}

async function PerpsBody() {
  const [d, logos] = await Promise.all([getHlPerps(), logosBySymbol()]);
  if (d.status !== "ok" || !d.perps.length) {
    return (
      <>
        <Head />
        <p className="mt-6 text-[15px] leading-[22px] text-ink-3">Hyperliquid&rsquo;s perps data didn&rsquo;t load just now.</p>
      </>
    );
  }
  const totalOi = d.perps.reduce((s, p) => s + p.openInterestUsd, 0);
  const liquid = d.perps.filter((p) => p.openInterestUsd >= LIQUID_OI);
  const crowdedLong = [...liquid].sort((a, b) => b.fundingApr - a.fundingApr)[0] ?? null;
  const crowdedShort = [...liquid].sort((a, b) => a.fundingApr - b.fundingApr)[0] ?? null;
  const rows = d.perps.slice(0, 12);
  return (
    <>
      <Head asOf={d.asOf} />
      <dl className="mt-8 grid grid-cols-1 gap-x-16 gap-y-8 max-sm:gap-y-6 sm:grid-cols-3">
        <Stat label="Open interest, all perps">
          <Figure value={totalOi} size={32} className="text-ink-hi" />
          <span className="text-cell text-ink-3">
            across <span className="num text-ink-2">{d.perps.length}</span> perps
          </span>
        </Stat>
        <Stat label="Most crowded long">{crowdedLong ? <Crowd p={crowdedLong} logo={logos.get(crowdedLong.symbol.toUpperCase()) ?? null} /> : <span className="text-cell text-ink-3">None above the bar</span>}</Stat>
        <Stat label="Most crowded short">{crowdedShort ? <Crowd p={crowdedShort} logo={logos.get(crowdedShort.symbol.toUpperCase()) ?? null} /> : <span className="text-cell text-ink-3">None above the bar</span>}</Stat>
      </dl>
      <PhoneRows rows={rows} logos={logos} />
      <div className="mt-10 max-sm:hidden" role="table" aria-label="Largest Hyperliquid perps by open interest">
        <div role="row" className="grid grid-cols-[minmax(0,1fr)_110px_80px_120px_110px_110px] items-end gap-x-4 pb-2 text-label text-ink-3 max-md:grid-cols-[minmax(0,1fr)_90px_100px]">
          <span role="columnheader">Perp</span>
          <span role="columnheader" className="text-right max-md:hidden">
            Mark
          </span>
          <span role="columnheader" className="text-right">
            24h
          </span>
          <span role="columnheader" className="text-right">
            <Term tip={METHOD} align="right" underline={false}>
              Funding, a year
            </Term>
          </span>
          <span role="columnheader" className="text-right max-md:hidden">
            Open interest
          </span>
          <span role="columnheader" className="text-right max-md:hidden">
            Volume 24h
          </span>
        </div>
        {rows.map((p) => (
          <div
            key={p.coin}
            role="row"
            className="grid min-h-[56px] grid-cols-[minmax(0,1fr)_110px_80px_120px_110px_110px] items-center gap-x-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] max-md:grid-cols-[minmax(0,1fr)_90px_100px]"
          >
            <span role="cell" className="flex min-w-0 items-center gap-3">
              <TokenAvatar src={logos.get(p.symbol.toUpperCase()) ?? null} symbol={p.symbol} size={28} />
              <span className="truncate text-[15px] leading-5 font-semibold text-ink">{p.symbol}</span>
              <span className="truncate text-label text-ink-3 max-sm:hidden">
                {p.perUnit > 1 ? `per 1,000, ` : ""}up to <span className="num">{p.maxLeverage}</span>x
              </span>
            </span>
            <span role="cell" className="text-right max-md:hidden">
              <Price v={p.markPx} size={14} className="text-ink-2" />
            </span>
            <span role="cell" className="text-right">
              {p.change24h != null ? <Signed value={p.change24h} className="num-14" /> : null}
            </span>
            <span role="cell" className="text-right">
              <FundingFigure apr={p.fundingApr} />
            </span>
            <span role="cell" className="text-right max-md:hidden">
              <Figure value={p.openInterestUsd} size={14} className="text-ink" />
            </span>
            <span role="cell" className="text-right max-md:hidden">
              <Figure value={p.volume24hUsd} size={14} className="text-ink-2" />
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * Phones (under 640px): the same twelve perps as two-line rows instead of a
 * table. Line one: logo, symbol and its leverage cap, then the mark price and
 * 24h change. Line two: open interest and volume, then the annualised funding.
 */
function PhoneRows({ rows, logos }: { rows: HlPerp[]; logos: Map<string, string> }) {
  return (
    <div className="mt-8 sm:hidden">
      <p className="flex items-baseline justify-between gap-4 pb-2 text-label text-ink-3">
        <span>Largest by open interest</span>
        <span>Price, 24h, funding a year</span>
      </p>
      <ul aria-label="Largest Hyperliquid perps by open interest">
        {rows.map((p) => (
          <li key={p.coin} className="grid min-h-[68px] grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
            <span className="row-span-2 self-center">
              <TokenAvatar src={logos.get(p.symbol.toUpperCase()) ?? null} symbol={p.symbol} size={32} />
            </span>
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-[15px] leading-5 font-semibold text-ink">{p.symbol}</span>
              <span className="shrink-0 text-label text-ink-3">
                <span className="num">{p.maxLeverage}</span>x{p.perUnit > 1 ? ", per 1,000" : ""}
              </span>
            </span>
            <span className="flex items-baseline justify-end gap-2.5 whitespace-nowrap">
              <Price v={p.markPx} size={15} className="text-ink-2" />
              {p.change24h != null ? <Signed value={p.change24h} className="num-15 min-w-[54px] text-right" /> : null}
            </span>
            <span className="min-w-0 truncate text-label text-ink-3">
              <Figure value={p.openInterestUsd} size={13} className="text-ink-2" /> open, <Figure value={p.volume24hUsd} size={13} className="text-ink-2" /> vol
            </span>
            <span className="text-right text-label whitespace-nowrap text-ink-3">
              <FundingPhone apr={p.fundingApr} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Funding on a phone row, worded so who pays is visible without a hover: "Longs pay 64.2%", "Shorts pay 4.9%"
 * (the words carry the direction, so the figure is the size of the payment), "Funding flat 0.2%" near zero.
 */
function FundingPhone({ apr }: { apr: number }) {
  const words = fundingWords(apr);
  const tone = apr < 0 || apr > BASELINE_APR * 3 ? "text-ink-hi" : "text-ink-2";
  const a = Math.abs(apr);
  return (
    <>
      {words === "Funding flat" ? "Funding" : words.split(" ").slice(0, 2).join(" ")}{" "}
      <span className={clsx("num num-13", tone)}>
        {words === "Funding flat" && apr < 0 ? "\u2212" : ""}
        {a.toFixed(a >= 100 ? 0 : 1)}%
      </span>
    </>
  );
}

/** Funding in neutral ink (colour stays for price moves); the words beside it say who pays. Far from the baseline it reads brighter. */
function FundingFigure({ apr, size = 14 }: { apr: number; size?: 13 | 14 }) {
  const tone = apr < 0 || apr > BASELINE_APR * 3 ? "text-ink-hi" : "text-ink-2";
  return (
    <span className={clsx("num", size === 13 ? "num-13" : "num-14", tone)} title={fundingWords(apr)}>
      {apr < 0 ? "−" : ""}
      {Math.abs(apr).toFixed(Math.abs(apr) >= 100 ? 0 : 1)}%
    </span>
  );
}

function Crowd({ p, logo }: { p: HlPerp; logo: string | null }) {
  return (
    <>
      <span className="flex items-center gap-3">
        <TokenAvatar src={logo} symbol={p.symbol} size={32} />
        <span className="text-[28px] leading-8 font-semibold text-ink-hi">{p.symbol}</span>
        <FundingFigure apr={p.fundingApr} />
      </span>
      <span className="text-cell text-ink-3">
        {fundingWords(p.fundingApr)}, <Figure value={p.openInterestUsd} size={14} className="text-ink-2" /> open
      </span>
    </>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <dt className="text-label text-ink-3">{label}</dt>
      <dd className="flex min-w-0 flex-col gap-1">{children}</dd>
    </div>
  );
}

function PerpsSkeleton() {
  return (
    <div aria-busy="true">
      <Head />
      <div className="mt-8 grid grid-cols-3 gap-16">
        {[0, 1, 2].map((i) => (
          <Block key={i} className="h-16" />
        ))}
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="mt-2 flex h-[48px] items-center gap-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
          <Block className="h-4 flex-1" />
          <Block className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}
