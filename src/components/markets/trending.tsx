import Link from "next/link";
import clsx from "clsx";
import { Suspense, type ReactNode } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { Figure, Price, Signed } from "@/components/ui/figure";
import { getTrendingSearches, type TrendingCategory, type TrendingSearchCoin } from "@/lib/cg/markets";
import { Block, hhmm, SectionHead } from "./section";

/**
 * CoinGecko trending searches: the coins people searched most on CoinGecko
 * in the last 24 hours (CoinGecko's own order), and the categories trending
 * the same way. Attention, not performance: each row carries its 24h price
 * change so the two can be compared, nothing more.
 */
export function TrendingSearchesSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="searches-title" className={clsx("min-w-0", className)}>
      <Suspense fallback={<TrendingSkeleton />}>
        <TrendingBody />
      </Suspense>
    </section>
  );
}

const SHOWN = 10;

function Head({ aside }: { aside?: ReactNode }) {
  return <SectionHead id="searches-title" size="md" title="Trending on CoinGecko" desc="Most searched, last 24h." aside={aside} />;
}

async function TrendingBody() {
  const t = await getTrendingSearches();
  if (t.status !== "ok" || (!t.coins.length && !t.categories.length)) {
    return (
      <>
        <Head />
        <p className="mt-6 text-[15px] leading-[22px] text-ink-3">CoinGecko&rsquo;s trending searches didn&rsquo;t load just now.</p>
      </>
    );
  }
  return (
    <>
      <Head
        aside={
          t.asOf ? (
            <span>
              <span className="num text-ink-2">{hhmm(t.asOf)}</span> UTC
            </span>
          ) : null
        }
      />
      {t.coins.length ? (
        <>
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 pb-2 text-label text-ink-3">
            <span>Coin</span>
            <span className="text-right">Price, 24h</span>
          </div>
          <ul aria-label="Trending coins">
            {t.coins.slice(0, SHOWN).map((c) => (
              <CoinRow key={c.id} c={c} />
            ))}
          </ul>
          {t.coins.length > SHOWN ? (
            <p className="mt-3 text-label text-ink-3">
              {t.coins.length - SHOWN} more on CoinGecko:{" "}
              {t.coins
                .slice(SHOWN)
                .map((c) => c.symbol)
                .join(", ")}
            </p>
          ) : null}
        </>
      ) : null}
      {t.categories.length ? (
        <div className="mt-10">
          <h3 className="text-[17px] leading-6 font-semibold text-ink">Trending categories</h3>
          <p className="mt-1 text-label text-ink-3">Market-cap change, 24h</p>
          <ul className="mt-3" aria-label="Trending categories">
            {t.categories.map((c) => (
              <CategoryRow key={c.slug} c={c} />
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function CoinRow({ c }: { c: TrendingSearchCoin }) {
  const inner = (
    <>
      <TokenAvatar src={c.image} symbol={c.symbol} size={28} />
      <span className="min-w-0">
        <span className="block truncate text-[15px] leading-5 font-medium text-ink">{c.name}</span>
        <span className="block text-label text-ink-3">
          {c.symbol}
          {c.marketCapRank != null ? <span className="num ml-2">#{c.marketCapRank}</span> : null}
        </span>
      </span>
      <span className="flex flex-col items-end">
        <Price v={c.price} size={14} className="text-ink-2" />
        <Signed value={c.change24h} className="num-14" />
      </span>
    </>
  );
  const cls =
    "grid min-h-[56px] grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 py-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] transition-colors duration-100 hover:bg-[var(--ov-1)] focus-visible:shadow-[var(--ring-focus)]";
  return (
    <li>
      {c.external ? (
        <a href={c.href} target="_blank" rel="noreferrer noopener" className={cls} aria-label={`${c.name} on CoinGecko`}>
          {inner}
        </a>
      ) : (
        <Link href={c.href} prefetch={false} className={cls}>
          {inner}
        </Link>
      )}
    </li>
  );
}

function CategoryRow({ c }: { c: TrendingCategory }) {
  return (
    <li>
      <a
        href={c.href}
        target="_blank"
        rel="noreferrer noopener"
        className="grid min-h-[48px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 py-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] transition-colors duration-100 hover:bg-[var(--ov-1)] focus-visible:shadow-[var(--ring-focus)] max-sm:min-h-[52px] max-sm:grid-cols-[minmax(0,1fr)_auto]"
        aria-label={`${c.name} on CoinGecko`}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="sm:hidden">
            <Logos urls={c.top3} slot />
          </span>
          <span className="min-w-0 truncate text-[15px] leading-5 text-ink">{c.name}</span>
        </span>
        <span className="flex items-center gap-2 max-sm:hidden">
          <Logos urls={c.top3} />
          {c.marketCap != null ? <Figure value={c.marketCap} size={13} className="text-ink-3" /> : null}
        </span>
        <Signed value={c.change24h} className="num-14 w-[64px] text-right" />
      </a>
    </li>
  );
}

/** Up to three category logos, side by side (never stacked circles). */
export function Logos({ urls, slot = false }: { urls: string[]; /** keep the 3-logo width even with fewer, so names align */ slot?: boolean }) {
  if (!urls.length && !slot) return null;
  return (
    <span className={clsx("flex shrink-0 gap-1", slot && "w-[62px]")} aria-hidden>
      {urls.slice(0, 3).map((u) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={u} src={u} alt="" width={18} height={18} loading="lazy" decoding="async" className="size-[18px] rounded-[4px] object-cover" />
      ))}
    </span>
  );
}

function TrendingSkeleton() {
  return (
    <div aria-busy="true">
      <Head />
      <div className="mt-5">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-[56px] items-center gap-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
            <Block className="size-7" />
            <Block className="h-4 flex-1" />
            <Block className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
