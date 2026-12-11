import Link from "next/link";
import clsx from "clsx";
import { Suspense, type ReactNode } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { bandPrinted, catalystsOnce, getWhyMoved, moversOnce, titleKey, type WhyMovedRow } from "@/lib/cg/markets";
import { CatalystFeed, feedMethod } from "./catalysts";
import { ago, Block, hhmm, SectionHead, TAP } from "./section";

/**
 * Why it moved (v5.2): one section for the page's catalysts. On top, the day's
 * notable movers beyond the movers band (top-100 and trending coins moving 5%+
 * with an item from the last 24 hours whose own words describe the move the
 * same way; lib/cg/markets.ts getWhyMoved), each beside its CoinGecko insight
 * or headline. Under them, the rest of CoinGecko's insights and headlines from
 * the last 72 hours (CatalystFeed), leaving out every item already printed
 * higher on the page (the movers band, the majors cards, the rows above), so
 * each insight appears once. Every row names its source and posting time; the
 * section says these are context posted around the move, never a proven cause.
 * Server only, no client code.
 */
export function WhyMovedSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="why-moved-title" className={clsx("min-w-0", className)}>
      <Suspense fallback={<WhySkeleton />}>
        <WhyBody />
      </Suspense>
    </section>
  );
}

const DESC = "Other movers with the news around them, then 72h of news. Context, not proof of cause.";
/** Feed items shown before "Show all" */
const FEED_FOLD = 6;

function Head({ aside }: { aside?: ReactNode }) {
  return <SectionHead id="why-moved-title" title="Why it moved" desc={DESC} aside={aside} />;
}

function basisText(r: WhyMovedRow): string {
  if (r.basis === "gainers") return `Top gainers, #${r.basisRank}`;
  if (r.basis === "losers") return `Top losers, #${r.basisRank}`;
  if (r.basis === "majors") return "Major";
  if (r.basis === "trending") return r.basisRank ? `Trending, #${r.basisRank}` : "Trending";
  return r.basisRank ? `Rank #${r.basisRank}` : "Top 100";
}

function sourceText(r: WhyMovedRow, now: number): string {
  if (r.meta) return r.kind === "insight" ? `CoinGecko insight, ${r.meta}` : r.meta;
  const when = r.postedAt ? `${ago(r.postedAt * 1000, now)}` : "";
  return [r.source, when].filter(Boolean).join(", ");
}

async function WhyBody() {
  const [d, cat, movers] = await Promise.all([getWhyMoved(), catalystsOnce(), moversOnce()]);
  if (d.status === "needs-key") {
    return (
      <>
        <Head />
        <p className="mt-6 max-w-[70ch] text-[15px] leading-[22px] text-ink-3">
          Reasons from CoinGecko insights and headlines need an Analyst key, and this deployment runs without one. The movers above still give reasons from sector and market data.
        </p>
      </>
    );
  }
  if (d.status !== "ok" && cat.status !== "ok") {
    return (
      <>
        <Head />
        <p className="mt-6 text-[15px] leading-[22px] text-ink-3">
          CoinGecko&rsquo;s movers and news didn&rsquo;t load just now ({d.failures.join("; ") || "no answer"}). The page tries again on the next refresh.
        </p>
      </>
    );
  }
  const now = d.status === "ok" ? d.asOf : cat.asOf;
  // Everything printed higher on the page or in the rows here, so the feed never prints an item twice.
  const printed = bandPrinted(movers);
  for (const r of d.rows) printed.add(titleKey(r.text));
  const left = cat.status === "ok" ? cat.items.filter((c) => printed.has(titleKey(c.title))).length : 0;
  const method =
    `The rows: top-100 and CoinGecko trending coins moving 5% or more in 24h, not already in the movers lists above, with an insight or headline from the last 24 hours whose words describe the move the same way ("rises", "falls" and the like). ` +
    `An insight beats a headline, then the newer item wins. The change is CoinGecko's 24h price change now, not the move since the item was posted. ` +
    `These items were posted around the move; they are context, not proof of what caused it. ` +
    (cat.status === "ok" ? `The feed under them: ${feedMethod(cat, left)}` : "") +
    (d.failures.length ? ` Didn't load this time: ${d.failures.join("; ")}.` : "");
  return (
    <>
      <Head
        aside={
          <>
            <span>
              As of <span className="num text-ink-2">{hhmm(now)}</span> UTC, CoinGecko
            </span>
            <Term tip={method} align="right" className={TAP}>
              Method
            </Term>
          </>
        }
      />
      {d.status !== "ok" ? (
        <p className="mt-6 max-w-[70ch] text-[15px] leading-[22px] text-ink-3">CoinGecko&rsquo;s movers lists didn&rsquo;t load just now, so only the news feed is shown.</p>
      ) : d.rows.length ? (
        <ul className="mt-6" aria-label="Movers beyond the lists above, with the insight or headline about each, biggest move first">
          {d.rows.map((r) => (
            <Row key={r.coin.id} r={r} now={now} />
          ))}
        </ul>
      ) : (
        <p className="mt-6 max-w-[70ch] text-[15px] leading-[22px] text-ink-3">
          No other mover today has an insight or headline whose words describe its move ({d.checked} coins checked). The movers lists above carry today&rsquo;s reasons.
        </p>
      )}
      <div className="mt-10">
        <h3 className="text-[17px] leading-6 font-semibold tracking-[-0.01em] text-ink-hi">More insights and headlines</h3>
        <p className="mt-1 text-[14px] leading-5 text-ink-3">
          Last {cat.status === "ok" ? cat.windowHours : 72}h, newest first, not repeating items above.
        </p>
        {cat.status === "ok" ? (
          <CatalystFeed cat={cat} movers={movers} exclude={printed} fold={FEED_FOLD} className="mt-4" />
        ) : (
          <p className="mt-4 text-[15px] leading-[22px] text-ink-3">CoinGecko&rsquo;s insights and headlines didn&rsquo;t load just now. The page tries again on the next refresh.</p>
        )}
      </div>
    </>
  );
}

function CoinLink({ r, className, children, label }: { r: WhyMovedRow; className?: string; children: ReactNode; label?: string }) {
  return r.coin.external ? (
    <a href={r.coin.href} target="_blank" rel="noreferrer noopener" className={className} aria-label={label}>
      {children}
    </a>
  ) : (
    <Link href={r.coin.href} prefetch={false} className={className} aria-label={label}>
      {children}
    </Link>
  );
}

function Row({ r, now }: { r: WhyMovedRow; now: number }) {
  const words = r.text.replace(/\s+/g, " ").trim();
  return (
    <li className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)] items-start gap-x-8 py-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] max-md:grid-cols-1 max-md:gap-y-3">
      <div className="flex min-w-0 items-start gap-3 max-md:items-center">
        <CoinLink r={r} className="relative flex-none rounded-[8px] before:absolute before:inset-[-4px] before:content-['']" label={`${r.coin.name}${r.coin.external ? " on CoinGecko" : ""}`}>
          <TokenAvatar src={r.coin.image} symbol={r.coin.symbol} size={36} />
        </CoinLink>
        <span className="flex min-w-0 flex-1 flex-col max-md:flex-row max-md:items-center max-md:justify-between max-md:gap-4">
          <span className="flex min-w-0 flex-col">
            <CoinLink r={r} className="truncate text-[15px] leading-5 font-semibold text-ink-hi hover:text-ink-hi max-md:-my-3 max-md:py-3">
              {r.coin.name}
            </CoinLink>
            <span className="truncate text-[13px] leading-[18px] text-ink-3">
              {r.coin.symbol}, {basisText(r)}
            </span>
          </span>
          <span className="mt-2 flex items-baseline gap-2 max-md:mt-0 max-md:flex-col max-md:items-end max-md:gap-0">
            <Signed value={r.coin.change24h} className="num text-[17px] leading-[22px]" />
            <span className="text-[13px] leading-[18px] text-ink-3">24h, now</span>
          </span>
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-[16px] leading-6 tracking-[-0.01em] text-pretty text-ink">
          {r.url ? (
            <a href={r.url} target="_blank" rel="noreferrer noopener" className="transition-colors duration-100 hover:text-ink-hi">
              {words}
              <span className="ml-1 text-ink-3" aria-hidden>
                ↗
              </span>
            </a>
          ) : (
            <CoinLink r={r} className="transition-colors duration-100 hover:text-ink-hi">
              {words}
            </CoinLink>
          )}
        </p>
        {r.detail ? <p className="mt-1 line-clamp-2 max-w-[80ch] text-[14px] leading-5 text-ink-3">{r.detail}</p> : null}
        <p className="mt-1.5 text-[13px] leading-[18px] text-ink-3">
          {sourceText(r, now)}
          {/\d%/.test(words) ? <span>. A figure in the title is from its posting time</span> : null}
        </p>
      </div>
    </li>
  );
}

function WhySkeleton() {
  return (
    <div aria-busy="true">
      <Head />
      <div className="mt-6">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="grid grid-cols-[220px_minmax(0,1fr)] items-start gap-x-8 py-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] max-md:grid-cols-1">
            <Block className="h-14 w-44" />
            <div className="max-md:hidden">
              <Block className="h-6 w-11/12" />
              <Block className="mt-2 h-[18px] w-40" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
