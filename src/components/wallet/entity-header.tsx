import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { MINUS, Signed } from "@/components/ui/figure";
import { CopyButton } from "@/components/ui/controls";
import { ExternalLink } from "@/components/ui/primitives";
import { Term } from "@/components/ui/viz";
import { KolAvatar } from "@/components/kols/avatar";
import { kolAvatar, kolAvatarFallback, kolDisplayName, kolInitials, kolSnapshotLabel, type Kol } from "@/lib/kols";
import { solGapNote, solscanAccount, type WalletSnapshot } from "@/lib/wallet-report";
import type { Portfolio } from "./hygiene";
import { decodeEntities, monogramOf, plural, sharePct, usdWords, utcTime } from "./fmt";
import styles from "./dossier.module.css";

const TOTAL_TIP =
  "SOL plus every token CoinGecko could price, at today's balances. Spam tokens and positions too thin to sell into are left out.";
/** Header links: 13px on desktop, 14px and a 44px tap height on phones. */
const LINK = "text-label font-medium max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:text-cell";
const DAY_TIP = "Dollar change from 24-hour price moves at today's balances, from CoinGecko. Transfers, buys and sells don't count.";

/** "$41,302.18" with the cents in grey: one 40px figure, weight 400, no bracket. */
function BigMoney({ value }: { value: number }) {
  const text = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dot = text.lastIndexOf(".");
  return (
    <span className="num whitespace-nowrap text-[34px] leading-[40px] font-normal tracking-[-0.025em] text-ink-hi sm:text-[40px] sm:leading-[46px]">
      {value < 0 ? MINUS : ""}${text.slice(0, dot)}
      <span className="text-ink-quiet">{text.slice(dot)}</span>
    </span>
  );
}

/**
 * A wallet has no logo: its plate is two initials in an engraved well. A
 * tracked KOL's wallet shows their X profile picture instead, falling back to
 * their initials when the image doesn't load.
 */
function Plate({ address, name, kol }: { address: string; name: string | null; kol: Kol | null }) {
  if (kol) {
    return <KolAvatar src={kolAvatar(kol)} fallback={kolAvatarFallback(kol)} initials={kolInitials(kol)} size={56} radius={12} eager className="size-14!" />;
  }
  return (
    <span
      className="well grid size-14 shrink-0 place-items-center rounded-[12px] text-[19px] font-semibold text-ink-2"
      aria-hidden="true"
    >
      {monogramOf(address, name)}
    </span>
  );
}

/** What the total leaves out, in one line, when it covers less than the whole wallet. */
function coverageLine(s: WalletSnapshot, p: Portfolio): string | null {
  if (!s.rpcOk) return s.totalUsd != null ? "Token balances didn't load, so this is SOL alone." : null;
  if (!s.pricesOk) return "CoinGecko prices didn't load, so there is no total yet.";
  const gap = solGapNote(s);
  if (gap) return `${gap.long}`;
  if ((s.solBalance ?? 0) > 0 && !s.solPriced) return "SOL has no price right now, so it is left out.";
  if (s.priceFailures) return `${plural(s.priceFailures, "token price")} didn't load, so ${s.priceFailures === 1 ? "it is" : "they are"} left out.`;
  if (p.skipped > 0) return `Priced ${p.pricedTokens.toLocaleString("en-US")} of ${s.tokenBalances.toLocaleString("en-US")} token balances.`;
  return null;
}

/**
 * Entity header (Arkham-style dossier head): the plate, the entity name (a
 * tracked KOL's name, a verified .sol name, or the short address), up to three
 * labels, the full address with Copy and Solscan; on the right the total value
 * at 40px with its 24h change and the time it was read.
 */
export function EntityHeader({ s, p, name, kol }: { s: WalletSnapshot; p: Portfolio; name: string | null; kol: Kol | null }) {
  const title = kol ? kolDisplayName(kol) : name;
  const short = `${s.address.slice(0, 6)}…${s.address.slice(-6)}`;
  const traded = s.pnl?.totalTokens ?? (s.pnl?.complete ? s.pnl.read : null);
  const note = coverageLine(s, p);
  // Plain grey facts under the name (no pill labels: the user found them AI-looking).
  const labels: ReactNode[] = [];
  if (kol) {
    labels.push(
      <Term key="kol" underline={false} tip={`KOL list from kolscan.io, ${kolSnapshotLabel()}. Scope follows these wallets' trades on the KOLs page.`}>
        Listed on kolscan.io
      </Term>,
    );
  }
  if (name) {
    labels.push(
      <Term key="sol" underline={false} tip={`${name} resolves to this address on Solana Name Service, checked just now.`}>
        Verified .sol name
      </Term>,
    );
  }
  if (traded != null && traded > 0) {
    labels.push(
      <Term key="traded" underline={false} tip="Tokens this wallet has ever bought or sold, from CoinGecko wallet PnL.">
        {plural(traded, "token")} traded, lifetime
      </Term>,
    );
  }

  return (
    <header className="flex flex-col gap-7 sm:gap-8 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
      {/* Phones stack the plate over the name, facts, address and links; from 640px the plate sits beside them. */}
      <div className="flex min-w-0 flex-col items-start gap-4 sm:flex-row sm:gap-5">
        <Plate address={s.address} name={title} kol={kol} />
        <div className="w-full min-w-0">
          <h1 className="truncate text-[30px] leading-[36px] font-semibold tracking-[-0.025em] text-ink-hi sm:text-[36px] sm:leading-[42px]">
            {title ? (
              decodeEntities(title)
            ) : (
              <span title={s.address}>
                Wallet <span className="sm:hidden">{`${s.address.slice(0, 4)}…${s.address.slice(-4)}`}</span>
                <span className="max-sm:hidden">{short}</span>
              </span>
            )}
          </h1>
          {labels.length ? <p className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-cell text-ink-3">{labels}</p> : null}
          {/* Phones: the short address with a 44px Copy button on one line, the links as 44px rows of text under it. */}
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 max-md:mt-4 max-md:gap-x-6 max-md:gap-y-0">
            <span className="font-mono text-label text-ink-2 max-md:text-cell" title={s.address}>
              <span className="hidden md:inline">{s.address}</span>
              <span className="md:hidden">{short}</span>
            </span>
            <CopyButton
              value={s.address}
              label="Copy address"
              className="max-md:-ml-2 max-md:h-11 max-md:rounded-[10px] max-md:bg-[var(--ctl-fill)] max-md:px-4 max-md:text-[14px] max-md:text-ink-2 max-md:active:bg-[var(--ctl-fill-on)]"
            />
            <span aria-hidden="true" className="basis-full md:hidden" />
            <ExternalLink href={solscanAccount(s.address)} className={LINK}>
              Solscan
            </ExternalLink>
            {kol?.twitter ? (
              <ExternalLink href={`https://x.com/${kol.twitter}`} className={LINK}>
                @{kol.twitter}
              </ExternalLink>
            ) : null}
            {kol ? (
              <Link href="/kols" className={clsx("lnk", LINK)}>
                All tracked KOLs
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="min-w-0 shrink-0 lg:text-right">
        <p className="text-label text-ink-3">
          <Term tip={TOTAL_TIP} align="right">
            Total value
          </Term>
        </p>
        {p.total != null && s.pricesOk ? (
          <p className="mt-1">
            <BigMoney value={p.total} />
          </p>
        ) : (
          <p className="mt-1 text-[28px] leading-[46px] font-semibold text-ink-3">Didn&apos;t load</p>
        )}
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 lg:justify-end">
          {p.change24hUsd != null ? <Signed value={p.change24hUsd} kind="usd" className="text-body" /> : null}
          {p.change24hPct != null ? <Signed value={p.change24hPct} digits={2} className="text-body" /> : null}
          {p.change24hUsd != null || p.change24hPct != null ? (
            <Term tip={DAY_TIP} align="right" className="text-label text-ink-3">
              24h
            </Term>
          ) : null}
          <span className="text-label text-ink-3">
            As of <span className="num text-ink-2">{utcTime(s.generatedAt)}</span> UTC
          </span>
        </p>
        {note ? <p className="mt-1 max-w-[420px] text-label text-ink-3 lg:ml-auto">{note}</p> : null}
      </div>
    </header>
  );
}

/** The day's sentence for this wallet, attributed. */
export function DaySentence({ verdict }: { verdict: string }) {
  return (
    <div className="-mt-4 max-w-[900px] lg:-mt-8">
      <p className="text-[20px] leading-[30px] font-normal tracking-[-0.012em] text-ink sm:text-[22px] sm:leading-[32px]">{verdict}</p>
      <p className="mt-2 text-label text-ink-3">24-hour price moves at today&apos;s balances. Prices from CoinGecko, balances from Solana.</p>
    </div>
  );
}

function solText(v: number): string {
  if (v === 0) return "0";
  if (v < 0.0001) return "<0.0001";
  return v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 1 : v >= 1 ? 2 : 4 });
}

type Stat = { key: string; label: ReactNode; value: ReactNode; sub?: ReactNode };

/** CoinGecko's totals cover every token the wallet traded, not only the pages Scope read. */
function pnlRead(s: WalletSnapshot): string {
  if (!s.pnl) return "";
  const n = s.pnl.totalTokens ?? (s.pnl.complete ? s.pnl.read : null);
  return n != null ? `Lifetime, all ${plural(n, "token")}` : "Lifetime, every token";
}

/**
 * Ruled key stats: SOL balance, positions, and realized and unrealized PnL
 * when CoinGecko returned them (otherwise the largest position and what was
 * hidden). Labels above values, 1px rules, no cards.
 */
export function KeyStats({ s, p }: { s: WalletSnapshot; p: Portfolio }) {
  const stats: Stat[] = [];
  const solUsd = p.sol?.valueUsd;
  stats.push({
    key: "sol",
    label: <Term tip="Native SOL plus wrapped SOL, read straight from Solana.">SOL balance</Term>,
    value:
      s.solBalance == null ? (
        <span className="text-ink-3">Didn&apos;t load</span>
      ) : (
        <>
          {solText(s.solBalance)} <span className="text-ink-3">SOL</span>
        </>
      ),
    sub: s.solBalance == null ? "Solana didn't return it" : solUsd != null ? usdWords(solUsd) : s.solBalance > 0 ? "No price right now" : null,
  });
  stats.push({
    key: "positions",
    label: <Term tip="Tokens worth listing: priced, sellable, worth $1 or more and at least 0.01% of the wallet. SOL counts as one.">Positions</Term>,
    value: p.listed.length.toLocaleString("en-US"),
    sub: `of ${plural(s.tokenBalances + (p.sol ? 1 : 0), "balance")} held`,
  });
  const realized = s.pnl?.realizedUsd;
  const unrealized = s.pnl?.unrealizedUsd;
  if (realized != null || unrealized != null) {
    stats.push({
      key: "realized",
      label: <Term tip="Profit or loss locked in on tokens already sold, from CoinGecko wallet PnL.">Realized PnL</Term>,
      value: realized != null ? <Signed value={realized} kind="usd" /> : <span className="text-ink-3">Not reported</span>,
      sub: pnlRead(s),
    });
    stats.push({
      key: "unrealized",
      label: <Term tip="Paper profit or loss on tokens still held, at today's price, from CoinGecko wallet PnL.">Unrealized PnL</Term>,
      value: unrealized != null ? <Signed value={unrealized} kind="usd" /> : <span className="text-ink-3">Not reported</span>,
      sub: pnlRead(s),
    });
  } else {
    const top = p.listed[0];
    stats.push({
      key: "largest",
      label: "Largest position",
      value: top && p.total ? (
        <>
          {decodeEntities(top.symbol) || "Unnamed"} <span className="text-ink-2">{sharePct((top.valueUsd ?? 0) / p.total)}</span>
        </>
      ) : (
        <span className="text-ink-3">None priced</span>
      ),
      sub: top?.valueUsd != null ? usdWords(top.valueUsd) : null,
    });
    stats.push({
      key: "hidden",
      label: "Hidden",
      value: (p.spam.length + p.dust.length).toLocaleString("en-US"),
      sub: `${plural(p.spam.length, "spam token")}, ${p.dust.length.toLocaleString("en-US")} dust`,
    });
  }

  return (
    <dl className={styles.stats} aria-label="Key figures">
      {stats.map((x) => (
        <div key={x.key}>
          <dt className="text-label text-ink-3">{x.label}</dt>
          <dd className={clsx("num mt-1.5 truncate text-[22px] leading-[28px] font-normal tracking-[-0.015em] text-ink")}>{x.value}</dd>
          {x.sub ? <dd className="mt-1 truncate text-label text-ink-3 max-md:whitespace-normal">{x.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
