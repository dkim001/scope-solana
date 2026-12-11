import clsx from "clsx";
import { Suspense, type ReactNode } from "react";
import { Figure, Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { getMarketsOverview, type Breadth } from "@/lib/cg/markets";
import { Block, TAP } from "./section";
import styles from "./markets.module.css";

/**
 * Four self-explanatory highlight cards under the heat map (Kraken and
 * Coinbase's pattern): the crypto market cap with its 24h change, Bitcoin's
 * dominance as a share bar, breadth of the top 100 as an advancing/declining
 * split with counts, and CoinGecko's fear and greed index. Each label says
 * exactly what the card is; each foot says the window and the source. The
 * sentence of the day carries the gist above the map; these carry the detail.
 */
export function Highlights() {
  return (
    <Suspense fallback={<HighlightsSkeleton />}>
      <HighlightsBody />
    </Suspense>
  );
}

const CARD = "relative flex min-w-0 flex-col rounded-[14px] bg-[rgb(255_255_255/0.018)] p-5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)] max-sm:p-4";

function Card({ label, children, foot, className }: { label: ReactNode; children: ReactNode; foot?: ReactNode; className?: string }) {
  return (
    <li className={clsx(CARD, className)}>
      <h3 className="text-[14px] leading-5 font-medium text-ink-2">{label}</h3>
      <div className="mt-3 flex min-w-0 flex-1 flex-col">{children}</div>
      {foot ? <p className="mt-4 text-label text-ink-3">{foot}</p> : null}
    </li>
  );
}

function Missing({ what }: { what: string }) {
  return <p className="text-[15px] leading-[22px] text-ink-3">{what} didn&rsquo;t load from CoinGecko just now.</p>;
}

const pct1 = (v: number) => `${v.toFixed(1)}%`;

async function HighlightsBody() {
  const o = await getMarketsOverview();
  const g = o.global;
  return (
    <ul className={clsx("grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4", styles.rail)} aria-label="Market highlights">
      <Card label="Crypto market cap" foot="All coins, CoinGecko">
        {g.totalMarketCapUsd != null ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Figure value={g.totalMarketCapUsd} size={32} hero />
              {g.marketCapChange24h != null ? (
                <span className="text-[15px] leading-5">
                  <Signed value={g.marketCapChange24h} className="num-17" />
                  <span className="ml-1.5 text-label text-ink-3">24h</span>
                </span>
              ) : null}
            </div>
            {g.totalVolumeUsd != null ? (
              <dl className="mt-auto grid grid-cols-2 gap-x-4 pt-4">
                <div className="min-w-0">
                  <dt className="text-label text-ink-3">24h volume</dt>
                  <dd className="mt-0.5">
                    <Figure value={g.totalVolumeUsd} size={15} className="text-ink" />
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-label text-ink-3">
                    <Term tip="The 24h trading volume of all coins divided by their total market cap, both CoinGecko's." align="center" side="top" className={TAP}>
                      Volume to cap
                    </Term>
                  </dt>
                  <dd className="num num-15 mt-0.5 text-ink">{pct1((g.totalVolumeUsd / g.totalMarketCapUsd) * 100)}</dd>
                </div>
              </dl>
            ) : null}
          </>
        ) : (
          <Missing what="The total market cap" />
        )}
      </Card>

      <Card
        label={
          <Term tip="Each coin's share of the total crypto market cap. BTC's share is CoinGecko's own figure; ETH's is its market cap over the total." className={TAP}>
            Bitcoin dominance
          </Term>
        }
        foot="Share of all crypto, CoinGecko"
      >
        {o.btcShare != null ? <Dominance btc={o.btcShare} eth={o.ethShare} /> : <Missing what="Bitcoin's share" />}
      </Card>

      <Card
        label={
          <Term tip="The top 100 coins by market cap after leaving out stablecoins, wrapped, staked and tokenized assets, and coins with under $500K of 24h volume. A coin counts as advancing when its 24h price change is above zero." align="left" className={TAP}>
            Breadth, top 100 coins
          </Term>
        }
        foot={o.breadth && !o.breadth.listsLoaded ? "24h, CoinGecko. Exclusion lists didn't load; name rules stood in" : "24h price change, CoinGecko"}
      >
        {o.breadth ? <BreadthSplit b={o.breadth} /> : <Missing what="The top 100" />}
      </Card>

      <Card label="Fear and greed" foot="CoinGecko's index, 0 to 100, today">
        {g.fearGreed ? <FearGreed value={g.fearGreed.value} label={g.fearGreed.label} /> : <Missing what="The index" />}
      </Card>
    </ul>
  );
}

/** BTC's share as the big figure, then a three-part share bar in neutral ink (never up/down colours). */
function Dominance({ btc, eth }: { btc: number; eth: number | null }) {
  const e = eth != null && eth > 0 && btc + eth < 100 ? eth : null;
  const rest = Math.max(0, 100 - btc - (e ?? 0));
  const parts = [
    { k: "BTC", v: btc, c: "rgb(226 222 215 / 0.88)" },
    ...(e != null ? [{ k: "ETH", v: e, c: "rgb(226 222 215 / 0.42)" }] : []),
    { k: e != null ? "Others" : "Everything else", v: rest, c: "rgb(226 222 215 / 0.14)" },
  ];
  return (
    <>
      <span className="num num-32 text-ink-hi">{pct1(btc)}</span>
      <div className="mt-auto pt-4">
        <div className="flex h-1.5 gap-[2px] overflow-hidden rounded-[3px]" role="img" aria-label={parts.map((p) => `${p.k} ${pct1(p.v)}`).join(", ")}>
          {parts.map((p) => (
            <span key={p.k} className="h-full first:rounded-l-[3px] last:rounded-r-[3px]" style={{ flexGrow: Math.max(p.v, 0.5), flexBasis: 0, background: p.c }} />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 text-label text-ink-3">
          {parts.map((p) => (
            <span key={p.k}>
              {p.k} <span className="num text-ink-2">{pct1(p.v)}</span>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

/** Advancing against declining, Finviz-style: two counts on one split bar. */
function BreadthSplit({ b }: { b: Breadth }) {
  const upShare = b.total ? (b.up / b.total) * 100 : 0;
  const lead = b.up === b.down ? "Even" : b.up > b.down ? "More rising" : "More falling";
  return (
    <>
      <div className="flex items-baseline gap-3">
        <span className="num num-32 text-ink-hi">
          {b.up}
          <span className="text-ink-quiet"> / </span>
          {b.down}
        </span>
        <span className="text-[15px] leading-5 text-ink-2">{lead}</span>
      </div>
      <div className="mt-auto pt-4">
        <div
          className="flex h-1.5 gap-[2px] overflow-hidden rounded-[3px]"
          role="img"
          aria-label={`${b.up} advancing, ${b.down} declining${b.flat ? `, ${b.flat} unchanged` : ""}, of ${b.total}`}
        >
          {b.up ? <span className="h-full rounded-l-[3px] bg-up/85" style={{ flexGrow: b.up, flexBasis: 0 }} /> : null}
          {b.flat ? <span className="h-full bg-[rgb(226_222_215/0.2)]" style={{ flexGrow: b.flat, flexBasis: 0 }} /> : null}
          {b.down ? <span className="h-full rounded-r-[3px] bg-down/85" style={{ flexGrow: b.down, flexBasis: 0 }} /> : null}
        </div>
        <div className="mt-2 flex justify-between gap-3 text-label text-ink-3">
          <span>
            Advancing <span className="num text-up">{b.up}</span> <span className="num">({Math.round(upShare)}%)</span>
          </span>
          {b.flat ? (
            <span className="max-sm:hidden">
              Flat <span className="num text-ink-2">{b.flat}</span>
            </span>
          ) : null}
          <span>
            Declining <span className="num text-down">{b.down}</span>
          </span>
        </div>
      </div>
    </>
  );
}

/** The index value, CoinGecko's own word for it, and a 0-100 track with one needle. */
function FearGreed({ value, label }: { value: number; label: string }) {
  const at = Math.max(0, Math.min(100, value));
  return (
    <>
      <div className="flex items-baseline gap-3">
        <span className="num num-32 text-ink-hi">{Math.round(value)}</span>
        <span className="text-[15px] leading-5 text-ink-2">{label}</span>
      </div>
      <div className="mt-auto pt-4">
        <div className="relative h-1.5 rounded-[3px] bg-[rgb(226_222_215/0.12)]" role="img" aria-label={`${Math.round(value)} of 100, ${label}`}>
          <span className="absolute top-[-4px] h-[14px] w-[2px] rounded-[1px] bg-ink-hi" style={{ left: `calc((100% - 2px) * ${at / 100})` }} />
        </div>
        <div className="mt-2 flex justify-between text-label text-ink-3">
          <span>Extreme fear</span>
          <span>Extreme greed</span>
        </div>
      </div>
    </>
  );
}

function HighlightsSkeleton() {
  return (
    <ul className={clsx("grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4", styles.rail)} aria-busy="true">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className={CARD}>
          <Block className="h-5 w-36" />
          <Block className="mt-3 h-9 w-40" />
          <Block className="mt-6 h-1.5 w-full" />
          <Block className="mt-2 h-[18px] w-3/4" />
          <Block className="mt-4 h-[18px] w-2/3" />
        </li>
      ))}
    </ul>
  );
}
