import { io } from "next/cache";
import Link from "next/link";
import { TokenAvatar } from "@/components/ui/primitives";
import { buildReason } from "@/lib/analysis/movers";
import { BENCHMARK_ID, SOLANA_ECOSYSTEM, type SolanaCatalysts } from "@/lib/cg/solana-catalysts";
import type { TrenchTile } from "@/lib/cg/trenches";
import { fmtUsd } from "@/lib/format";
import type { MoverCoin, MoverHeadline, MoverInsight, MoverReason, MoverRow } from "@/lib/movers-types";
import { Pct } from "./marks";
import { MoreRows } from "./more-rows";
import { Bone, fmtCountShort } from "./parts";
import { loadCategoryMoves, loadKolsView, loadMovers, loadSolCatalysts, loadTrenches } from "./solana-data";
import { agoShort, SectionHead, StatusLine } from "./solana-parts";
import { Method } from "./method";

/**
 * Why they moved (v5.1): Solana's largest coins and today's biggest trending
 * moves, each with the strongest evidence Scope can show for its 24h move.
 *
 *  - Large coins: SOL and the ecosystem coins Scope reads news for
 *    (lib/cg/solana-catalysts.ts), plus any Solana-native coin among the
 *    Markets movers (top 250). The reason is built by the movers analysis
 *    (lib/analysis/movers.ts, read-only): a CoinGecko insight or headline tied
 *    to the coin whose own words describe the move, else a sector move, else
 *    the market (BTC), else what was checked and found nothing. A Markets
 *    mover keeps the exact reason /markets shows.
 *  - Trending tokens: no news is read for them, and the row says so. What it
 *    shows is the onchain picture over the same 24h (buyers against sellers,
 *    volume, KOL wallets that bought), never worded as a cause.
 *
 * Every row names its source and window; an item's figures are the coin's
 * now, over 24h, never "since the news".
 */

type Kind = MoverReason["source"] | "onchain";

type Row = {
  key: string;
  symbol: string;
  name: string;
  image: string | null;
  href: string;
  external: boolean;
  change: number | null;
  sinceLaunch: boolean;
  kind: Kind;
  text: string;
  link: string | null;
  source: string;
  facts: string[];
  also: { label: string; text: string; href: string | null } | null;
};

const LARGE_MAX = 8;
const TRENDING_MAX = 4;
const TRENDING_MIN_VOLUME = 1_000_000;
const TRENDING_MIN_MOVE = 15;
/** Rows shown on phones before the rest fold behind "Show N more". */
const PHONE_LARGE = 4;
const PHONE_TRENDING = 2;
const PHONE_POSTED = 3;

const SOURCE_WORDS: Record<MoverReason["source"], string> = {
  insight: "CoinGecko insight",
  headline: "Headline",
  sector: "Sector move",
  market: "Market move, CoinGecko 24h",
  none: "Checked, nothing found",
  flat: "CoinGecko, 24h",
};

function sourceOf(r: MoverReason): string {
  const base = SOURCE_WORDS[r.source];
  if (r.source === "insight" || r.source === "headline" || r.source === "sector") return r.meta ? `${base}, ${r.meta}` : base;
  if (r.source === "none" && r.meta) return `${base}; ${r.meta}`;
  return base;
}

function fromReason(c: Pick<MoverCoin, "id" | "symbol" | "name" | "image" | "change24h" | "href" | "external">, reason: MoverReason): Row {
  return {
    key: `c-${c.id}`,
    symbol: c.symbol,
    name: c.name,
    image: c.image,
    href: c.href,
    external: c.external,
    change: c.change24h,
    sinceLaunch: false,
    kind: reason.source,
    text: reason.text,
    link: reason.href,
    source: sourceOf(reason),
    facts: reason.facts.slice(0, 2),
    also: reason.also ? { label: reason.also.label, text: reason.also.text, href: reason.also.href } : null,
  };
}

/** An ecosystem coin that isn't among the Markets movers: its reason from the same analysis, on Scope's own news reads. */
function ecoRow(
  c: (typeof SOLANA_ECOSYSTEM)[number],
  cats: SolanaCatalysts,
  categoryMoves: Parameters<typeof buildReason>[0]["categoryMoves"],
  btc24h: number | null,
  now: number,
): Row | null {
  const n = cats.now[c.id];
  if (!n || n.change24h == null) return null;
  const coin: MoverCoin = {
    id: c.id,
    symbol: c.symbol,
    name: c.name,
    image: n.image,
    rank: n.rank,
    price: n.usd,
    change1h: n.change1h,
    change24h: n.change24h,
    change7d: n.change7d,
    marketCap: n.marketCap,
    marketCapChange24h: n.marketCapChange24h,
    volume24h: n.volume24h,
    ath: n.ath,
    athDate: n.athDate,
    spark7d: [],
    href: `/t/${c.mint}`,
    external: false,
    solanaMint: c.mint,
  };
  const read = cats.status === "ok";
  const insightsFailed = cats.failed.includes(`${c.name} insights`);
  const newsFailed = cats.failed.includes(`${c.name} news`);
  const insights: MoverInsight[] | null =
    read && !insightsFailed
      ? cats.items.filter((x) => x.kind === "insight" && x.coin.id === c.id).map((x) => ({ title: x.title, postedAt: x.time, relatedCoinIds: x.related.length ? x.related : [c.id] }))
      : null;
  const headlines: MoverHeadline[] | null =
    read && !newsFailed
      ? cats.items
          .filter((x) => x.kind === "headline" && x.coin.id === c.id && x.url)
          .map((x) => ({ title: x.title, url: x.url as string, source: x.source, postedAt: x.time, relatedCoinIds: x.related.length ? x.related : [c.id], type: "news" }))
      : null;
  const reason = buildReason({
    coin,
    now,
    keyed: cats.status !== "needs-key",
    insights,
    headlines,
    // Scope doesn't read these coins' categories, so no sector reason is claimed for them.
    // An empty list (not null) keeps that from being reported as "Sector data didn't load".
    categories: [],
    categoryMoves,
    market: { btc24h, total24h: null },
  });
  return fromReason(coin, reason);
}

function trendingRow(t: TrenchTile, kolBuyers: number): Row {
  const facts: string[] = [];
  const parts: string[] = [];
  if (t.buyers24h != null && t.sellers24h != null && t.buyers24h > 0 && t.sellers24h > 0) {
    const more = t.buyers24h >= t.sellers24h;
    const ratio = more ? t.buyers24h / t.sellers24h : t.sellers24h / t.buyers24h;
    parts.push(`${more ? "Buyers outnumbered sellers" : "Sellers outnumbered buyers"} ${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)} to 1 on ${fmtUsd(t.volume24h)} of volume`);
    facts.push(`${fmtCountShort(t.buyers24h)} unique buyers and ${fmtCountShort(t.sellers24h)} sellers in 24h`);
  } else {
    parts.push(`${fmtUsd(t.volume24h)} of volume`);
  }
  if (kolBuyers > 0) parts.push(`${kolBuyers} tracked KOL ${kolBuyers === 1 ? "wallet" : "wallets"} bought it`);
  if (t.trendingRank != null && t.sources.includes("trending-24h")) facts.push(`#${t.trendingRank} on GeckoTerminal's 24h Solana trending list`);
  else if (t.sources.includes("new")) facts.push("A pool under 48 hours old, from the new-pool scan");
  if (t.screen.level === "caution") facts.push("Caution signals from Scope's rug screen (a heuristic)");
  const young = t.ageHours != null && t.ageHours < 24;
  return {
    key: `t-${t.mint}`,
    symbol: t.symbol || t.label,
    name: t.name || t.symbol,
    image: t.image,
    href: `/t/${t.mint}`,
    external: false,
    change: t.change24h,
    sinceLaunch: young,
    kind: "onchain",
    text: `${parts.join("; ")}.`,
    link: null,
    source: "Onchain flow, GeckoTerminal; no news read",
    facts: facts.slice(0, 2),
    also: null,
  };
}

const HEAD_SUB = "The evidence that fits each 24h move, not proof of cause.";

function Head() {
  return <SectionHead id="why" title="Why they moved" sub={HEAD_SUB} />;
}

export async function WhyMovedSection() {
  const [movers, cats, trenches, kols, categoryMoves] = await Promise.all([loadMovers(), loadSolCatalysts(), loadTrenches(), loadKolsView(), loadCategoryMoves()]);
  await io();
  // eslint-disable-next-line react-hooks/purity -- request-time clock, after io()
  const now = Date.now();

  // 1. Solana-native coins among the Markets movers keep the reason /markets shows.
  const fromMovers: MoverRow[] = movers ? [...movers.majors.filter((m) => m.id === "solana"), ...movers.gainers, ...movers.losers].filter((m) => m.solanaMint) : [];
  const seen = new Set<string>();
  const large: Row[] = [];
  for (const m of fromMovers) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    large.push(fromReason(m, m.reason));
  }
  // 2. The ecosystem coins Scope reads news for, with the same analysis.
  const btc24h = movers?.market.btc24h ?? cats.now[BENCHMARK_ID]?.change24h ?? null;
  for (const c of SOLANA_ECOSYSTEM) {
    if (seen.has(c.id)) continue;
    const row = ecoRow(c, cats, categoryMoves, btc24h, now);
    if (!row) continue;
    // A coin that barely moved needs no reason; SOL stays as the benchmark.
    if (c.id !== "solana" && (row.kind === "flat" || Math.abs(row.change ?? 0) < 1)) continue;
    seen.add(c.id);
    large.push(row);
  }
  large.sort((a, b) => (a.key === "c-solana" ? -1 : b.key === "c-solana" ? 1 : Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0)));
  const largeShown = large.slice(0, LARGE_MAX);

  // 3. Trending tokens: the biggest 24h moves among liquid, unflagged tokens on the map.
  const kolBy = new Map<string, number>();
  if (kols?.status === "ok") for (const b of kols.buying) kolBy.set(b.mint, b.buyers.length);
  const trending = trenches.tiles
    .filter(
      (t) =>
        t.screen.level !== "likely-rug" &&
        t.volume24h >= TRENDING_MIN_VOLUME &&
        t.change24h != null &&
        Math.abs(t.change24h) >= TRENDING_MIN_MOVE &&
        !SOLANA_ECOSYSTEM.some((c) => c.mint === t.mint),
    )
    .sort((a, b) => Math.abs(b.change24h ?? 0) - Math.abs(a.change24h ?? 0))
    .slice(0, TRENDING_MAX)
    .map((t) => trendingRow(t, kolBy.get(t.mint) ?? 0));

  // Also posted: the newest items that aren't already a row's reason.
  const used = new Set([...largeShown, ...trending].flatMap((r) => [r.text, r.also?.text ?? ""]));
  const posted = cats.items.filter((x) => !used.has(x.title) && now - x.time * 1000 < 48 * 3600 * 1000).slice(0, 5);
  // On phones the first PHONE_POSTED show and the rest fold behind "Show N more" (never a fold of one).
  const postedCut = posted.length - PHONE_POSTED >= 2 ? PHONE_POSTED : posted.length;
  const postedRow = (x: (typeof posted)[number]) => {
    const n = cats.now[x.coin.id];
    const title = <span className="text-cell text-pretty text-ink">{x.title}</span>;
    const ago = agoShort(x.time * 1000, now);
    // Phones (under 640px) drop the time column: the title (a 44px link, text centred) spans the row and
    // one line under it leads with the time ("1h ago, CoinGecko insight") with the coin tag at its end, as on Markets.
    return (
      <li
        key={x.key}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-2 sm:grid-cols-[64px_minmax(0,1fr)] sm:gap-x-5 sm:py-3 sm:max-md:gap-y-2 md:grid-cols-[72px_120px_minmax(0,1fr)_minmax(0,200px)]"
      >
        <span className="num pt-0.5 text-label text-ink-3 max-sm:hidden">{ago}</span>
        <Link
          href={`/t/${x.coin.mint}`}
          prefetch={false}
          className="flex items-center gap-2 pt-0.5 max-md:min-h-11 max-md:pt-0 max-sm:col-start-2 max-sm:row-start-2 max-sm:self-center sm:max-md:col-start-2 sm:max-md:row-start-2 sm:max-md:self-start"
        >
          <TokenAvatar src={n?.image ?? null} symbol={x.coin.symbol} size={20} />
          <span className="text-label font-semibold text-ink-2">{x.coin.symbol}</span>
        </Link>
        <span className="min-w-0 max-sm:col-span-2 max-sm:row-start-1 sm:max-md:col-start-2 sm:max-md:row-start-1">
          {x.url ? (
            <a href={x.url} target="_blank" rel="noreferrer noopener" className="lnk max-md:min-h-11 max-sm:flex max-sm:items-center sm:max-md:block">
              <span>
                {title}
                <span className="go" aria-hidden>
                  ↗
                </span>
              </span>
            </a>
          ) : (
            <Link href={`/t/${x.coin.mint}`} prefetch={false} className="lnk max-md:min-h-11 max-sm:flex max-sm:items-center sm:max-md:block">
              <span>{title}</span>
            </Link>
          )}
        </span>
        <span className="pt-0.5 text-label text-ink-3 max-sm:col-start-1 max-sm:row-start-2 max-sm:self-center max-sm:pt-0 sm:max-md:col-start-2 md:text-right">
          <span className="sm:hidden">
            <span className="num text-ink-2">{ago}</span>,{" "}
          </span>
          {x.kind === "insight" ? "CoinGecko insight" : `Headline, ${x.source}`}
        </span>
      </li>
    );
  };

  const note =
    cats.status === "needs-key"
      ? "CoinGecko insights and headlines need an Analyst API key, which this deployment doesn't have, so reasons rest on sector and market moves only."
      : cats.status === "unavailable"
        ? "CoinGecko insights and headlines didn't load just now, so reasons rest on sector and market moves only."
        : cats.failed.length
          ? `Didn't load: ${cats.failed.join(", ")}.`
          : null;

  if (!largeShown.length && !trending.length) {
    return (
      <>
        <Head />
        <StatusLine>CoinGecko&rsquo;s market figures and the trending lists didn&rsquo;t load just now, so there are no moves to explain. The page tries again within a minute.</StatusLine>
      </>
    );
  }

  return (
    <>
      <Head />
      {largeShown.length ? (
        <Group
          title="Solana's large coins"
          sub="Moves of 1% or more, with CoinGecko news."
          subTitle={`SOL and the Solana coins Scope reads CoinGecko news for (${SOLANA_ECOSYSTEM.map((c) => c.symbol).join(", ")}), plus any Solana coin among the top 250 movers. Coins that moved under 1% are left out.`}
          rows={largeShown}
          phone={PHONE_LARGE}
          noun="coins"
        />
      ) : null}
      {trending.length ? (
        <Group
          title="Trending tokens"
          sub={`$${TRENDING_MIN_VOLUME / 1e6}M+ volume, no rug signals. Onchain data, no news.`}
          subTitle={`The biggest 24h moves among tokens on the trenches map with $${TRENDING_MIN_VOLUME / 1e6}M+ of volume and no likely rug signals. Scope reads no news for these tokens; each line is what the onchain data shows.`}
          className="mt-12 max-sm:mt-10"
          rows={trending}
          phone={PHONE_TRENDING}
          noun="tokens"
        />
      ) : null}
      {posted.length ? (
        <div className="mt-12 max-sm:mt-10">
          <h3 className="text-[17px] leading-6 font-semibold text-ink">Also posted on CoinGecko</h3>
          <ul className="mt-3">{posted.slice(0, postedCut).map(postedRow)}</ul>
          {posted.length > postedCut ? (
            <MoreRows count={posted.length - postedCut} noun={posted.length - postedCut === 1 ? "post" : "posts"} list="ul">
              {posted.slice(postedCut).map(postedRow)}
            </MoreRows>
          ) : null}
        </div>
      ) : null}
      <Method className="mt-6">
        <p>
        Moves are CoinGecko&rsquo;s over the last 24 hours (GeckoTerminal&rsquo;s for trending tokens; since launch for pools under a day old). A reason is an insight or
        headline about the coin from the last 24 hours whose own words describe the move, a CoinGecko category that moved with it, or the market (BTC); the same rules as
        Markets&rsquo; movers. {note ?? ""}
        </p>
      </Method>
    </>
  );
}

/**
 * A group of rows. On phones only the first `phone` rows show and the rest
 * fold behind one "Show N more" button (MoreRows), so the section is a few
 * screens long rather than a dozen; a fold that would hide a single row is
 * not made. From 640px up every row shows.
 */
function Group({ title, sub, subTitle, rows, phone, noun, className }: { title: string; sub: string; subTitle?: string; rows: Row[]; phone: number; noun: string; className?: string }) {
  const cut = rows.length - phone >= 2 ? phone : rows.length;
  const rest = rows.slice(cut);
  return (
    <div className={className}>
      <h3 className="text-[17px] leading-6 font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-[96ch] text-label text-pretty text-ink-3" title={subTitle}>
        {sub}
      </p>
      <ol className="mt-2">
        {rows.slice(0, cut).map((r) => (
          <WhyRow key={r.key} r={r} />
        ))}
      </ol>
      {rest.length ? (
        <MoreRows count={rest.length} noun={noun}>
          {rest.map((r) => (
            <WhyRow key={r.key} r={r} />
          ))}
        </MoreRows>
      ) : null}
    </div>
  );
}

function WhyRow({ r }: { r: Row }) {
  const text = <span className="text-body text-pretty text-ink">{r.text}</span>;
  const coin = (
    <>
      <TokenAvatar src={r.image} symbol={r.symbol} size={36} />
      <span className="min-w-0">
        <span className="block truncate text-body font-semibold text-ink group-hover:text-ink-hi">{r.name}</span>
        <span className="block truncate text-label text-ink-3">{r.symbol}</span>
      </span>
    </>
  );
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 gap-y-2 py-5 lg:grid-cols-[minmax(0,190px)_88px_minmax(0,1fr)]">
      {r.external ? (
        <a href={r.href} target="_blank" rel="noreferrer noopener" className="group flex min-w-0 items-center gap-3 max-md:min-h-11">
          {coin}
        </a>
      ) : (
        <Link href={r.href} prefetch={false} className="group flex min-w-0 items-center gap-3 max-md:min-h-11">
          {coin}
        </Link>
      )}
      <span className="flex flex-col items-end pt-1 lg:items-start">
        {r.change != null ? <Pct value={r.change} className="num-17" /> : <span className="text-label text-ink-3">No data</span>}
        <span className="text-label text-ink-3">{r.sinceLaunch ? "since launch" : "24h"}</span>
      </span>
      <span className="col-span-2 min-w-0 lg:col-span-1 lg:pt-1.5">
        {r.link ? (
          <a href={r.link} target="_blank" rel="noreferrer noopener" className="lnk max-md:block">
            {text}
            <span className="go" aria-hidden>
              ↗
            </span>
          </a>
        ) : (
          text
        )}
        {r.facts.length ? (
          <span className="mt-1.5 flex flex-wrap gap-x-5 gap-y-0.5 text-label text-ink-3">
            {r.facts.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </span>
        ) : null}
        {r.also ? (
          <span className="mt-1.5 block text-label text-pretty text-ink-3">
            {r.also.label}:{" "}
            {r.also.href ? (
              <a href={r.also.href} target="_blank" rel="noreferrer noopener" className="lnk text-ink-2 max-md:flex max-md:min-h-11 max-md:items-center max-md:text-cell">
                {r.also.text}
              </a>
            ) : (
              <span className="text-ink-2">{r.also.text}</span>
            )}
          </span>
        ) : null}
      </span>
      <span className="col-span-2 text-label text-pretty text-ink-3 lg:col-span-1 lg:col-start-3">{r.source}</span>
    </li>
  );
}

export function WhyMovedSkeleton() {
  return (
    <>
      <Head />
      <div className="space-y-8" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 lg:grid-cols-[210px_104px_minmax(0,1fr)_210px]">
            <span className="flex items-center gap-3">
              <Bone className="size-9 rounded-[9px]" />
              <Bone className="h-5 w-24" />
            </span>
            <Bone className="h-5 w-16" />
            <Bone className="h-5 w-full max-lg:hidden" />
            <Bone className="h-4 w-32 max-lg:hidden" />
          </div>
        ))}
      </div>
    </>
  );
}
