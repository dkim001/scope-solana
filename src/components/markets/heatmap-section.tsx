import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import { Heatmap, HeatmapSkeleton, type HeatItem } from "@/components/ui/heatmap";
import { HeatSizeTabs, HeatWindowTabs } from "@/components/ui/heatmap-readout";
import { fmtCompactUsd } from "@/components/ui/figure";
import { fmtPrice } from "@/lib/format";
import { compressSize, fmtHeatPct, HEAT_SCALES, heatPrefCookie, parseHeatPref } from "@/lib/treemap";
import { getMarketsHeat, HEAT_COUNT, HEAT_COUNT_PHONE, HEAT_WINDOWS, type HeatCoin, type HeatWindow } from "@/lib/cg/markets-heat";
import { Method } from "@/components/home/method";
import styles from "./heatmap-section.module.css";

/**
 * Markets heat map (v5): CoinGecko's top 100 coins by market cap that are
 * coins in their own right, grouped by sector when CoinGecko's category lists
 * load, sized by market cap (or 24h volume) on a square-root scale so smaller
 * coins stay visible, and coloured by change on the market scale. The layouts
 * are computed on the server by ui/heatmap.tsx; every tile carries its 1h, 24h,
 * 7d, 30d and 1y fills and each size measure has its own layer, so both
 * switches in the head are CSS only (no round trip). The viewer's choice is
 * remembered in a first-party cookie, read here so the remembered view is the
 * first paint (no relayout after hydration). Each size layer carries its own
 * sub-line (cap on the market-cap layer, 24h volume on the volume layer).
 * Under 640px of map width the map draws the biggest 30 coins flat, every tile a 44px tap target
 * with its ticker (the smallest join one "+N" tile); a phone (by its user agent) is sent that
 * layout alone. The docked readout shows the hovered or tapped coin, the legend sits beside it.
 *
 * Tiles open Scope's token page for native Solana coins and CoinGecko otherwise.
 */

const MAP_ID = "markets-heat";
const DESK_ASPECT = 1.7;
/** Phones: a 4:5 map, so the map, its readout and the controls above it fit one screen and a tapped tile's figures show without scrolling. */
const PHONE_ASPECT = 4 / 5;
/** Coins drawn on phones (the largest by the chosen measure), few enough that every tile carries its logo or ticker at a 4:5 aspect. */
const PHONE_COUNT = Math.min(HEAT_COUNT_PHONE, 30);

const DESCRIPTOR = "Top 100 coins by sector, CoinGecko. No stablecoins, wrapped or staked tokens.";

/** Size measures, in switch order; the first is each tile's `value`. */
const SIZES = [
  { key: "cap", label: "Market cap", caption: "market cap" },
  { key: "volume", label: "Volume", caption: "24h trading volume" },
] as const;

export function MarketsHeatmapSection() {
  return (
    <section aria-labelledby="markets-heat-title" className={`min-w-0 ${styles.root}`}>
      <Suspense fallback={<MarketsHeatSkeleton />}>
        <HeatmapBody />
      </Suspense>
    </section>
  );
}

function Head({ descriptor, tabs, view }: { descriptor: string; tabs?: boolean; view?: { w: HeatWindow; s: number } }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h2
          id="markets-heat-title"
          className="text-[28px] leading-[34px] font-semibold tracking-[-0.01em] text-ink-hi max-sm:text-[24px] max-sm:leading-[30px]"
        >
          Crypto heat map
        </h2>
        <p className="mt-1.5 max-w-[92ch] text-[15px] leading-[22px] text-ink-3">{descriptor}</p>
      </div>
      {tabs ? (
        <div className={`flex max-w-full min-w-0 flex-wrap items-center gap-x-6 gap-y-3 max-sm:w-full max-sm:flex-col max-sm:items-stretch ${styles.ctl}`}>
          <div className="flex items-center gap-3">
            <span className="text-[13px] leading-[18px] text-ink-3 max-sm:w-[52px] max-sm:shrink-0">Size</span>
            <HeatSizeTabs target={MAP_ID} sizes={SIZES.map((x) => x.label)} initial={view?.s ?? 0} label="Size the tiles by" />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[13px] leading-[18px] text-ink-3 max-sm:w-[52px] max-sm:shrink-0">Change</span>
            <HeatWindowTabs target={MAP_ID} windows={HEAT_WINDOWS} initial={view?.w ?? "24h"} label="Colour the tiles by the change over" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function itemFor(c: HeatCoin): HeatItem {
  const facts: [string, string][] = [];
  if (c.price != null) facts.push(["Price", fmtPrice(c.price)]);
  facts.push([c.rank != null ? `Market cap, #${c.rank}` : "Market cap", fmtCompactUsd(c.marketCap)]);
  if (c.volume24h != null) facts.push(["Volume 24h", fmtCompactUsd(c.volume24h)]);
  facts.push(["Opens", c.external ? "CoinGecko" : "Scope token page"]);
  return {
    id: c.id,
    label: c.symbol,
    name: c.name,
    value: compressSize(c.marketCap, "sqrt"),
    sizeValues: { volume: c.volume24h != null ? compressSize(c.volume24h, "sqrt") : 0 },
    weight: c.marketCap,
    change: c.change["24h"],
    changes: c.change,
    group: c.sector,
    href: c.href,
    image: c.image,
    sub: `${fmtCompactUsd(c.marketCap)} cap`,
    // The volume layer's tiles name the figure that sizes them.
    subs: c.volume24h != null ? { volume: `${fmtCompactUsd(c.volume24h)} 24h vol` } : undefined,
    facts,
  };
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * The readout's resting line for one window: median, best and worst. The up/down
 * count is left out on purpose, since the Breadth card above already carries it.
 */
function IdleLine({ coins, w }: { coins: HeatCoin[]; w: HeatWindow }) {
  const rows = coins.map((c) => ({ c, v: c.change[w] })).filter((r): r is { c: HeatCoin; v: number } => r.v != null && Number.isFinite(r.v));
  if (!rows.length) return <span>No {w} changes from CoinGecko for these coins.</span>;
  const dead = HEAT_SCALES[`market-${w}`].dead;
  const tone = (v: number) => (Math.abs(v) < dead ? "text-ink-2" : v > 0 ? "text-up-mute" : "text-down-mute");
  const med = median(rows.map((r) => r.v));
  const best = rows.reduce((a, b) => (b.v > a.v ? b : a));
  const worst = rows.reduce((a, b) => (b.v < a.v ? b : a));
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-6 gap-y-1">
      {med != null ? (
        <span className="whitespace-nowrap">
          Median {w} <span className={`num text-[15px] ${tone(med)}`}>{fmtHeatPct(med)}</span>
        </span>
      ) : null}
      <span className="whitespace-nowrap">
        Best <span className="text-ink-2">{best.c.symbol}</span> <span className={`num text-[15px] ${tone(best.v)}`}>{fmtHeatPct(best.v)}</span>
      </span>
      <span className="whitespace-nowrap">
        Worst <span className="text-ink-2">{worst.c.symbol}</span> <span className={`num text-[15px] ${tone(worst.v)}`}>{fmtHeatPct(worst.v)}</span>
      </span>
    </span>
  );
}

/**
 * A phone, by its client hint or user agent. Phones get the narrow layout alone (Heatmap phoneOnly), so they don't
 * carry the desktop layers' hidden tiles; anything else gets both and the map picks one by its own width.
 */
function isPhone(h: Headers): boolean {
  if (h.get("sec-ch-ua-mobile") === "?1") return true;
  const ua = h.get("user-agent") ?? "";
  return !/iPad|Tablet/i.test(ua) && /Mobi|iPhone|iPod|Android.+Mobile/i.test(ua);
}

async function HeatmapBody() {
  const [data, jar, hdr] = await Promise.all([getMarketsHeat(), cookies(), headers()]);
  const phone = isPhone(hdr);
  // The reader's remembered window and size, so the server lays out the view the browser will show.
  const saved = parseHeatPref(jar.get(heatPrefCookie(MAP_ID))?.value, HEAT_WINDOWS, SIZES.length);
  const view = { w: saved.w ?? ("24h" as HeatWindow), s: saved.s ?? 0 };
  if (data.status !== "ok") {
    return (
      <>
        <Head descriptor={DESCRIPTOR} />
        <div className="tile-frame mt-6 grid place-items-center px-6 py-24 text-center" role="status">
          <div className="max-w-[520px]">
            <p className="text-[17px] leading-6 font-medium text-ink">The heat map didn&rsquo;t load.</p>
            <p className="mt-2 text-[15px] leading-[22px] text-ink-3">{data.failure}. It retries on the next refresh; no older colours are shown in its place.</p>
          </div>
        </div>
      </>
    );
  }

  const { coins, grouped } = data;
  const descriptor =
    coins.length < HEAT_COUNT
      ? `The top ${coins.length} coins by market cap that passed the filters${grouped ? ", grouped by sector" : ""}. Stablecoins, wrapped, bridged and staked tokens are left out.`
      : grouped
        ? DESCRIPTOR
        : "The top 100 coins by market cap, without stablecoins or wrapped, bridged and staked tokens.";

  const notes: string[] = [];
  if (data.excludedInTop > 0) {
    const more = data.excludedInTop - data.excludedSample.length;
    const lastRank = coins[coins.length - 1]?.rank;
    notes.push(
      `Left out of CoinGecko's top ${HEAT_COUNT}: ${data.excludedSample.join(", ")}${more > 0 ? ` and ${more} more` : ""} (stablecoins, wrapped, bridged, staked or tokenized)${lastRank ? `, so the map reaches to rank ${lastRank}` : ""}.`,
    );
  }
  for (const f of data.failures) notes.push(`${f}.`);

  const stamp = `${new Date(data.asOf).toISOString().slice(11, 16)} UTC`;

  return (
    <>
      <Head descriptor={descriptor} tabs view={view} />
      <div className="tile-frame mt-6 px-1.5 pt-1.5 pb-3 sm:px-2 sm:pt-2">
        <Heatmap
          id={MAP_ID}
          items={coins.map(itemFor)}
          window="24h"
          windows={HEAT_WINDOWS}
          windowControl="none"
          scale="market-24h"
          aspect={DESK_ASPECT}
          grouped={grouped}
          mobile={{ aspect: PHONE_ASPECT, limit: PHONE_COUNT }}
          phoneOnly={phone}
          sizes={SIZES.map(({ key, label }) => ({ key, label }))}
          persist={MAP_ID}
          initialWindow={view.w}
          initialSize={view.s}
          hideHeaders={["Bitcoin"]}
          groupNoun="coins"
          idle={HEAT_WINDOWS.map((w) => (
            <span key={w} className="hm-idle" data-win={w}>
              <IdleLine coins={coins} w={w} />
            </span>
          ))}
          ariaLabel={`Heat map of the top ${coins.length} coins by market cap${grouped ? ", grouped by sector" : ""}`}
        />
      </div>
      <div className="mt-3 flex flex-col gap-1.5 text-[13px] leading-5 text-ink-3">
        <p className={styles.cap}>
          Size:{" "}
          {SIZES.map((x, k) => (
            <span key={x.key} data-size={k}>
              {x.caption}
            </span>
          ))}
          . Colour:{" "}
          {HEAT_WINDOWS.map((w) => (
            <span key={w} data-win={w}>
              {w}
            </span>
          ))}{" "}
          price change. CoinGecko, {stamp}.
        </p>
        <Method>
        <p className={styles.cap}>
          Area follows the square root of the measure, so smaller coins stay visible; coins still too small to draw are merged into one &ldquo;+N&rdquo; tile{grouped ? " per sector" : ""}, which names them on hover or tap.
          <span data-win="30d"> A coin listed for less than 30 days shows as a dark tile with no figure.</span>
          <span data-win="1y"> A coin listed for less than a year shows as a dark tile with no figure; colour uses log return.</span>
          <span className="sm:hidden">
            {" "}
            Narrow screens show the top {PHONE_COUNT} by{" "}
            {SIZES.map((x, k) => (
              <span key={x.key} data-size={k}>
                {x.caption}
              </span>
            ))}
            , in one flat map; any too small to tap are merged into its &ldquo;+N&rdquo; tile.
          </span>
        </p>
        </Method>
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </div>
    </>
  );
}

/* ---------- Loading ---------- */

export function MarketsHeatSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the crypto heat map">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h2 id="markets-heat-title" className="text-[28px] leading-[34px] font-semibold tracking-[-0.01em] text-ink-hi max-sm:text-[24px] max-sm:leading-[30px]">
            Crypto heat map
          </h2>
          <p className="mt-1.5 max-w-[92ch] text-[15px] leading-[22px] text-ink-3">{DESCRIPTOR}</p>
        </div>
        <div className="flex shrink-0 gap-6 max-sm:w-full max-sm:flex-col max-sm:gap-3">
          <div className="h-9 w-[200px] rounded-[10px] bg-[var(--color-well)] max-sm:h-11 max-sm:w-full" />
          <div className="h-9 w-[260px] rounded-[10px] bg-[var(--color-well)] max-sm:h-11 max-sm:w-full" />
        </div>
      </div>
      <div className="tile-frame mt-6 px-1.5 pt-1.5 pb-3 sm:px-2 sm:pt-2">
        <HeatmapSkeleton aspect={DESK_ASPECT} grouped className="max-sm:hidden" />
        <HeatmapSkeleton aspect={PHONE_ASPECT} grouped={false} className="sm:hidden" />
      </div>
    </div>
  );
}
