import Link from "next/link";
import { getHlPerps, perpFor, type HlPerp } from "@/lib/hyperliquid";
import clsx from "clsx";
import { Suspense, type ReactNode } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { fmtCompactUsd, Price, Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { HAS_PRO } from "@/lib/cg/client";
import { moversOnce } from "@/lib/cg/markets";
import { MOVER_RULES, factKind, laneLines, leadLine, weekChange, type LaneLine } from "@/lib/analysis/movers";
import { REASON_LABEL, type MoverMention, type MoverReason, type MoverRow, type MoversData, type MoversProblem, type MoverTheme } from "@/lib/movers-types";
import { SectionHead, TAP } from "@/components/markets/section";
import railCss from "@/components/markets/markets.module.css";
import { Emphasize } from "./emphasize";
import { ChangeChip, Line7d, MoveFigure, muteTone } from "./movers-marks";
import { Bone, utcTime } from "./parts";

/**
 * Market movers (all of crypto, 24h), v5 restraint pass: two sections that
 * share one read of the movers data.
 *
 *  - MajorsSection: BTC, ETH and SOL as three instrument tiles (the one place
 *    on the page that keeps the machined material): price, 24h change, a
 *    7-day line, a performance strip (1h, 24h, 7d, market) and the full reason.
 *  - MarketMoversBand: the six biggest gainers and losers among CoinGecko's
 *    top coins, two open lanes. Each lane features its #01 on one quiet tile
 *    (big figure, 7-day line, full reason) and lists #02 to #06 as single-line
 *    rows (logo, name and ticker, the short reason, the change). Whitespace
 *    and hairlines separate things; colour appears only on the changes.
 *
 * Every why rule is unchanged (src/lib/analysis/movers.ts): each reason's
 * source is named, insights and headlines are never worded as the cause, a
 * lane never prints the same reason twice. On phones the two lanes share one
 * CSS-only switch (radio inputs), so the band ships no client code. Rows link
 * to Scope's token page for native Solana coins and to CoinGecko otherwise.
 */

/* ---------- Copy ---------- */

const KEY_NOTE = "Headlines and CoinGecko insights appear with an API key; without one, reasons come from sector and market data.";

function method(data: MoversData): string {
  const vol = `$${Math.round(MOVER_RULES.minVolumeUsd / 1000)}K`;
  const failed = data.failures.length ? ` Didn't load this time: ${data.failures.join("; ")}.` : "";
  return (
    `The biggest 24h gainers and losers among CoinGecko's top ${data.scanned || 250} coins by market cap, leaving out stablecoins, wrapped, staked and tokenized assets, and coins with under ${vol} of 24h volume. ` +
    `Each reason is the first that holds: a CoinGecko insight from the last 24h whose own words describe the move, a headline that does (shown as news, never as the cause), ` +
    `its CoinGecko category moving ${MOVER_RULES.sectorMin}%+ the same way without it, or BTC moving ${MOVER_RULES.marketMin}%+ the same way (for BTC, the whole market). ` +
    `An insight or headline that doesn't describe the move gets its own labelled line, never the reason. A figure in an insight's title is CoinGecko's at its posting time, not the 24h figure. ` +
    `When nothing holds, it says nothing was found, with facts anyone can check. A lane prints each reason once; a row whose reason would repeat shows its own facts instead. The time is CoinGecko's last update.${failed}`
  );
}

function Provenance({ data }: { data: MoversData }) {
  return (
    <>
      As of <span className="num text-ink-2">{utcTime(data.asOf)}</span> UTC, CoinGecko
    </>
  );
}

/** What went wrong, in words that match it: a refusal won't fix itself on a refresh; a busy API will. */
function failureCopy(p: MoversProblem | null, keyed: boolean): { lead: string; next: string } {
  const code = p?.status != null ? ` (${p.status})` : "";
  if (p?.kind === "refused") {
    const auth = p.status === 401 || p.status === 403;
    return {
      lead: auth ? (keyed ? `CoinGecko refused the API key${code}.` : `CoinGecko refused the request${code}.`) : `CoinGecko rejected the market list request${code}.`,
      next: auth && keyed ? "A refresh won't change this until the key is fixed." : "A refresh won't change this until the request is fixed.",
    };
  }
  if (p?.kind === "empty") return { lead: "CoinGecko's market list loaded, but no coin passed the filters.", next: "The band checks again on the next refresh." };
  const lead = p?.status === 429 ? "CoinGecko's rate limit was reached (429)." : p?.status ? `CoinGecko's market list didn't answer${code}.` : "CoinGecko's market list didn't answer just now.";
  return { lead, next: "The band tries again on the next refresh, within a minute." };
}

function Failure({ data, what }: { data: MoversData; what: string }) {
  const copy = failureCopy(data.problem, data.keyed);
  return (
    <div className="mt-6">
      <p className="text-[15px] leading-[22px] text-ink-2">{what} didn&rsquo;t load.</p>
      <p className="mt-1 text-label text-ink-3">
        {copy.lead} {copy.next}
      </p>
    </div>
  );
}

/* ======================================================================== Majors */

const MAJORS_DESC = "BTC, ETH and SOL over 24h, each with its reason.";

export function MajorsSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="majors-title" className={clsx("min-w-0", className)}>
      <Suspense fallback={<MajorsSkeleton />}>
        <MajorsBody />
      </Suspense>
    </section>
  );
}

async function MajorsBody() {
  const [data, hl] = await Promise.all([moversOnce(), getHlPerps()]);
  if (data.status !== "ok" || !data.majors.length) {
    return (
      <>
        <SectionHead id="majors-title" title="The majors" desc={MAJORS_DESC} />
        <Failure data={data} what="The majors" />
      </>
    );
  }
  return (
    <>
      <SectionHead
        id="majors-title"
        title="The majors"
        desc={MAJORS_DESC}
        aside={
          <span>
            <Provenance data={data} />
          </span>
        }
      />
      <ul className={clsx("mt-8 grid grid-cols-1 gap-3 md:grid-cols-3 max-sm:mt-6", railCss.rail)} aria-label="Majors">
        {data.majors.map((c) => (
          <MajorTile key={c.id} c={c} total24h={data.market.total24h} perp={hl.status === "ok" ? perpFor(hl.perps, c.symbol) : null} />
        ))}
      </ul>
    </>
  );
}

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/**
 * One major: name and ticker, the price as the hero figure with its 24h
 * change beside it, a 7-day line, a performance strip (label over coloured
 * value, TradingView's pattern) and the full reason under a hairline.
 */
function MajorTile({ c, total24h, perp }: { c: MoverRow; total24h: number | null; perp: HlPerp | null }) {
  // A figure the strip shows is left out of the sentences, so each one has a single home.
  const facts = c.reason.facts.filter((f) => {
    const k = factKind(f);
    return !(k === "week" && finite(c.change7d)) && !(k === "total" && finite(total24h));
  });
  const strip = [
    { k: "1h", v: c.change1h },
    { k: "24h", v: c.change24h },
    { k: "7d", v: c.change7d },
    { k: "Market, 24h", v: total24h },
  ];
  return (
    <li className="tile-hero relative flex min-w-0 flex-col p-5 max-sm:p-4" data-interactive="">
      <div className="flex items-center gap-3">
        <TokenAvatar src={c.image} symbol={c.symbol} size={32} eager />
        <div className="min-w-0 flex-1">
          <CoinLink c={c} className="block truncate text-[17px] leading-6 font-semibold text-ink-hi">
            {c.name}
          </CoinLink>
          <span className="block text-label text-ink-3">
            {c.symbol}
            {c.rank != null ? <span className="num ml-2">#{c.rank}</span> : null}
          </span>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Price v={c.price} size={32} hero sig={6} />
        <Signed value={c.change24h} className="num-17" />
        <span className="text-label text-ink-3">24h</span>
      </div>
      <div className="mt-4">
        <Line7d points={c.spark7d} height={44} tone="neutral" area="ink" />
        <span className="mt-1 block text-label text-ink-3">7 days, hourly</span>
      </div>
      <dl className="mt-4 grid grid-cols-4 gap-x-3 max-sm:flex max-sm:justify-between">
        {strip.map((s) => (
          <div key={s.k} className="min-w-0 max-sm:shrink">
            <dt className="truncate text-label text-ink-3">{s.k}</dt>
            <dd className="mt-0.5">{finite(s.v) ? <Signed value={s.v} className="num-15" /> : <span className="text-label text-ink-3">No data</span>}</dd>
          </div>
        ))}
      </dl>
      {perp ? (
        <p className="mt-4 text-label text-ink-3">
          Perps on Hyperliquid: funding{" "}
          <span className="num text-ink-2">
            {perp.fundingApr < 0 ? "\u2212" : ""}
            {Math.abs(perp.fundingApr).toFixed(1)}%
          </span>{" "}
          a year, <span className="num text-ink-2">{fmtCompactUsd(perp.openInterestUsd)}</span> open
        </p>
      ) : null}
      <div className="mt-5 pt-4 shadow-[inset_0_1px_0_var(--line-hair)]">
        <Reason r={c.reason} facts={facts} />
      </div>
    </li>
  );
}

function MajorsSkeleton() {
  return (
    <div aria-busy="true">
      <SectionHead id="majors-title" title="The majors" desc={MAJORS_DESC} />
      <div className={clsx("mt-8 grid grid-cols-1 gap-3 md:grid-cols-3 max-sm:mt-6", railCss.rail)}>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="tile-hero p-5">
            <div className="flex items-center gap-3">
              <Bone className="size-8 rounded-[8px]" />
              <div className="flex-1 space-y-1.5">
                <Bone className="h-5 w-24" />
                <Bone className="h-3.5 w-16" />
              </div>
            </div>
            <Bone className="mt-4 h-9 w-44" />
            <Bone className="mt-4 h-[66px] w-full" />
            <Bone className="mt-4 h-10 w-full" />
            <Bone className="mt-5 h-12 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ======================================================================== Gainers and losers */

const MOVERS_DESC = "Biggest 24h moves among the top coins, each with a sourced reason.";

export function MarketMoversBand({ className }: { className?: string }) {
  return (
    <section className={clsx("group/b0 min-w-0", className)} aria-labelledby="movers-title">
      <Suspense fallback={<MoversSkeleton />}>
        <MoversBody />
      </Suspense>
    </section>
  );
}

async function MoversBody() {
  const data = await moversOnce();
  if (data.status !== "ok") {
    return (
      <>
        <SectionHead id="movers-title" title="Market movers" desc={MOVERS_DESC} />
        <Failure data={data} what="Movers" />
      </>
    );
  }
  return (
    <>
      <SectionHead
        id="movers-title"
        title="Market movers"
        desc={MOVERS_DESC}
        aside={
          <>
            <span>
              <Provenance data={data} />
            </span>
            <Term tip={method(data)} align="right" className={TAP}>
              Method
            </Term>
          </>
        }
      />
      {!data.keyed ? <p className="mt-3 max-w-[72ch] text-label text-ink-3">{KEY_NOTE}</p> : null}
      <PhoneSeg
        name="mv"
        label="Show"
        options={[
          { id: "mv-up", label: "Gainers" },
          { id: "mv-down", label: "Losers" },
        ]}
        className="mt-6"
      />
      <div className="mt-8 grid grid-cols-1 gap-x-14 gap-y-12 max-lg:mt-6 lg:max-xl:grid-cols-2 lg:max-xl:gap-y-0 xl:gap-y-10">
        <Lane
          title="Gainers"
          rows={data.gainers}
          theme={data.themes.gainers}
          scanned={data.scanned}
          btc24h={data.market.btc24h}
          empty={`No coin in CoinGecko's top ${data.scanned} rose over 24h.`}
          className="max-lg:group-has-[#mv-down:checked]/b0:hidden"
        />
        <Lane
          title="Losers"
          rows={data.losers}
          theme={data.themes.losers}
          scanned={data.scanned}
          btc24h={data.market.btc24h}
          empty={`No coin in CoinGecko's top ${data.scanned} fell over 24h.`}
          className="max-lg:group-has-[#mv-up:checked]/b0:hidden"
        />
      </div>
    </>
  );
}

/* ---------- Shared pieces ---------- */

/** The row's link: Scope's token page in-app, CoinGecko in a new tab. Stretched over its card by an ::after layer. */
function CoinLink({ c, className, children }: { c: MoverRow; className?: string; children: ReactNode }) {
  const label = `${c.name}${c.change24h != null ? `, ${c.change24h >= 0 ? "up" : "down"} ${Math.abs(c.change24h).toFixed(1)}% in 24h` : ""}${c.external ? ", on CoinGecko" : ""}`;
  const cls = clsx("after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:shadow-[var(--ring-focus)]", className);
  if (c.external) {
    return (
      <a href={c.href} target="_blank" rel="noreferrer noopener" className={cls} aria-label={label}>
        {children}
      </a>
    );
  }
  return (
    <Link href={c.href} prefetch={false} className={cls} aria-label={label}>
      {children}
    </Link>
  );
}

/** Chip words: only where the source isn't already in the words. Market, none and flat say where they come from. */
const FULL_CHIP: Partial<Record<MoverReason["source"], string>> = { insight: REASON_LABEL.insight, headline: REASON_LABEL.headline, sector: REASON_LABEL.sector };
const BRIEF_CHIP: Partial<Record<MoverReason["source"], string>> = { insight: "Insight", headline: "News", sector: "Sector" };

const isQuoted = (r: MoverReason) => r.source === "insight" || r.source === "headline";

/** Posting time (and outlet) first, so it is never the part a wrapped or clamped line loses. */
function Stamp({ meta }: { meta: string }) {
  return meta ? (
    <span className="mr-1.5 text-ink-3">
      <Emphasize text={meta} quiet />
    </span>
  ) : null;
}

/** The reason's words: an insight as a quote, a headline as a link out, everything else with its figures emphasized. */
function ReasonWords({ r, text, quote = "text-ink", quiet = false }: { r: MoverReason; text: string; /** colour of a quote or headline */ quote?: string; quiet?: boolean }) {
  if (r.href) {
    return (
      <a href={r.href} target="_blank" rel="noreferrer noopener" className={clsx("lnk relative z-[1]", quote)}>
        {text}
        <span className="ml-1 text-ink-3" aria-hidden>
          ↗
        </span>
      </a>
    );
  }
  if (r.source === "insight") return <span className={quote}>&ldquo;{text}&rdquo;</span>;
  return <Emphasize text={text} quiet={quiet} />;
}

/** An insight or headline beside the reason, on its own labelled line: never worded as the cause. */
function Mention({ m, clamp, className }: { m: MoverMention; clamp?: 1 | 5; className?: string }) {
  return (
    <p className={clsx("text-label text-ink-3", clamp === 1 && "line-clamp-1", clamp === 5 && "line-clamp-5", className)}>
      <span className="font-medium text-ink-2">{m.label}</span>
      {", "}
      <Emphasize text={m.meta} quiet />
      {": "}
      {m.href ? (
        <a href={m.href} target="_blank" rel="noreferrer noopener" className="lnk relative z-[1] text-ink-2">
          {m.text}
          <span className="ml-1 text-ink-3" aria-hidden>
            ↗
          </span>
        </a>
      ) : (
        <span className="text-ink-2">&ldquo;{m.text}&rdquo;</span>
      )}
    </p>
  );
}

/** One or two checkable facts, each with its window. */
function Facts({ facts, className }: { facts: string[]; className?: string }) {
  if (!facts.length) return null;
  return (
    <p className={clsx("flex flex-wrap gap-x-4 gap-y-0.5 text-label text-ink-3", className)}>
      {facts.map((f) => (
        <span key={f}>
          <Emphasize text={f} quiet />
        </span>
      ))}
    </p>
  );
}

/**
 * The full reason (majors): the source as a quiet label line, then the
 * posting time and the words, then the labelled mention and the facts.
 */
function Reason({ r, facts }: { r: MoverReason; facts: string[] }) {
  const label = FULL_CHIP[r.source];
  const quoted = isQuoted(r);
  return (
    <div className="min-w-0">
      {label ? <p className="text-label font-medium text-ink-2">{label}</p> : null}
      <p className={clsx("min-w-0 text-[14px] leading-5", label && "mt-0.5", r.source === "none" ? "text-ink-3" : "text-ink-2")}>
        {quoted ? <Stamp meta={r.meta} /> : null}
        <ReasonWords r={r} text={r.text} />
        {!quoted && r.meta ? <span className="ml-2 inline-block text-label text-ink-3">{r.meta}</span> : null}
      </p>
      {r.also ? <Mention m={r.also} className="mt-2" /> : null}
      <Facts facts={facts} className="mt-1.5" />
    </div>
  );
}

/**
 * One lane, deliberately unequal: #01 featured on a quiet tile, #02 to #06
 * single-line rows. The head names what the shown coins have in common and
 * BTC's move once when a row reads "with the market", as plain text. From
 * 1024px the two lanes share the band's three rows (subgrid), so the head,
 * the featured tile and the rows line up across both, at equal heights.
 */
function Lane({
  title,
  rows,
  theme,
  scanned,
  btc24h,
  empty,
  className,
}: {
  title: string;
  rows: MoverRow[];
  theme: MoverTheme | null;
  scanned: number;
  btc24h: number | null;
  empty: string;
  className?: string;
}) {
  const [top, ...rest] = rows;
  const tail = rest.slice(0, 5);
  const btcInHead = finite(btc24h) && rows.some((r) => r.reason.source === "market");
  const lines = laneLines(
    rows.map((r) => r.reason),
    { btcInHead },
  );
  return (
    <section className={clsx("relative min-w-0 lg:row-span-3 lg:grid lg:grid-rows-subgrid lg:content-start lg:gap-y-0", className)} aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 self-end">
        <h3 className="text-[22px] leading-7 font-semibold tracking-[-0.012em] text-ink-hi">
          {title}
          <span className="ml-2.5 text-[15px] font-normal tracking-normal text-ink-3">
            <span className="num">24h</span>, top <span className="num">{scanned}</span>
          </span>
        </h3>
        {btcInHead || theme ? (
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-5 text-label text-ink-3">
            {theme ? <ThemeFact theme={theme} noun={title.toLowerCase()} /> : null}
            {btcInHead ? (
              <span>
                BTC <Signed value={btc24h} className="num" />
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {top ? (
        <>
          <Featured c={top} line={lines[0]} />
          {tail.length ? (
            <ol className="mt-3" aria-label={`${title} 2 to ${1 + tail.length}`}>
              {tail.map((c, i) => (
                <MoverLine key={c.id} c={c} line={lines[i + 1]} />
              ))}
            </ol>
          ) : null}
        </>
      ) : (
        <p className="mt-5 text-label text-ink-3">{empty}</p>
      )}
    </section>
  );
}

/**
 * "5 of these 6 gainers are quantum-related" (a keyword shared by their
 * insight or headline titles and categories) or "4 of these 6 losers are in
 * DeFi" (a CoinGecko category), with exactly what was counted in the tip.
 */
function ThemeFact({ theme, noun }: { theme: MoverTheme; noun: string }) {
  const acronym = theme.label.length <= 4 && theme.label === theme.label.toUpperCase();
  const what =
    theme.basis === "category" ? (
      <>
        are in <span className="font-medium text-ink-2">{theme.label}</span>
      </>
    ) : (
      <>
        are <span className="font-medium text-ink-2">{acronym ? theme.label : theme.label.toLowerCase()}</span>-related
      </>
    );
  return (
    <Term tip={theme.detail} align="right" className={TAP}>
      <span>
        <span className="num text-ink-2">{theme.count}</span> of these <span className="num">{theme.total}</span> {noun} {what}
      </span>
    </Term>
  );
}

/** The #01 lede's source line: what the reason rests on, then its posting time. */
const TIME_AT_END = /((?:\d{1,2} [A-Z][a-z]{2} )?\d{2}:\d{2} UTC)$/;

function SourceLine({ r }: { r: MoverReason }) {
  const label = FULL_CHIP[r.source] ?? null;
  if (!label && !r.meta) return null;
  const m = TIME_AT_END.exec(r.meta);
  const head = m ? r.meta.slice(0, m.index).trim() : r.meta;
  return (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-label text-ink-3">
      {label ? <span className="font-medium text-ink-2">{label}</span> : null}
      {head ? <span>{head}</span> : null}
      {m ? <span className="num">{m[1]}</span> : null}
    </p>
  );
}

/**
 * #01: the lane's featured coin on a quiet tile. The figure and lead sentence
 * come from its own 24h direction. The 7-day line is drawn in neutral ink and
 * captioned, so a loser that is still up on the week never shows a green line
 * beside a red headline; the 7d chip carries that week's sign in words and
 * colour. The last price sits in the line's end flag.
 */
function Featured({ c, line }: { c: MoverRow; line: LaneLine }) {
  const r = c.reason;
  const wk = weekChange(c.spark7d);
  // The chip carries the 7-day move; the sentence would print it a second time, rounded differently.
  const facts = r.facts.filter((f) => !(wk != null && factKind(f) === "week"));
  const lead = leadLine(c);
  return (
    <article className="tile relative mt-5 flex min-w-0 flex-col p-6 max-sm:p-4" data-interactive="">
      <div className="flex items-start gap-4">
        <TokenAvatar src={c.image} symbol={c.symbol} size={44} />
        <div className="min-w-0 flex-1 self-center">
          <CoinLink c={c} className="line-clamp-2 text-[20px] leading-[26px] font-semibold tracking-[-0.014em] break-words text-ink-hi">
            {c.name}
          </CoinLink>
          <span className="mt-0.5 flex items-center gap-2 text-label text-ink-3">
            <span>{c.symbol}</span>
            {c.rank != null ? <span className="num">#{c.rank}</span> : null}
            {c.external ? <span aria-hidden>↗</span> : null}
          </span>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <MoveFigure v={c.change24h} className="block num-40 max-sm:num-32" />
          <ChangeChip value={wk} />
        </div>
      </div>
      <div className="mt-5">
        <Line7d points={c.spark7d} height={56} tone="neutral" area="ink" flag={<Price v={c.price} size={13} />} />
        {c.spark7d.filter((v) => Number.isFinite(v) && v > 0).length >= 12 ? <span className="mt-1 block text-label text-ink-3">7 days, hourly, CoinGecko</span> : null}
      </div>
      <div className="mt-5 min-w-0">
        <p className="text-[16px] leading-6 tracking-[-0.01em] text-pretty text-ink">
          {lead ? <span className="font-medium text-ink-hi">{lead}</span> : null}
          {lead ? " " : null}
          <span className={r.source === "none" ? "text-ink-3" : "text-ink-2"}>
            <ReasonWords r={r} text={line.text} quote="text-ink-2" />
          </span>
        </p>
        <SourceLine r={r} />
        {r.also ? <Mention m={r.also} clamp={1} className="mt-2" /> : null}
        <Facts facts={facts} className="mt-1" />
      </div>
    </article>
  );
}

/** The short reason on rows: the source as a plain word, the posting time, the words; or the row's own facts when its words would repeat. */
function ShortReason({ r, line, className }: { r: MoverReason; line: LaneLine; className?: string }) {
  if (line.standsFor) {
    return (
      <p className={clsx("line-clamp-2 text-label text-ink-3", className)}>
        <span className="sr-only">{`${line.standsFor}. `}</span>
        <Emphasize text={line.facts[0] ?? line.text} quiet />
      </p>
    );
  }
  const chip = BRIEF_CHIP[r.source];
  return (
    <p className={clsx("line-clamp-2 text-label", r.source === "none" ? "text-ink-3" : "text-ink-2", className)}>
      {chip ? <span className="mr-1.5 font-medium text-ink-2">{chip}</span> : null}
      {isQuoted(r) ? <Stamp meta={r.meta} /> : null}
      <ReasonWords r={r} text={line.text} quote="" quiet />
    </p>
  );
}

/** #02 to #06: one row each. Logo, name over ticker, the short reason, the change in a muted tone. */
function MoverLine({ c, line }: { c: MoverRow; line: LaneLine }) {
  return (
    <li
      className="relative grid min-h-[64px] grid-cols-[28px_minmax(0,10rem)_minmax(0,1fr)_76px] items-center gap-x-4 py-2.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] transition-colors duration-100 hover:bg-[var(--ov-1)] max-sm:grid-cols-[28px_minmax(0,1fr)_auto] max-sm:gap-x-3"
      data-interactive=""
    >
      <TokenAvatar src={c.image} symbol={c.symbol} size={28} />
      <span className="min-w-0">
        <CoinLink c={c} className="block truncate text-[15px] leading-5 font-medium text-ink">
          {c.name}
        </CoinLink>
        <span className="flex items-center gap-2 text-label text-ink-3">
          <span>{c.symbol}</span>
          {c.external ? <span aria-hidden>↗</span> : null}
        </span>
      </span>
      <ShortReason r={c.reason} line={line} className="max-sm:col-start-2 max-sm:col-end-4 max-sm:row-start-2 max-sm:mt-1" />
      <Signed value={c.change24h} colored={false} className={clsx("num-15 text-right max-sm:col-start-3 max-sm:row-start-1", muteTone(c.change24h))} />
    </li>
  );
}

/* ---------- Phone switch (CSS only) ---------- */

function PhoneSeg({ name, label, options, className }: { name: string; label: string; options: { id: string; label: string }[]; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={clsx("flex gap-1 rounded-[10px] bg-[var(--ov-1)] p-[3px] max-sm:gap-0 max-sm:p-0 lg:hidden", className)}>
      {options.map((o, i) => (
        <label
          key={o.id}
          className="relative flex h-[34px] flex-1 cursor-pointer items-center justify-center rounded-[8px] px-3 text-[14px] font-medium max-sm:h-11 max-sm:rounded-[10px] max-sm:border-[3px] max-sm:border-transparent max-sm:bg-clip-padding max-sm:text-[15px] whitespace-nowrap text-ink-3 transition-colors duration-100 ease-linear hover:text-ink-2 has-[:checked]:bg-lift has-[:checked]:text-ink-hi has-[:focus-visible]:shadow-[var(--ring-focus)]"
        >
          <input type="radio" name={name} id={o.id} defaultChecked={i === 0} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/* ---------- Skeleton ---------- */

function LaneBone({ className }: { className?: string }) {
  return (
    <div className={clsx("min-w-0", className)} aria-busy="true">
      <Bone className="h-7 w-48" />
      <div className="tile mt-5 p-6 max-sm:p-4">
        <div className="flex items-center gap-4">
          <Bone className="size-11 rounded-[11px]" />
          <div className="flex-1 space-y-1.5">
            <Bone className="h-6 w-40" />
            <Bone className="h-3.5 w-16" />
          </div>
          <Bone className="h-11 w-32" />
        </div>
        <Bone className="mt-5 h-14 w-full" />
        <Bone className="mt-5 h-6 w-11/12" />
        <Bone className="mt-2 h-[18px] w-1/2" />
      </div>
      <div className="mt-3">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex h-[64px] items-center gap-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
            <Bone className="size-7 rounded-[7px]" />
            <Bone className="h-4 w-32" />
            <Bone className="h-4 flex-1" />
            <Bone className="h-4 w-14" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function MoversSkeleton() {
  return (
    <>
      <SectionHead id="movers-title" title="Market movers" desc={MOVERS_DESC} />
      {!HAS_PRO ? <p className="mt-3 text-label text-ink-3">{KEY_NOTE}</p> : null}
      <div className="mt-8 grid grid-cols-1 gap-x-14 gap-y-12 lg:max-xl:grid-cols-2 xl:gap-y-10">
        <LaneBone />
        <LaneBone className="max-lg:hidden" />
      </div>
    </>
  );
}
