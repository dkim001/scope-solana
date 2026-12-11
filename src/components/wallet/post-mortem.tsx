import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { Signed } from "@/components/ui/figure";
import { ExternalLink, Tag, TokenAvatar } from "@/components/ui/primitives";
import { Term } from "@/components/ui/viz";
import { fmtMc, fmtPrice, shortAddress } from "@/lib/format";
import {
  getPostMortems,
  lossesComplete,
  pnlReadNote,
  postMortemVerdict,
  solscanAccount,
  solscanTx,
  type LossCandidate,
  type PostMortem,
  type Seller,
  type WalletSnapshot,
} from "@/lib/wallet-report";
import { CopyButton } from "./copy-button";
import { Notice, SectionHead } from "./section-head";
import { decodeEntities, plural, signedUsd, usdWords, utcDay } from "./fmt";
import styles from "./dossier.module.css";

const TITLE = "Was this wallet exit liquidity?";

/** The dossier's open section frame: a big title with the verdict as its grey descriptor, the method in a tip, no box. */
function Frame({ verdict, method, children, className }: { verdict: ReactNode; method?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section aria-labelledby="pm-title" className={clsx("min-w-0", className)}>
      <SectionHead
        id="pm-title"
        title={TITLE}
        sub={verdict}
        aside={
          method ? (
            <Term tip={method} align="right" className="text-label text-ink-3">
              How Scope checks
            </Term>
          ) : null
        }
      />
      {children ? <div className="mt-6">{children}</div> : null}
    </section>
  );
}

/*
 * Rendered only when CoinGecko wallet PnL is available to this deployment
 * (wallet-view checks caps.pro). There is no locked panel and no plan text.
 * Every line speaks about "this wallet": the dossier opens any wallet, not
 * only the viewer's own.
 */

export async function PostMortemSection({
  address,
  candidates,
  pnlStatus,
  pnl = null,
  className,
}: {
  address: string;
  /** Losses, biggest first; pass a few more than 3 so staked-SOL tokens caught by price can be skipped */
  candidates: LossCandidate[];
  pnlStatus: "ok" | "partial" | "unavailable";
  pnl?: WalletSnapshot["pnl"];
  className?: string;
}) {
  if (pnlStatus === "unavailable") {
    return (
      <Frame verdict="Who sold around this wallet's entries into its biggest losses." className={className}>
        <Notice title="CoinGecko didn't return PnL for this wallet just now.">Without PnL there are no losing positions to examine. Reload in a minute.</Notice>
      </Frame>
    );
  }
  const cards = candidates.length ? await getPostMortems(address, candidates) : [];
  // Every loss was bought before the 60 days of trade history this check reads: nothing to examine,
  // and the PnL section above already lists them. Leave the section out.
  if (cards.length && cards.every((c) => c.status === "no-entry")) return null;

  if (!cards.length) {
    const note = pnlStatus === "partial" ? pnlReadNote(pnl, false) : null;
    return (
      <Frame
        verdict={
          pnlStatus === "partial"
            ? "CoinGecko shows no losing positions worth examining in the part of this wallet Scope read."
            : "CoinGecko shows no losing positions worth examining in this wallet."
        }
        method={
          <>
            Checks token positions that lost $5 or more, leaving out SOL, staked SOL and stablecoins.
            {note ? ` ${note}` : pnlStatus === "partial" ? " This wallet has more tokens than Scope read." : ""} Data: CoinGecko onchain wallet PnL.
          </>
        }
        className={className}
      />
    );
  }

  const covered = lossesComplete(pnl, cards) || pnlStatus === "ok";
  const readNote = pnlStatus === "partial" ? pnlReadNote(pnl, covered) : null;
  const full = cards.filter((c) => c.entry);
  const brief = cards.filter((c) => !c.entry);
  const method = (
    <>
      {covered ? "This wallet's" : "The"} {cards.length === 1 ? "biggest losing position" : `${cards.length} biggest losing positions`}
      {covered ? "" : " Scope found"} by realized plus unrealized PnL, leaving out SOL, staked SOL and stablecoins. For each, Scope takes the
      wallet&apos;s main buying session in the last 60 days and reads every trade above the large-trade size, across all pools, from 2 hours
      before its first buy to 2 hours after its last. &quot;Top holder&quot; means a wallet in the token&apos;s current top 40. Selling near a
      buy does not show intent.
      {readNote ? ` ${readNote}` : pnlStatus === "partial" ? " This wallet has more tokens than Scope read, so a bigger loss may be missing." : ""} Data:
      CoinGecko onchain wallet PnL and trades.
    </>
  );

  return (
    <Frame verdict={postMortemVerdict(cards, { partial: !covered })} method={method} className={className}>
      <div className="border-t border-line-strong">
        {full.map((c) => (
          <LossRow key={c.token.address} c={c} />
        ))}
        {brief.map((c) => (
          <BriefRow key={c.token.address} c={c} />
        ))}
      </div>
    </Frame>
  );
}

function tagFor(c: PostMortem): { text: string; tone: "down" | "warn" | "up" | "neutral" } {
  switch (c.status) {
    case "flagged":
      return { text: c.sellers[0]?.role === "developer" ? "Developer sold" : "Top holder sold", tone: "down" };
    case "large-sellers":
      return { text: "Large sellers", tone: "neutral" };
    case "smaller-sellers":
      return { text: "Smaller sellers", tone: "neutral" };
    case "clear":
      return { text: "No large sellers", tone: "up" };
    case "no-entry":
      return { text: "Older entry", tone: "neutral" };
    case "cut-short":
      return { text: "History cut short", tone: "neutral" };
    default:
      return { text: "No data", tone: "neutral" };
  }
}

function roleTag(s: Seller): { text: string; tone: "down" | "warn" | "neutral" } {
  if (s.role === "developer") return { text: "Developer", tone: "down" };
  if (s.role === "top-holder") return { text: `Holder #${s.rank}`, tone: "neutral" };
  return { text: "Large wallet", tone: "neutral" };
}

/** Caveats that change how far a row can be trusted, printed as one quiet line under it. */
function caveats(c: PostMortem): string[] {
  return [
    c.entry && !c.devKnown
      ? c.infoFailed
        ? "Developer wallet data didn't load, so developer sells are not checked."
        : "CoinGecko lists no developer wallet for this token, so developer sells are not checked."
      : null,
    c.entry && !c.holdersKnown ? "Top-holder data unavailable, so holder ranks are not checked." : null,
    c.liquidToken && c.status !== "clear" ? "For a token this large, big sells in any 4-hour window are normal." : null,
    c.truncated ? (c.truncatedNote ?? "There were more than 600 large trades in the window; earlier ones were not read.") : null,
    c.historyNote,
  ].filter((x): x is string => !!x);
}

const PNL_TIP = "Realized plus unrealized PnL on this token, from CoinGecko wallet PnL.";

/** The row's first line: token, the finding in grey, at most one chip, and the loss. Same rhythm as the PnL table. */
function RowHead({ c, finding, chip }: { c: PostMortem; finding: ReactNode; chip: boolean }) {
  const symbol = decodeEntities(c.token.symbol) || shortAddress(c.token.address);
  const tag = tagFor(c);
  return (
    <div className={styles.lrow}>
      <span className="flex min-w-0 items-center gap-3">
        <TokenAvatar src={c.token.image} symbol={symbol} size={28} className="max-md:size-8!" />
        {/* Phones: the symbol over the finding, and the link covers the row's head line. */}
        <span className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-3">
          <Link
            href={`/t/${c.token.address}`}
            prefetch={false}
            className="max-w-[14ch] shrink-0 truncate text-body font-semibold text-ink hover:text-ink-hi max-md:after:absolute max-md:after:inset-0 max-md:after:content-['']"
          >
            {symbol}
          </Link>
          <span className="min-w-0 truncate text-body text-ink-3 max-sm:mt-0.5 max-sm:text-cell">{finding}</span>
        </span>
      </span>
      {/* The cell stays in the grid on phones (only the chip hides), so the PnL keeps its column. */}
      <span>{chip ? <Tag tone={tag.tone} className="max-sm:hidden">{tag.text}</Tag> : null}</span>
      <span className="flex items-baseline justify-end gap-2">
        <Term tip={PNL_TIP} align="right" className="text-label text-ink-3 max-md:hidden">
          PnL
        </Term>
        <span className="num text-body text-down">{signedUsd(c.lossUsd)}</span>
      </span>
    </div>
  );
}

/** A loss with no entry to examine (older entry, history cut short, trades didn't load): one line. */
function BriefRow({ c }: { c: PostMortem }) {
  return (
    <article id={`pm-${c.token.address}`} className="scroll-mt-24 border-b border-line">
      <RowHead c={c} chip={false} finding={c.headline} />
      {/* An older entry needs no more than its headline; a failure says what failed. */}
      {c.status !== "no-entry" ? <p className="-mt-2 max-w-[88ch] pb-4 text-label text-ink-3">{c.story}</p> : null}
    </article>
  );
}

/** One open stat: label above value, no card. */
function Stat({ label, tip, value, sub, right }: { label: string; tip: string; value: ReactNode; sub?: string; right?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-label text-ink-3">
        <Term tip={tip} align={right ? "right" : "left"}>
          {label}
        </Term>
      </dt>
      <dd className="num mt-1 truncate text-body text-ink">{value ?? "Unknown"}</dd>
      {sub ? <dd className="num truncate text-label text-ink-3">{sub}</dd> : null}
    </div>
  );
}

/** An examined loss: the head line, the story, the entry stats, who sold around the entry, and the window flow. */
function LossRow({ c }: { c: PostMortem }) {
  const id = `pm-${c.token.address}`;
  const notes = caveats(c);
  const e = c.entry!;

  return (
    <article id={id} className="scroll-mt-24 border-b border-line pb-8">
      <RowHead c={c} chip finding={c.headline} />
      <div className="sm:hidden">
        <Tag tone={tagFor(c).tone}>{tagFor(c).text}</Tag>
      </div>
      <p className="mt-3 max-w-[88ch] text-body text-ink-2 sm:mt-1">{c.story}</p>

      <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-5 md:grid-cols-4">
        <Stat label="Bought" tip="Dollars in during this wallet's main buying session for this token." value={usdWords(e.usd)} sub={`${utcDay(e.firstTime)}, ${plural(e.buys, "buy")}`} />
        <Stat
          label="Entry"
          tip={
            e.entryBasis === "MC"
              ? "The wallet's average buy price times circulating supply: the market cap it bought at."
              : "The wallet's average buy price times total supply (FDV). CoinGecko has no circulating supply for this token."
          }
          value={e.entryMc != null ? fmtMc(e.entryMc, e.entryBasis) : fmtPrice(e.avgPriceUsd)}
          sub={e.avgPriceUsd != null ? `avg ${fmtPrice(e.avgPriceUsd)}` : undefined}
          right
        />
        <Stat label="Since entry" tip="Today's price against the wallet's average buy price, from CoinGecko." value={<Signed value={c.sinceEntryPct} digits={0} />} />
        <Stat
          label="Large trade"
          tip="Trades above this size count. It scales with the token: 0.01% of its valuation at entry, between $250 and $20K."
          value={c.minUsd != null ? `Over ${usdWords(c.minUsd)}` : null}
          right
        />
      </dl>

      {c.sellers.length ? (
        <div className="mt-6" role="table" aria-label={`Wallets that sold ${decodeEntities(c.token.symbol)} around the entry`}>
          <div className={clsx(styles.srow, styles.head)} role="row">
            <span role="columnheader" className="text-label text-ink-3">
              Wallet
            </span>
            <span role="columnheader" className="text-label text-ink-3 max-md:hidden">
              When
            </span>
            <span role="columnheader" className="text-right text-label text-ink-3">
              Amount
            </span>
            <span role="columnheader" className="text-right text-label text-ink-3 max-md:hidden">
              Tx
            </span>
          </div>
          <div className={styles.srow} role="row">
            <span role="cell" className="text-body text-ink-2">
              This wallet bought
            </span>
            <span role="cell" className="text-body text-ink-3 max-md:hidden">
              {utcDay(e.firstTime)}, {plural(e.buys, "buy")}
            </span>
            <span role="cell" className="num text-right text-body text-ink">
              {usdWords(e.usd)}
            </span>
            <span role="cell" className="text-right max-md:hidden">
              <ExternalLink href={solscanTx(e.largestTx)} className="text-label">
                View
              </ExternalLink>
            </span>
          </div>
          {c.sellers.map((s) => {
            const role = roleTag(s);
            return (
              <div key={s.wallet} className={styles.srow} role="row">
                <span role="cell" className="flex min-w-0 items-center gap-3">
                  <Tag tone={role.tone}>{role.text}</Tag>
                  {/* On phones the Solscan link covers the whole seller row. */}
                  <ExternalLink
                    href={solscanAccount(s.wallet)}
                    className="shrink-0 font-mono text-label max-md:text-cell max-md:after:absolute max-md:after:inset-0 max-md:after:content-['']"
                  >
                    {shortAddress(s.wallet)}
                  </ExternalLink>
                  {s.label ? <span className="truncate text-label text-ink-3 max-lg:hidden">{s.label}</span> : null}
                </span>
                <span role="cell" className={clsx("truncate text-body max-md:hidden", s.during ? "text-ink" : "text-ink-3")}>
                  Sold {s.timing}
                </span>
                <span role="cell" className={clsx("num text-right text-body", s.during ? "text-warn" : "text-ink")}>
                  {usdWords(s.usd)}
                </span>
                <span role="cell" className="text-right max-md:hidden">
                  <ExternalLink href={solscanTx(s.largestTx)} className="text-label">
                    {s.count > 1 ? `${s.count} sells` : "View"}
                  </ExternalLink>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}

      {c.rest.count || (c.flow && c.flow.soldUsd + c.flow.boughtUsd > 0) ? (
        <p className="mt-4 text-label text-ink-3">
          {c.rest.count
            ? `${c.sellers.length ? `Plus ${plural(c.rest.count, "more seller")}` : plural(c.rest.count, "seller")} above ${usdWords(c.minUsd ?? 0)}, ${usdWords(c.rest.usd)} together. `
            : null}
          {c.flow && c.flow.soldUsd + c.flow.boughtUsd > 0 ? (
            <>
              <Term tip="Every other wallet's large trades in the window, buys against sells. This wallet's own trades are left out.">Window flow</Term>:{" "}
              <span className="num text-up">{usdWords(c.flow.boughtUsd)} bought</span>, <span className="num text-down">{usdWords(c.flow.soldUsd)} sold</span>.
            </>
          ) : null}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <CopyButton
          value={c.story}
          label="Copy this finding"
          copiedLabel="Copied with link"
          withLink={{ hash: id }}
          className="max-md:h-11 max-md:rounded-[10px] max-md:bg-[var(--ctl-fill)] max-md:px-4 max-md:text-[14px] max-md:text-ink-2 max-md:active:bg-[var(--ctl-fill-on)]"
        />
        {notes.length ? <p className="min-w-0 flex-1 text-label text-ink-3">{notes.join(" ")}</p> : null}
      </div>
    </article>
  );
}

export function PostMortemSkeleton({ className }: { className?: string }) {
  return (
    <section className={clsx("min-w-0", className)} aria-busy="true">
      <SectionHead id="pm-title" title={TITLE} sub="Finding the entries and reading the trades around them" />
      <div className="mt-6 space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="skeleton h-12 w-full" style={{ borderRadius: 8 }} />
        ))}
      </div>
    </section>
  );
}
