import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { Method } from "@/components/home/method";
import { TokenAvatar } from "@/components/ui/primitives";
import { BuyingTable } from "./buying-table";
import { getKolsView, THIN_LIQUIDITY_USD, MIN_BUYER_USD, type KolsView } from "./data";
import { fmtUtc, namesLine, usd } from "./format";
import { KolBoard } from "./kol-board";
import { KolMark, SectionHead } from "./parts";
import { TradesFeed } from "./trades-feed";

/* 96px between sections on desktop, 40px on phones. */
const SECTION = "mt-24 max-md:mt-10";

/**
 * The data part of /kols. From 1024px up the page opens on two columns: the
 * head, the sentence and four key figures on the left, a compact leaderboard
 * of the most active KOLs on the right. Then what KOLs are buying, the full
 * sortable board and the recent trades.
 */
export async function KolsBody({ head }: { head: ReactNode }) {
  const v = await getKolsView();
  if (v.status !== "ok") return <Offline v={v} head={head} />;

  const asOf = fmtUtc(v.asOf);
  return (
    <>
      <div className="grid grid-cols-1 gap-x-16 gap-y-12 max-md:gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:items-start">
      <div className="min-w-0">
      {head}
      <Sentence v={v} />

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-4 md:gap-x-8 md:gap-y-8 max-md:mt-8">
        <Stat label="Wallets that traded">
          <span className="num num-32 text-ink-hi max-md:text-[30px]">{v.totals.wallets}</span>
          <span className="ml-2 text-body text-ink-3">of {v.total}</span>
        </Stat>
        <Stat label="Trades">
          <span className="num num-32 text-ink-hi max-md:text-[30px]">{v.totals.trades.toLocaleString("en-US")}</span>
          <span className="ml-2 text-body text-ink-3 max-sm:hidden">in {v.totals.tokens.toLocaleString("en-US")} tokens</span>
        </Stat>
        <Stat label="Bought">
          <span className="num num-32 text-ink-hi max-md:text-[30px]">{usd(v.totals.boughtUsd)}</span>
        </Stat>
        <Stat label="Sold">
          <span className="num num-32 text-ink-hi max-md:text-[30px]">{usd(v.totals.soldUsd)}</span>
        </Stat>
      </dl>
      </div>
      <Leaders v={v} />
      </div>
      <Method className="mt-8 max-md:mt-5">
        <p>
          Last 24 hours as of {asOf}, from CoinGecko onchain trades. Trades are netted per transaction, so a swap routed through several pools counts once. SOL,
          stablecoins, wrapped BTC and ETH and staked SOL are the money side of a trade and are not counted as picks.
          {v.capped.count > 0 && v.capped.cutoff ? (
            <>
              {" "}
              {v.capped.count} {v.capped.count === 1 ? "wallet" : "wallets"} made more than 300 swaps; for those Scope read the latest 300, which reach back at least to{" "}
              {fmtUtc(v.capped.cutoff)}.
            </>
          ) : null}
        </p>
      </Method>
      {v.failed.length > 0 ? (
        <p className="mt-2 max-w-[92ch] text-cell text-ink-2">
          {v.loadedCount} of {v.total} wallets loaded. CoinGecko didn&rsquo;t answer for{" "}
          {namesLine(
            v.failed.map((i) => v.kols[i]),
            4,
          )}
          , so {v.failed.length === 1 ? "it is" : "they are"} left out of every figure; Scope tries again in a few minutes.
        </p>
      ) : null}

      <section className={SECTION} aria-labelledby="kols-buying">
        <SectionHead id="kols-buying" title="What KOLs are buying">
          Two or more KOLs each bought ${MIN_BUYER_USD}+ in 24h, most buyers first.
        </SectionHead>
        {v.buying.length > 0 ? (
          <BuyingTable rows={v.buying} kols={v.kols} tokens={v.tokens} thinUsd={THIN_LIQUIDITY_USD} total={v.buyingTotal} />
        ) : (
          <p className="mt-8 text-body text-ink-3">No token had two or more tracked buyers in the last 24 hours.</p>
        )}
        {v.metaFailed > 0 ? (
          <p className="mt-4 text-cell text-ink-2">Some token details didn&rsquo;t load from CoinGecko; those rows show a short address and no cap or liquidity.</p>
        ) : null}
      </section>

      <section className={SECTION} aria-labelledby="kols-board">
        <SectionHead id="kols-board" title="All tracked KOLs">
          {v.totals.wallets} wallets that traded in 24h, by USD traded. Open a row for its trades.
        </SectionHead>
        <KolBoard rows={v.board} kols={v.kols} tokens={v.tokens} asOf={v.asOf} />
        {v.quiet.length > 0 ? <QuietList v={v} /> : null}
      </section>

      <section className={SECTION} aria-labelledby="kols-feed">
        <SectionHead id="kols-feed" title="Recent trades">
          Newest first, as of {asOf}.
        </SectionHead>
        <TradesFeed rows={v.feed} kols={v.kols} tokens={v.tokens} asOf={v.asOf} />
      </section>
    </>
  );
}

const LEADERS = 6;

/** The most active KOLs by USD traded (bought plus sold), with their net side, linking to each wallet. */
function Leaders({ v }: { v: KolsView }) {
  const rows = [...v.board].sort((a, b) => b.boughtUsd + b.soldUsd - (a.boughtUsd + a.soldUsd)).slice(0, LEADERS);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="kols-leaders" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="kols-leaders" className="text-[17px] leading-6 font-semibold text-ink">
          Most active
        </h2>
        <span className="text-label text-ink-3">USD traded, 24h</span>
      </div>
      <ol className="mt-3">
        {rows.map((r, i) => {
          const kol = v.kols[r.k];
          const traded = r.boughtUsd + r.soldUsd;
          const net = r.boughtUsd - r.soldUsd;
          return (
            <li key={kol.wallet}>
              <Link
                href={`/w/${kol.wallet}`}
                className="group -mx-3 grid min-h-[60px] grid-cols-[20px_32px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-1.5 transition-colors hover:bg-[var(--ov-1)] active:bg-[var(--ov-1)]"
              >
                <span className="num text-label text-ink-3">{i + 1}</span>
                <KolMark kol={kol} />
                <span className="min-w-0">
                  <span className="block truncate text-body font-semibold text-ink transition-colors group-hover:text-ink-hi">{kol.name}</span>
                  <span className="num block truncate text-label text-ink-3">
                    {r.trades.toLocaleString("en-US")}
                    {r.capped ? "+" : ""} swaps, {r.tokens.toLocaleString("en-US")} {r.tokens === 1 ? "token" : "tokens"}
                  </span>
                </span>
                <span className="text-right whitespace-nowrap">
                  <span className="num block text-body text-ink">{usd(traded)}</span>
                  <span className={clsx("num block text-label", net > 0 ? "text-up" : net < 0 ? "text-down" : "text-ink-3")}>
                    {net > 0 ? "+" : net < 0 ? "−" : ""}
                    {usd(Math.abs(net))} net
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      <a href="#kols-board" className="lnk mt-2 inline-flex min-h-11 items-center text-cell text-ink-2">
        All {v.totals.wallets} KOLs
      </a>
    </section>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-cell text-ink-3">{label}</dt>
      <dd className="mt-2 flex items-baseline whitespace-nowrap">{children}</dd>
    </div>
  );
}

/** A token named in the sentence: its logo set into the line, then the symbol. */
function TokenName({ mint, symbol, image }: { mint: string; symbol: string; image: string | null }) {
  return (
    <Link href={`/t/${mint}`} className="whitespace-nowrap font-medium text-ink-hi transition-colors hover:text-ink">
      <TokenAvatar src={image} symbol={symbol} size={24} eager className="mr-2 align-[-4px]" />
      {symbol}
    </Link>
  );
}

/** The sentence of the day, built only from the sweep. */
function Sentence({ v }: { v: KolsView }) {
  const [first] = v.top;
  return (
    <p className="mt-10 max-w-[46ch] text-title font-normal text-ink-2 md:text-[26px] md:leading-[36px] max-md:mt-8 max-md:text-[20px] max-md:leading-[29px]">
      {first && v.top.length === 1 ? (
        <>
          <span className="font-medium text-ink-hi">{first.buyers} tracked wallets</span> bought <TokenName mint={first.mint} symbol={first.symbol} image={v.tokens[first.mint]?.image ?? null} /> in the last 24
          hours, more than any other token
          {first.sellers > 0 ? (
            <>
              , while <span className="text-ink-hi">{first.sellers}</span> sold it.
            </>
          ) : (
            "."
          )}
        </>
      ) : first ? (
        <>
          {v.top.map((b, i) => (
            <span key={b.mint}>
              {i > 0 ? (i === v.top.length - 1 ? " and " : ", ") : null}
              <TokenName mint={b.mint} symbol={b.symbol} image={v.tokens[b.mint]?.image ?? null} />
            </span>
          ))}{" "}
          drew the most buyers in the last 24 hours, <span className="font-medium text-ink-hi">{first.buyers} tracked wallets</span> each.
        </>
      ) : (
        <>No token drew two or more tracked buyers in the last 24 hours.</>
      )}{" "}
      <Balance v={v} />
    </p>
  );
}

/** The second sentence: which side outweighed the other across all wallets that traded. */
function Balance({ v }: { v: KolsView }) {
  const { boughtUsd: b, soldUsd: s, wallets } = v.totals;
  const gap = Math.abs(b - s);
  if (gap < Math.max(b, s) * 0.02) {
    return (
      <>
        Across the {wallets} wallets that traded, buying and selling were about even, near <span className="num text-ink-hi">{usd((b + s) / 2)}</span> each.
      </>
    );
  }
  return (
    <>
      Across the {wallets} wallets that traded, {s > b ? "selling" : "buying"} outweighed {s > b ? "buying" : "selling"} by{" "}
      <span className="num text-ink-hi">{usd(gap)}</span>.
    </>
  );
}

function QuietList({ v }: { v: KolsView }) {
  return (
    <>
      {/* Phones: the quiet wallets as a wrapping list of 44px names rather than a run of tiny inline links. */}
      <div className="mt-8 md:hidden">
        <p className="text-cell text-ink-2">No swaps in the last 24 hours ({v.quiet.length})</p>
        <ul className="mt-1 flex flex-wrap gap-x-5">
          {v.quiet.map((i) => {
            const k = v.kols[i];
            return (
              <li key={k.wallet} className="min-w-0 max-w-full">
                <Link href={`/w/${k.wallet}`} className="lnk inline-flex min-h-11 min-w-11 max-w-full items-center text-cell">
                  <span className="truncate">{k.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <QuietLine v={v} />
    </>
  );
}

function QuietLine({ v }: { v: KolsView }) {
  return (
    <p className="mt-8 max-w-[92ch] text-cell text-ink-3 max-md:hidden">
      <span className="text-ink-2">No swaps in the last 24 hours ({v.quiet.length}):</span>{" "}
      {v.quiet.map((i, n) => {
        const k = v.kols[i];
        return (
          <span key={k.wallet}>
            {n > 0 ? ", " : null}
            <Link href={`/w/${k.wallet}`} className="lnk">
              {k.name}
            </Link>
          </span>
        );
      })}
      .
    </p>
  );
}

/** Without activity (no key, or CoinGecko failed): say so, and still list the tracked wallets. */
function Offline({ v, head }: { v: KolsView; head: ReactNode }) {
  return (
    <>
      {head}
      <div className="mt-12 max-w-[64ch]">
        <p className="text-title text-ink-2">
          {v.status === "needs-key"
            ? "KOL trades aren’t available on this deployment right now; the tracked wallets are listed below."
            : "KOL activity didn’t load: CoinGecko didn’t answer for any tracked wallet."}
        </p>
        {v.status === "needs-key" ? null : <p className="mt-3 text-body text-ink-3">Scope tries again in a few minutes. The tracked wallets are listed below.</p>}
      </div>
      <section className={SECTION} aria-labelledby="kols-roster">
        <SectionHead id="kols-roster" title="Tracked KOLs">
          {v.total} wallets, in kolscan.io&rsquo;s leaderboard order.
        </SectionHead>
        <ul className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {v.kols.map((k) => (
            <li key={k.wallet} className="flex h-[60px] min-w-0 items-center gap-3">
              <KolMark kol={k} />
              <span className="flex min-w-0 items-baseline gap-2.5">
                <Link href={`/w/${k.wallet}`} className="truncate font-semibold text-ink transition-colors hover:text-ink-hi">
                  {k.name}
                </Link>
                {k.twitter ? (
                  <a href={`https://x.com/${k.twitter}`} target="_blank" rel="noreferrer noopener" className="lnk truncate text-cell">
                    @{k.twitter}
                  </a>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
