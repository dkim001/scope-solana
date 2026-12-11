import clsx from "clsx";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MiniCandles } from "@/components/ui/mini-candles";
import { TokenAvatar } from "@/components/ui/primitives";
import { fmtPrice, fmtUsd, shortAddress } from "@/lib/format";
import { fundingWords, perpFor } from "@/lib/hyperliquid";
import { kolSnapshotLabel } from "@/lib/kols";
import { HeroUsd, Pct } from "./marks";
import { AvatarStack, Bone, fmtShare, fmtTotalUsd } from "./parts";
import { KOL_SOURCE, loadKolsView, loadPerps, loadSolCatalysts, loadSolHourly, loadTrenches, solDay, WSOL } from "./solana-data";
import { GLASS } from "./solana-parts";

/**
 * Highlight cards (v5.1): three liquid-glass cards above the heat map, each
 * saying in its label exactly what it measures and over which window, with
 * its source in the foot line. Each card streams on its own, so a slow KOL
 * sweep never holds back SOL's price.
 *   1. SOL: CoinGecko price, 24h change and range, 24 real hourly candles,
 *      and SOL perps on Hyperliquid (funding and open interest)
 *   2. Where trending tokens trade: the 24h volume of the trenches map's
 *      tokens by venue, with each venue's biggest tokens
 *   3. KOL net flow: what tracked KOL wallets bought minus sold in 24h, and
 *      the tokens most of them bought
 * A card whose data didn't load says so in its own words.
 */

/**
 * A rail of three stacked cards beside the trenches map from 1280px up, three
 * columns from 1024px, two on tablets (SOL across the top), and on phones
 * a horizontal snap carousel: each card 86% of the frame so the next one
 * peeks, edge to edge inside the page gutter, no scrollbar. The vertical
 * padding (cancelled by a negative margin) keeps the cards' drop shadow from
 * being clipped by the scroller.
 */
const GRID =
  "grid gap-4 sm:grid-cols-2 lg:max-xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-1 max-sm:-mx-4 max-sm:-my-6 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:gap-3 max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:scroll-px-4 max-sm:px-4 max-sm:py-6 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden";
/** A card's slot in the phone carousel. */
const SLIDE = "max-sm:w-[86%] max-sm:flex-none max-sm:snap-start max-sm:snap-always";
const MIN_H = "min-h-[300px] xl:min-h-0";

function Card({ label, win, children, foot, href, className }: { label: ReactNode; win: string; children: ReactNode; foot: ReactNode; href?: string; className?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 text-cell font-medium text-ink-2">{label}</h3>
        <span className="num text-label text-ink-3">{win}</span>
      </div>
      <div className="mt-4 flex min-h-0 flex-1 flex-col">{children}</div>
      <p className="mt-4 text-label text-pretty text-ink-3">{foot}</p>
    </>
  );
  const cls = clsx(GLASS, "flex flex-col p-6 max-sm:p-5 xl:p-5", MIN_H, SLIDE, className);
  return href ? (
    <Link href={href} prefetch={false} className={clsx(cls, "transition-[border-color] duration-150 ease-linear hover:border-[rgb(255_255_255/0.18)]")}>
      {body}
    </Link>
  ) : (
    <section className={cls}>{body}</section>
  );
}

function Stat({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-label whitespace-nowrap text-ink-3">{label}</div>
      <div className="num mt-1 text-[17px] leading-[22px] whitespace-nowrap text-ink">{children}</div>
      {note ? <div className="mt-0.5 text-label text-pretty text-ink-3">{note}</div> : null}
    </div>
  );
}

/**
 * What the glass reads against: a faint hairline grid behind the card row,
 * fading out toward its edges. On the flat page background a backdrop blur
 * has nothing to act on, so the cards looked like plain bordered panels; over
 * the grid the blur and the lit top edge show. Solid lines, neutral white at
 * under 5%, no colour, hidden when transparency is reduced. It reaches out
 * exactly as far as the page gutter (FRAME), never past the viewport.
 */
const STAGE =
  "pointer-events-none absolute -inset-x-8 -inset-y-10 -z-10 bg-[linear-gradient(rgb(255_255_255/0.045)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.045)_1px,transparent_1px)] bg-size-[44px_44px] bg-center [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_78%)] max-lg:-inset-x-6 max-sm:-inset-x-4 [@media(prefers-reduced-transparency:reduce)]:hidden";

function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate">
      <div aria-hidden className={STAGE} />
      {children}
    </div>
  );
}

export function HighlightCards() {
  return (
    <Stage>
      <div className={GRID}>
        <Suspense fallback={<CardBone className="sm:col-span-2 lg:col-span-1" />}>
          <SolCard />
        </Suspense>
        <Suspense fallback={<CardBone />}>
          <VenueCard />
        </Suspense>
        <Suspense fallback={<CardBone />}>
          <KolFlowCard />
        </Suspense>
      </div>
    </Stage>
  );
}

/* ---------- 1. SOL ---------- */

async function SolCard() {
  const [candles, cats, perps] = await Promise.all([loadSolHourly(), loadSolCatalysts(), loadPerps()]);
  const d = solDay(candles);
  const now = cats.now.solana ?? null;
  const perp = perps.status === "ok" ? perpFor(perps.perps, "SOL") : null;
  const price = now?.usd ?? d?.price ?? null;
  const change = now?.usd != null ? now.change24h : (d?.change ?? null);
  const label = (
    <span className="flex items-center gap-2.5">
      <TokenAvatar src={now?.image ?? null} symbol="SOL" size={24} eager />
      <span className="text-ink">Solana</span>
      <span className="text-ink-3">SOL</span>
    </span>
  );
  const spot =
    now?.usd != null
      ? "Price, 24h change and range from CoinGecko."
      : d
        ? `CoinGecko's price didn't load, so price and change come from the hourly candles.`
        : "";
  const chartSrc = d ? `${d.candles.length} hourly candles from the SOL/USDC pool on Raydium (GeckoTerminal); the last is the live hour.` : "The hourly candles didn't load just now.";
  const perpSrc = perp
    ? "Perps from Hyperliquid: funding is the current hourly rate annualised, a snapshot, not a forecast."
    : "Hyperliquid's SOL perp didn't load just now.";
  if (price == null) {
    return (
      <Card label={label} win="24h" className="sm:col-span-2 lg:col-span-1" foot="CoinGecko, GeckoTerminal, Hyperliquid">
        <p className="text-cell text-ink-2">SOL&rsquo;s price and hourly candles didn&rsquo;t load just now. The page tries again within a minute.</p>
      </Card>
    );
  }
  return (
    <Card label={label} win="24h" href={`/t/${WSOL}`} className="sm:col-span-2 lg:col-span-1" foot={<span title={`${spot} ${chartSrc} ${perpSrc}`}>CoinGecko price, Raydium candles, Hyperliquid perps</span>}>
      <div className="flex items-baseline gap-3 whitespace-nowrap">
        <HeroUsd value={price} className="num-32 text-ink-hi" />
        <Pct value={change} className="num-17" />
      </div>
      {d ? (
        <div className="mt-4">
          <MiniCandles candles={d.candles} slots={24} width={460} height={88} className="block h-[88px] w-full" label={`SOL, ${d.candles.length} hourly candles over 24h`} />
          {now?.high24h != null && now.low24h != null ? (
            <div className="mt-2 flex justify-between text-label text-ink-3">
              <span>
                24h low <span className="num text-ink-2">{fmtPrice(now.low24h)}</span>
              </span>
              <span>
                24h high <span className="num text-ink-2">{fmtPrice(now.high24h)}</span>
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 text-cell text-ink-3">The hourly candles didn&rsquo;t load just now.</p>
      )}
      <div className="mt-auto grid grid-cols-3 gap-4 pt-5 max-sm:grid-cols-2 max-sm:gap-y-4 lg:grid-cols-2 lg:gap-y-4">
        {perp ? (
          <>
            <Stat label="Perps funding" note={fundingWords(perp.fundingApr)}>
              {perp.fundingApr > 0 ? "+" : perp.fundingApr < 0 ? "−" : ""}
              {Math.abs(perp.fundingApr).toFixed(1)}%<span className="ml-1 text-label text-ink-3">a year</span>
            </Stat>
            <Stat label="Open interest">{fmtUsd(perp.openInterestUsd)}</Stat>
            <Stat label="Perps volume 24h">{fmtUsd(perp.volume24hUsd)}</Stat>
          </>
        ) : (
          <p className="col-span-3 text-cell text-ink-3">Hyperliquid&rsquo;s SOL perp didn&rsquo;t load just now, so funding and open interest aren&rsquo;t shown.</p>
        )}
      </div>
    </Card>
  );
}

/* ---------- 2. Venues ---------- */

async function VenueCard() {
  const data = await loadTrenches();
  const label = "Where trending tokens trade";
  const tiles = data.tiles.filter((t) => t.screen.level !== "likely-rug" && t.volume24h > 0);
  if (data.status !== "ok" || !tiles.length) {
    return (
      <Card label={label} win="24h" foot="Trenches map tokens, GeckoTerminal">
        <p className="text-cell text-ink-2">The trending and new-pool lists didn&rsquo;t load just now, so there is no volume to split.</p>
      </Card>
    );
  }
  const total = tiles.reduce((s, t) => s + t.volume24h, 0);
  const by = new Map<string, { name: string; volume: number; tokens: typeof tiles }>();
  for (const t of tiles) {
    const v = by.get(t.venue) ?? { name: t.venue, volume: 0, tokens: [] };
    v.volume += t.volume24h;
    v.tokens.push(t);
    by.set(t.venue, v);
  }
  const venues = [...by.values()].sort((a, b) => b.volume - a.volume);
  const top = venues.slice(0, 4);
  const rest = venues.slice(4).reduce((s, v) => s + v.volume, 0);
  return (
    <Card
      label={label}
      win="24h"
      href="#trenches"
      foot={
        <span title={`24h volume of the ${tiles.length} tokens on the trenches map (trending on GeckoTerminal or new pools; likely rugs left out), each counted on its own pool. Not all of Solana's DEX volume.`}>
          {tiles.length} trenches tokens, not all of Solana, GeckoTerminal
        </span>
      }
    >
      <div className="flex items-baseline gap-3 whitespace-nowrap">
        <span className="num num-32 text-ink-hi">{fmtTotalUsd(total)}</span>
        <span className="text-cell text-ink-2">traded</span>
      </div>
      <ul className="mt-4 space-y-3">
        {top.map((v) => {
          const share = (v.volume / total) * 100;
          const lead = [...v.tokens].sort((a, b) => b.volume24h - a.volume24h).slice(0, 3);
          return (
            <li key={v.name}>
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <AvatarStack tokens={lead.map((t) => ({ key: t.mint, image: t.image, symbol: t.label }))} size={20} max={3} ring="#141416" />
                  <span className="truncate text-cell text-ink">{v.name}</span>
                </span>
                <span className="num text-cell whitespace-nowrap text-ink">{fmtShare(share)}</span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-[2px] bg-[rgb(255_255_255/0.06)]">
                <span className="block h-full rounded-[2px] bg-ink-3" style={{ width: `${Math.max(1.5, Math.min(100, share))}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      {rest > 0 ? (
        <p className="mt-3 text-label text-ink-3">
          {venues.length - top.length} more {venues.length - top.length === 1 ? "venue" : "venues"} <span className="num text-ink-2">{fmtShare((rest / total) * 100)}</span>
        </p>
      ) : null}
    </Card>
  );
}

/* ---------- 3. KOL net flow ---------- */

async function KolFlowCard() {
  const [view, trenches] = await Promise.all([loadKolsView(), loadTrenches()]);
  // A token whose details the KOL sweep didn't look up borrows its logo and symbol from the trenches map when it is there.
  const onMap = new Map(trenches.tiles.map((t) => [t.mint, t]));
  const label = "KOL net flow";
  const source = `Swaps by tracked KOL wallets over the last 24 hours, from CoinGecko onchain wallet data. KOL list from ${KOL_SOURCE.name}, ${kolSnapshotLabel()}.`;
  if (!view || view.status !== "ok") {
    return (
      <Card label={label} win="24h" foot={<span title={source}>CoinGecko onchain, {KOL_SOURCE.name} list</span>}>
        <p className="text-cell text-ink-2">
          {view?.status === "needs-key"
            ? "KOL trades come from CoinGecko’s onchain wallet data, which needs an Analyst API key. This deployment doesn’t have one."
            : "KOL wallet activity didn’t load from CoinGecko just now. The page tries again within a minute."}
        </p>
      </Card>
    );
  }
  const { boughtUsd, soldUsd, wallets } = view.totals;
  const net = boughtUsd - soldUsd;
  const visible = view.buying.filter((b) => !b.hidden).slice(0, 3);
  const sign = net > 0 ? "+" : net < 0 ? "−" : "";
  return (
    <Card label={label} win="24h" href="/kols" foot={<span title={`${source} Net is dollars bought minus dollars sold, every token.`}>CoinGecko onchain, {KOL_SOURCE.name} list</span>}>
      {wallets === 0 ? (
        <p className="text-cell text-ink-2">No tracked KOL wallet traded in the last 24 hours.</p>
      ) : (
        <>
          <div className="flex items-baseline gap-3 whitespace-nowrap">
            <span className={clsx("num num-32", net > 0 ? "text-up" : net < 0 ? "text-down" : "text-ink-hi")}>
              {sign}
              {fmtTotalUsd(Math.abs(net))}
            </span>
            <span className="text-cell text-ink-2">{net >= 0 ? "net bought" : "net sold"}</span>
          </div>
          <p className="mt-2 text-label text-ink-3">
            Bought <span className="num text-ink-2">{fmtTotalUsd(boughtUsd)}</span>, sold <span className="num text-ink-2">{fmtTotalUsd(soldUsd)}</span> by{" "}
            <span className="num text-ink-2">{wallets}</span> of {view.total} wallets
          </p>
          {visible.length ? (
            <div className="xl:hidden">
              <div className="mt-4 text-label text-ink-3">Bought by the most KOLs</div>
              <ul className="mt-2 space-y-2.5">
                {visible.map((b) => {
                  const t = view.tokens[b.mint];
                  const m = onMap.get(b.mint);
                  const known = t?.name || t?.image;
                  const sym = (known ? t?.symbol : m?.label) || t?.symbol || shortAddress(b.mint);
                  const img = t?.image ?? m?.image ?? null;
                  return (
                    <li key={b.mint} className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <TokenAvatar src={img} symbol={sym} size={24} />
                        <span className="truncate text-cell font-medium text-ink">{sym}</span>
                      </span>
                      <span className="text-label whitespace-nowrap text-ink-3">
                        <span className="num text-ink-2">{b.buyers.length}</span> {b.buyers.length === 1 ? "KOL" : "KOLs"}, <span className="num text-ink-2">{fmtTotalUsd(b.boughtUsd)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

function CardBone({ className }: { className?: string }) {
  return (
    <div className={clsx(GLASS, "flex flex-col gap-4 p-6 max-sm:p-5", MIN_H, SLIDE, className)} aria-busy="true">
      <Bone className="h-5 w-40" />
      <Bone className="h-9 w-36" />
      <Bone className="mt-auto h-[84px] w-full" />
    </div>
  );
}

export function HighlightCardsSkeleton() {
  return (
    <Stage>
      <div className={GRID} aria-busy="true">
        <CardBone className="sm:col-span-2 lg:col-span-1" />
        <CardBone />
        <CardBone />
      </div>
    </Stage>
  );
}
