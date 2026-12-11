import { cookies } from "next/headers";
import Link from "next/link";
import { HeatmapSkeleton } from "@/components/ui/heatmap";
import { TokenAvatar } from "@/components/ui/primitives";
import { leadSignal, SCREEN_METHOD } from "@/lib/analysis/screen";
import { TRENCH_BAR, type TrenchTile } from "@/lib/cg/trenches";
import { fmtPrice, fmtUsd } from "@/lib/format";
import { ageShort, fmtCountShort } from "./parts";
import { loadTrenches } from "./solana-data";
import { SectionHead, StatusLine } from "./solana-parts";
import { TrenchesMap } from "./trenches-map";
import { TRENCH_COOKIE, type TrenchLite } from "./trenches-types";
import { Method } from "./method";

/**
 * Solana trenches (v5.1): the page's big heat map. Every Solana token trending
 * on GeckoTerminal plus new pools from the last 48 hours, held to one minimum
 * bar, one tile per token, grouped by pool age. The reader picks the colour
 * window (5m, 1h, 6h or 24h, all GeckoTerminal's) and what sets the area (24h
 * volume, market cap or liquidity, square-root compressed); the client island
 * (trenches-map.tsx) lays the map out again without a server round trip.
 * Tokens with likely rug signals (lib/analysis/screen.ts) are hidden until the
 * reader shows them; the hidden count is always on screen.
 */

// Grouped by the age of the tile's pool (GeckoTerminal pool_created_at), the closest age the lists carry for a token.
const GROUPS = { young: "Pools under 24h old", month: "Pools 1 to 30 days old", old: "Pools older than 30 days", unknown: "Pool age unknown" } as const;

function groupOf(t: TrenchTile): string {
  if (t.ageHours == null) return GROUPS.unknown;
  if (t.ageHours < 24) return GROUPS.young;
  if (t.ageHours < 24 * 30) return GROUPS.month;
  return GROUPS.old;
}

function screenFact(t: TrenchTile): string {
  if (t.screen.level === "clear") return t.candlesStatus === "ok" ? "No rug signals found" : "No rug signals found (chart not checked)";
  return t.screen.level === "likely-rug" ? "Likely rug signals" : "Caution signals";
}

function toLite(t: TrenchTile): TrenchLite {
  const young = t.ageHours != null && t.ageHours < 24;
  const lead = leadSignal(t.screen);
  // A fact whose value GeckoTerminal did not send is left out rather than shown as a placeholder.
  const facts: [string, string][] = [
    ["Volume 24h", fmtUsd(t.volume24h)],
    ["Liquidity", fmtUsd(t.liquidity)],
  ];
  if (t.cap != null) facts.push([t.capKind === "MC" ? "Market cap" : "FDV", fmtUsd(t.cap)]);
  if (t.priceUsd != null) facts.push(["Price", fmtPrice(t.priceUsd)]);
  if (t.buyers24h != null && t.sellers24h != null) facts.push(["Buyers / sellers 24h", `${fmtCountShort(t.buyers24h)} / ${fmtCountShort(t.sellers24h)}`]);
  if (t.ageHours != null) facts.push(["Pool age", ageShort(t.ageHours)]);
  facts.push(["Screen", screenFact(t)]);
  const where = [t.launchpad ?? null, t.venue].filter(Boolean).join(", ");
  return {
    mint: t.mint,
    label: t.label,
    name: t.name || t.symbol,
    image: t.image,
    group: groupOf(t),
    c: { "5m": t.change5m, "1h": t.change1h, "6h": t.change6h, "24h": t.change24h },
    volume: t.volume24h,
    liquidity: t.liquidity,
    cap: t.cap,
    sub: {
      volume: `${fmtUsd(t.volume24h)} volume${where ? `, ${where}` : ""}`,
      cap: t.cap != null ? `${fmtUsd(t.cap)} ${t.capKind === "MC" ? "market cap" : "FDV"}` : "No market cap",
      liquidity: `${fmtUsd(t.liquidity)} liquidity${where ? `, ${where}` : ""}`,
    },
    facts,
    level: t.screen.level,
    signals: t.screen.signals.map((s) => s.label),
    lead: lead ? lead.detail : null,
    young,
  };
}

const TITLE = "Solana trenches";
const SUB = "Trending and new Solana tokens by pool age. Likely rugs hidden.";

export async function TrenchesSection() {
  const [data, jar] = await Promise.all([loadTrenches(), cookies()]);
  // The reader's window and size choice, so the server lays out the view the browser will show.
  const initial = jar.get(TRENCH_COOKIE)?.value ?? "";
  const head = <SectionHead id="trenches" title={TITLE} sub={SUB} />;
  if (data.status !== "ok" || !data.tiles.length) {
    return (
      <>
        {head}
        <StatusLine>
          {data.status !== "ok"
            ? "The trending and new-pool lists didn't load from CoinGecko just now, so the map is empty rather than stale. The page tries again within a minute."
            : `No token cleared the map's bar ($${TRENCH_BAR.minLiquidityUsd / 1000}K+ liquidity and $${TRENCH_BAR.minVolume24hUsd / 1000}K+ 24h volume) in this read of ${data.scanned} tokens.`}
        </StatusLine>
      </>
    );
  }

  const tiles = data.tiles;
  const hidden = tiles.filter((t) => t.screen.level === "likely-rug");
  const unchecked = tiles.filter((t) => t.candlesStatus !== "ok").length;
  const no5m = tiles.filter((t) => t.change5m == null).length;
  const no6h = tiles.filter((t) => t.change6h == null).length;

  return (
    <>
      <TrenchesMap id="trenches" title={TITLE} sub={SUB} tiles={tiles.map(toLite)} flagged={<FlaggedList tiles={hidden} />} initial={initial} />
      <Method className="mt-4">
        <p>
          The map covers {tiles.length} tokens, new pools included; the trending table below lists only GeckoTerminal&rsquo;s trending lists, so its counts differ. The
          map&rsquo;s bar: ${TRENCH_BAR.minLiquidityUsd / 1000}K+ liquidity and ${TRENCH_BAR.minVolume24hUsd / 1000}K+ volume in 24h, one tile per token (the trending
          table&rsquo;s pool when it has one, otherwise the deepest). Area is the square root of the chosen measure, so small tokens stay visible; market cap is FDV when
          CoinGecko has no market cap. Every change is GeckoTerminal&rsquo;s for that pool: 5m and 6h from one pools/multi read, 1h and 24h from the trending lists. For a
          pool younger than the window, the change covers its whole life.
          {no5m || no6h ? ` ${no5m} ${no5m === 1 ? "token has" : "tokens have"} no 5m change and ${no6h} no 6h change in this read; they are drawn dark in that view.` : ""}{" "}
          Read {data.scanned} tokens
          {data.newSource === "megafilter"
            ? " from the 24h, 6h and 1h trending lists and the CoinGecko megafilter (pools under 48h old)"
            : " from GeckoTerminal's trending lists"}
          ; {data.belowBar} fell under the bar. Stablecoins, SOL and mirrored assets are left out.
          {unchecked ? ` Chart-based signals were not checked for ${unchecked} ${unchecked === 1 ? "token" : "tokens"} whose candles weren't read.` : ""}
          {data.failures.length ? ` Didn't load: ${data.failures.join(", ")}.` : ""} Your window and size choices are kept in a cookie in this browser.{" "}
          <span title={SCREEN_METHOD} className="cursor-help text-ink-2 underline decoration-ink-4 underline-offset-4 max-md:hidden">
            How screening works
          </span>
        </p>
        {/* Touch has no hover tooltip: on phones the screening method is spelled out. */}
        <p className="md:hidden">
          <span className="text-ink-2">How screening works: </span>
          {SCREEN_METHOD}
        </p>
      </Method>
    </>
  );
}

/** The hidden tokens and the signals behind each, shown only with the map's flagged tiles. */
function FlaggedList({ tiles }: { tiles: TrenchTile[] }) {
  if (!tiles.length) return null;
  return (
    <div className="mt-8">
      <h3 className="text-[17px] leading-6 font-semibold text-ink">Hidden for likely rug signals</h3>
      <p className="mt-1 text-label text-ink-3">Heuristics on CoinGecko onchain data, not verdicts.</p>
      <ul className="mt-4 grid gap-x-10 lg:grid-cols-2">
        {tiles.slice(0, 16).map((t) => {
          const lead = leadSignal(t.screen);
          return (
            <li key={t.mint} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] gap-x-4 py-3 max-sm:grid-cols-1 max-sm:gap-y-1">
              <Link href={`/t/${t.mint}`} prefetch={false} className="group flex min-w-0 items-center gap-2.5 self-start max-sm:min-h-11">
                <TokenAvatar src={t.image} symbol={t.label} size={24} />
                <span className="truncate text-cell font-semibold text-ink group-hover:text-ink-hi">{t.label}</span>
              </Link>
              <span className="min-w-0">
                <span className="block text-cell text-ink-2">{t.screen.signals.map((s) => s.label).join(", ")}</span>
                {lead ? <span className="mt-1 block text-label text-ink-3">{lead.detail}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {tiles.length > 16 ? <p className="mt-2 text-label text-ink-3">And {tiles.length - 16} more on the map.</p> : null}
    </div>
  );
}

export function TrenchesSkeleton() {
  return (
    <>
      <SectionHead id="trenches" title={TITLE} sub={SUB} />
      {/* Holds the controls' and summary's height (two 48px segmented rows on phones), then the map at the shape it will
          render: the shared map switches to its 4:5 narrow layout under 640px of width, and so does this placeholder. */}
      <div className="mb-4 h-9 max-md:h-[216px]" />
      <div className="@container">
        <HeatmapSkeleton aspect={1.35} grouped className="@max-[640px]:hidden" />
        <HeatmapSkeleton aspect={4 / 5} grouped={false} className="@min-[640px]:hidden" />
      </div>
    </>
  );
}
