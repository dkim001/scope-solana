import Link from "next/link";
import clsx from "clsx";
import { Price, Signed } from "@/components/ui/figure";
import { TokenAvatar } from "@/components/ui/primitives";
import { shortAddress } from "@/lib/format";
import { solGapNote, type Holding, type WalletSnapshot } from "@/lib/wallet-report";
import { DUST_RULES, REASON_TEXT, SPAM_RULES, type Hidden, type Portfolio } from "./hygiene";
import { HiddenTokens } from "./reveal";
import { SectionHead } from "./section-head";
import { amountText, decodeEntities, plural, sharePct, usdExact } from "./fmt";
import styles from "./dossier.module.css";

/** Amounts in full under a million ("1,176.7"), compact above ("3.51M"). */
function amountFull(a: number): string {
  if (a >= 1e6) return amountText(a);
  if (a > 0 && a < 0.0001) return "<0.0001";
  return a.toLocaleString("en-US", { maximumFractionDigits: a >= 1000 ? 1 : a >= 1 ? 2 : 4 });
}

/** Hidden rows rendered at most, per group, when revealed. */
const HIDDEN_MAX = 120;

function Head() {
  return (
    <div className={clsx(styles.hrow, styles.head)} role="row">
      <span role="columnheader" className="text-label text-ink-3">
        Token
      </span>
      <span role="columnheader" className="text-right text-label text-ink-3 max-md:hidden">
        Amount
      </span>
      <span role="columnheader" className="text-right text-label text-ink-3 max-md:hidden">
        Price
      </span>
      <span role="columnheader" className="text-right text-label text-ink-hi" aria-sort="descending">
        <span aria-hidden="true" className="mr-1 text-ink-3">
          ↓
        </span>
        Value<span className="text-ink-3 md:hidden">, 24h</span>
      </span>
      <span role="columnheader" className="text-right text-label text-ink-3 max-md:hidden">
        24h
      </span>
      <span role="columnheader" className="text-right text-label text-ink-3 max-md:hidden">
        Share
      </span>
    </div>
  );
}

function Row({ h, total, reason }: { h: Holding; total: number | null; reason?: string }) {
  const sym = decodeEntities(h.symbol) || shortAddress(h.mint);
  const name = decodeEntities(h.name);
  const share = !reason && h.valueUsd != null && total ? h.valueUsd / total : null;
  const muted = !!reason;
  return (
    <Link href={`/t/${h.mint}`} prefetch={false} role="row" className={styles.hrow}>
      <span role="cell" className="flex min-w-0 items-center gap-3">
        <TokenAvatar src={h.image} symbol={sym} size={28} className={clsx("max-md:size-8!", muted && "opacity-60")} />
        {/* Phones: symbol and name over the amount (or why it is hidden); one line from 768px. */}
        <span className="flex min-w-0 flex-col md:flex-row md:items-center md:gap-3">
          <span className="flex min-w-0 items-baseline gap-3 max-md:gap-2">
            <span className={clsx("max-w-[14ch] shrink-0 truncate text-body font-semibold", muted ? "text-ink-2" : "text-ink")}>{sym}</span>
            {reason ? (
              <span className="truncate text-body text-ink-3 max-md:hidden">{reason}</span>
            ) : name && name !== sym ? (
              <span className="truncate text-body text-ink-3 max-md:text-cell">{name}</span>
            ) : null}
          </span>
          <span className="mt-0.5 truncate text-cell text-ink-3 md:hidden">{reason ?? (
              <>
                <span className="num">{amountFull(h.amount)}</span> {sym}
              </>
            )}</span>
        </span>
      </span>
      <span role="cell" className="num truncate text-right text-body text-ink-2 max-md:hidden">
        {amountFull(h.amount)}
      </span>
      <span role="cell" className="truncate text-right text-ink-2 max-md:hidden">
        {h.priceUsd != null ? <Price v={h.priceUsd} size={15} /> : null}
      </span>
      <span role="cell" className={clsx("num truncate text-right text-body", muted ? "text-ink-2" : "text-ink")}>
        {h.valueUsd != null ? usdExact(h.valueUsd) : h.priceFailed ? <span className="text-label text-ink-3">Didn&apos;t load</span> : null}
        <span className="mt-0.5 block text-cell md:hidden">
          <Signed value={h.change24h} />
        </span>
      </span>
      <span role="cell" className="text-right max-md:hidden">
        <Signed value={h.change24h} className="text-body" />
      </span>
      <span role="cell" className="num text-right text-body text-ink-2 max-md:hidden">
        {share != null ? sharePct(share) : null}
      </span>
    </Link>
  );
}

function HiddenGroup({ title, list, total }: { title: string; list: Hidden[]; total: number | null }) {
  if (!list.length) return null;
  const shown = list.slice(0, HIDDEN_MAX);
  return (
    <div className="mt-2">
      <p className="pt-4 pb-2 text-label text-ink-3">
        {title}
        {list.length > shown.length ? `, largest ${shown.length} of ${list.length.toLocaleString("en-US")} shown` : ""}
      </p>
      {shown.map(({ h, reason }) => (
        <Row key={h.mint} h={h} total={total} reason={REASON_TEXT[reason]} />
      ))}
    </div>
  );
}

function hiddenSummary(p: Portfolio): string | null {
  const s = p.spam.length;
  const d = p.dust.length;
  if (!s && !d) return null;
  if (s && d) return `${plural(s, "spam token")} and ${plural(d, "dust token")} hidden`;
  return s ? `${plural(s, "spam token")} hidden` : `${plural(d, "dust token")} hidden`;
}

/**
 * Holdings: one line per position (token, amount, price, value, 24h, share),
 * sorted by value. Spam and dust are hidden automatically, counted in one quiet
 * line with the rules in a tooltip and a toggle that reveals them.
 */
export function HoldingsSection({ s, p }: { s: WalletSnapshot; p: Portfolio }) {
  const summary = hiddenSummary(p);
  const gap = solGapNote(s);
  // Failures stay visible in the descriptor; the method and sources sit in the "How Scope decides" tip.
  const failures = [
    gap ? `${gap.long} Reload to fill it in.` : null,
    s.pricesOk && s.priceFailures ? `${plural(s.priceFailures, "token price")} didn't load (CoinGecko rate limit); reload to fill them in.` : null,
  ].filter(Boolean);
  const sub = !s.pricesOk
    ? "Balances straight from Solana. CoinGecko prices didn't load, so values and shares are missing."
    : [`${plural(p.listed.length, "position")}, largest first.${p.partial && !failures.length ? " Values cover only what Scope could price." : ""}`, ...failures].join(" ");
  const method = [
    p.skipped > 0
      ? `Scope priced ${p.pricedTokens.toLocaleString("en-US")} of ${s.tokenBalances.toLocaleString("en-US")} token balances. Busy wallets collect airdropped tokens, so Scope prices the ones that look traded first and leaves ${plural(p.skipped, "balance")} unpriced and uncounted.`
      : null,
    "Amounts are read from Solana; prices and 24h changes come from CoinGecko.",
  ]
    .filter(Boolean)
    .join(" ");
  const byValue = (a: Hidden, b: Hidden) => (b.h.valueUsd ?? -1) - (a.h.valueUsd ?? -1);

  return (
    <section aria-labelledby="holdings-title">
      <SectionHead id="holdings-title" title="Holdings" sub={sub} />
      <div className="mt-6" role="table" aria-label="Holdings">
        <Head />
        {p.listed.map((h) => (
          <Row key={h.mint} h={h} total={p.total} />
        ))}
        {!p.listed.length ? <p className="py-6 text-body text-ink-3">No position here is worth listing at CoinGecko prices.</p> : null}
        {summary ? (
          <HiddenTokens
            summary={summary}
            rules={
              <span className="block space-y-2">
                <span className="block">
                  <b className="font-semibold text-ink">Spam</b>, left out of the total: {SPAM_RULES.join("; ")}.
                </span>
                <span className="block">
                  <b className="font-semibold text-ink">Dust</b>, counted in the total: {DUST_RULES.join(", or ")}.
                </span>
                <span className="block">Both follow these fixed rules; nothing is hidden by hand. {method}</span>
              </span>
            }
          >
            <HiddenGroup title="Spam, left out of the total" list={[...p.spam].sort(byValue)} total={p.total} />
            <HiddenGroup title="Dust, counted in the total" list={[...p.dust].sort(byValue)} total={p.total} />
          </HiddenTokens>
        ) : null}
      </div>
      {!summary ? <p className="mt-4 text-label text-ink-3">{method}</p> : null}
    </section>
  );
}
