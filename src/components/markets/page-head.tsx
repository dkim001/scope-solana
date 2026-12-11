import Link from "next/link";
import { TokenAvatar } from "@/components/ui/primitives";
import { Suspense } from "react";
import { getDaySentence } from "@/lib/cg/markets";
import { Block, hhmm, TAP } from "./section";

/**
 * The Markets page head: a 40px title with one grey descriptor, a clear way
 * to the Solana page on the right, then the sentence of the day under it
 * (streamed). The sentence is either a CoinGecko insight, quoted and
 * attributed with its posting time, or a sentence Scope builds from
 * CoinGecko's market figures, labelled as such.
 */
export function MarketsHead() {
  return (
    <header className="flex flex-col gap-8 max-sm:gap-7">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <h1 className="text-[40px] leading-[44px] font-semibold tracking-[-0.025em] text-ink-hi max-sm:text-[34px] max-sm:leading-[40px]">Markets</h1>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-[22px] text-ink-3">
            All of crypto over 24 hours, from CoinGecko.
          </p>
        </div>
        <SolanaLink />
      </div>
      <Suspense fallback={<SentenceSkeleton />}>
        <Sentence />
      </Suspense>
    </header>
  );
}

/** The way to the Solana page: a plain, labelled link button, not an ad. */
function SolanaLink() {
  return (
    <Link
      href="/"
      prefetch={false}
      className="group inline-flex h-11 items-center gap-3 rounded-[10px] bg-[var(--ov-2)] pr-4 pl-4 text-[15px] leading-5 font-medium text-ink transition-colors duration-150 hover:bg-[var(--ov-3)] hover:text-ink-hi focus-visible:shadow-[var(--ring-focus)] max-sm:w-full max-sm:justify-between"
    >
      <span>
        Solana markets
        <span className="ml-2 font-normal text-ink-3 max-md:hidden">trending pools, launches, screening</span>
      </span>
      <span aria-hidden className="text-ink-2 transition-transform duration-150 group-hover:translate-x-0.5">
        →
      </span>
    </Link>
  );
}

async function Sentence() {
  const s = await getDaySentence();
  if (!s) {
    return <p className="text-[15px] leading-[22px] text-ink-3">Today&rsquo;s summary didn&rsquo;t load: CoinGecko&rsquo;s market figures and insights were unavailable just now.</p>;
  }
  const quoted = s.kind === "insight";
  return (
    <section aria-label="Sentence of the day" className="min-w-0 pt-2" title={quoted ? "The figure in the title is CoinGecko’s at posting time." : undefined}>
      <p className="max-w-[1040px] text-[26px] leading-[34px] font-normal tracking-[-0.016em] text-pretty text-ink max-sm:text-[21px] max-sm:leading-[29px]">
        {quoted ? <>&ldquo;{s.text}&rdquo;</> : s.text}
      </p>
      {s.detail ? <p className="mt-3 line-clamp-2 max-w-[78ch] text-[15px] leading-[22px] text-ink-3">{s.detail}</p> : null}
      <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-label text-ink-3">
        <span>
          <span className="text-ink-2">{s.source}</span>
          {s.at ? (
            <>
              {quoted ? ", posted " : ", as of "}
              <span className="num">{hhmm(s.at)}</span> UTC
            </>
          ) : null}
        </span>
        {s.coin ? (
          s.coin.external ? (
            <a href={s.coin.href} target="_blank" rel="noreferrer noopener" className={`lnk relative inline-flex items-center gap-2 self-center ${TAP}`}>
              <TokenAvatar src={s.coin.image} symbol={s.coin.symbol} size={20} />
              {s.coin.symbol} on CoinGecko <span aria-hidden>↗</span>
            </a>
          ) : (
            <Link href={s.coin.href} prefetch={false} className={`lnk relative inline-flex items-center gap-2 self-center ${TAP}`}>
              <TokenAvatar src={s.coin.image} symbol={s.coin.symbol} size={20} />
              Open {s.coin.symbol} <span aria-hidden>→</span>
            </Link>
          )
        ) : null}
      </p>
    </section>
  );
}

function SentenceSkeleton() {
  return (
    <div className="pt-2" aria-busy="true">
      <Block className="h-[30px] w-11/12" />
      <Block className="mt-2 h-[30px] w-2/3" />
      <Block className="mt-4 h-[18px] w-72" />
    </div>
  );
}
