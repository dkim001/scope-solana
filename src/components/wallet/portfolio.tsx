import type { CSSProperties } from "react";
import { Heatmap, type HeatItem } from "@/components/ui/heatmap";
import { TokenAvatar } from "@/components/ui/primitives";
import { shortAddress } from "@/lib/format";
import type { Holding } from "@/lib/wallet-report";
import type { Portfolio } from "./hygiene";
import { SectionHead } from "./section-head";
import { amountText, decodeEntities, plural, sharePct, usdExact, usdWords } from "./fmt";
import styles from "./dossier.module.css";

/** Neutral segment tones, brightest for the largest holding. Colour stays reserved for up and down. */
const TONES = ["rgb(232 231 228 / 0.78)", "rgb(232 231 228 / 0.56)", "rgb(232 231 228 / 0.40)", "rgb(232 231 228 / 0.29)", "rgb(232 231 228 / 0.21)", "rgb(232 231 228 / 0.15)"];
const OTHER = "rgb(232 231 228 / 0.09)";
const TOP = 6;

const label = (h: Holding) => decodeEntities(h.symbol) || shortAddress(h.mint);

function heatItems(list: Holding[], max: number, total: number): HeatItem[] {
  return list
    .filter((h) => (h.valueUsd ?? 0) > 0)
    .slice(0, max)
    .map((h) => ({
      id: h.mint,
      label: label(h),
      name: decodeEntities(h.name) || label(h),
      // Square-root area keeps small positions visible next to a dominant one; the readout says so.
      value: Math.sqrt(h.valueUsd ?? 0),
      change: h.change24h,
      href: `/t/${h.mint}`,
      image: h.image,
      sub: usdWords(h.valueUsd ?? 0),
      facts: [
        ["Value", usdExact(h.valueUsd ?? 0)],
        ["Share", sharePct((h.valueUsd ?? 0) / total)],
        ["Amount", amountText(h.amount)],
      ] as [string, string][],
    }));
}

/** "4 dust balances", "3 positions", or "3 positions and 4 dust balances": the remainder named for what it is. */
function restLabel(positions: number, dust: number): string | null {
  const parts = [positions > 0 ? plural(positions, "position") : null, dust > 0 ? plural(dust, "dust balance") : null].filter(Boolean);
  return parts.length ? parts.join(" and ") : null;
}

/**
 * Portfolio: the composition bar of the top holdings (neutral tones, shares
 * and values beside each), and the 24h heat map of every listed position.
 * Row order and position link the list to the bar: no colour swatches. With
 * too few positions for a map, the composition spans the full width as an
 * open grid of columns.
 */
export function PortfolioSection({ p }: { p: Portfolio }) {
  const total = p.total ?? 0;
  if (total <= 0 || !p.listed.length) return null;
  const top = p.listed.filter((h) => (h.valueUsd ?? 0) > 0).slice(0, TOP);
  const topSum = top.reduce((a, h) => a + (h.valueUsd ?? 0), 0);
  const restPositions = p.listed.length - top.length;
  const rest = Math.max(0, total - topSum);
  const restSub = restLabel(restPositions, p.dust.length);
  const segs = [
    ...top.map((h, i) => ({ key: h.mint, name: label(h), sub: decodeEntities(h.name), image: h.image, v: h.valueUsd ?? 0, tone: TONES[i] })),
    ...(rest > 0 && restSub ? [{ key: "rest", name: "Everything else", sub: restSub, image: null, v: rest, tone: OTHER }] : []),
  ];
  const top3 = p.listed.slice(0, 3).reduce((a, h) => a + (h.valueUsd ?? 0), 0) / total;
  const lead = top[0];
  const leadShare = (lead?.valueUsd ?? 0) / total;
  const sub =
    leadShare >= 0.5
      ? `${label(lead)} is ${sharePct(leadShare)} of the wallet${p.partial ? " Scope could price" : ""}.`
      : `The top ${Math.min(3, p.listed.length)} positions are ${sharePct(top3)} of the wallet${p.partial ? " Scope could price" : ""}.`;
  const heat = heatItems(p.listed, 40, total);
  // Memecoin bags move tens of percent a day: past ±25% the market scale saturates, so use the trench scale.
  const wild = heat.some((h) => Math.abs(h.change ?? 0) > 25);
  // Two or three tiles say nothing the composition list doesn't.
  const showMap = heat.length >= 4;
  const bar = (
    <div className={`${styles.comp} mt-7`} role="img" aria-label={segs.map((x) => `${x.name} ${sharePct(x.v / total)}`).join(", ")}>
      {segs.map((x) => (
        <span key={x.key} style={{ flexGrow: x.v, "--seg": x.tone } as CSSProperties} />
      ))}
    </div>
  );

  if (!showMap) {
    // Few positions: one full-width bar, then each segment as an open column (label above value), in bar order.
    return (
      <section aria-labelledby="portfolio-title">
        <SectionHead id="portfolio-title" title="Portfolio" sub={sub} />
        {bar}
        <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-8 lg:grid-cols-4">
          {segs.map((x) => (
            <div key={x.key} className="min-w-0">
              <dt className="flex min-w-0 items-center gap-2.5">
                {x.key !== "rest" ? <TokenAvatar src={x.image} symbol={x.name} size={22} /> : null}
                <span className="truncate text-body font-medium text-ink">{x.name}</span>
                {x.sub && x.sub !== x.name ? <span className="truncate text-body text-ink-3 max-sm:hidden">{x.sub}</span> : null}
              </dt>
              <dd className="num mt-2 text-[24px] leading-[30px] font-normal tracking-[-0.02em] text-ink-hi">{sharePct(x.v / total)}</dd>
              <dd className="num mt-0.5 text-body text-ink-3">{usdExact(x.v)}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }

  return (
    <section aria-labelledby="portfolio-title" className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0">
        <SectionHead id="portfolio-title" title="Portfolio" sub={sub} />
        {bar}
        <ul className="mt-6">
          {segs.map((x) => (
            <li
              key={x.key}
              className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-2.5 last:border-b-0 md:h-12 md:min-h-0 md:grid-cols-[minmax(0,1fr)_64px_88px] md:gap-4 md:py-0"
            >
              {/* Phones: a two-line card, symbol over name and share over value. */}
              <span className="flex min-w-0 items-center gap-2.5 max-md:gap-3">
                {x.key !== "rest" ? <TokenAvatar src={x.image} symbol={x.name} size={22} className="max-md:size-8!" /> : <span aria-hidden="true" className="hidden size-8 shrink-0 max-md:block" />}
                <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2.5">
                  <span className="truncate text-body font-medium text-ink">{x.name}</span>
                  {x.sub && x.sub !== x.name ? <span className="truncate text-body text-ink-3 max-md:mt-0.5 max-md:text-cell">{x.sub}</span> : null}
                </span>
              </span>
              <span className="num text-right text-body text-ink">
                {sharePct(x.v / total)}
                <span className="mt-0.5 block text-cell text-ink-3 md:hidden">{usdExact(x.v)}</span>
              </span>
              <span className="num text-right text-body text-ink-2 max-md:hidden">{usdExact(x.v)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0">
        <SectionHead
          id="board-title"
          title="24h moves"
          sub="Every listed position, coloured by its 24-hour price change. Area grows with the square root of value, so small positions stay visible."
        />
        <Heatmap
          items={heat}
          window="24h"
          scale={wild ? "trench-24h" : "market-24h"}
          aspect={16 / 10}
          mobile={{ aspect: 1, limit: 16 }}
          className="mt-7"
          ariaLabel="Positions by value, coloured by 24-hour change"
        />
        <p className="mt-3 text-label text-ink-3">
          {heat.length < p.listed.length ? `Largest ${heat.length} of ${p.listed.length} positions. ` : ""}Prices from CoinGecko, 24h.
        </p>
      </div>
    </section>
  );
}
