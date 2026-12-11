import clsx from "clsx";
import { TokenAvatar } from "@/components/ui/primitives";
import { shortAddress, timeAgo } from "@/lib/format";
import { getWalletActivity, solscanTx, type ActivityRow, type Holding } from "@/lib/wallet-report";
import { HiddenTokens } from "./reveal";
import { Notice, SectionHead } from "./section-head";
import { amountText, decodeEntities, plural, usdExact, usdWords } from "./fmt";
import styles from "./dossier.module.css";

const FIRST = 12;
const MORE = 48;
const TITLE = "Recent trades";

const ACTION = { buy: "Bought", sell: "Sold", swap: "Swapped" } as const;
/** The KOLs page's side styling: muted up for a buy, muted down for a sell, neutral for a token-for-token swap. */
const SIDE_TONE = { buy: "text-up-mute", sell: "text-down-mute", swap: "text-ink-2" } as const;

function stamp(sec: number): string {
  return new Date(sec * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
}

function Head() {
  return (
    <div className={clsx(styles.arow, styles.head, styles.deskOnly)} role="row">
      {["When (UTC)", "Action", "Token", "Amount", "For", "Value", "Tx"].map((h, i) => (
        <span key={h} role="columnheader" className={clsx("text-label", i === 0 ? "text-ink-hi" : "text-ink-3", i >= 3 && "text-right")}>
          {h}
        </span>
      ))}
    </div>
  );
}

function Row({ r, now }: { r: ActivityRow; now: number }) {
  const sym = decodeEntities(r.token?.symbol) || shortAddress(r.mint);
  const other = r.otherMint ? decodeEntities(r.other?.symbol) || shortAddress(r.otherMint) : null;
  const href = `/t/${r.mint}`;
  // Phones: what changed hands, under the action ("1.2M BONK for 3.4 SOL").
  const amount = r.amount != null ? `${amountText(r.amount)} ${sym}` : null;
  const paid = other ? (r.otherAmount != null ? `${amountText(r.otherAmount)} ${other}` : other) : null;
  const mobileDetail = amount && paid ? `${amount} for ${paid}` : (amount ?? paid);
  return (
    <div className={styles.arow} role="row">
      <span role="cell" className="num text-body text-ink-2 max-md:hidden">
        {stamp(r.time)}
      </span>
      <span role="cell" className={clsx("text-body max-md:hidden", SIDE_TONE[r.side])}>
        {ACTION[r.side]}
      </span>
      <span role="cell" className="flex min-w-0 items-center gap-3">
        <TokenAvatar src={r.token?.image} symbol={sym} size={24} className="max-md:size-8!" />
        <span className="min-w-0">
          <span className="block truncate text-body">
            <span className={clsx("md:hidden", SIDE_TONE[r.side])}>{ACTION[r.side]} </span>
            {/* On phones the link covers the whole row, so the card opens the token. */}
            <a href={href} className="font-semibold text-ink hover:text-ink-hi max-md:after:absolute max-md:after:inset-0 max-md:after:content-['']">
              {sym}
            </a>
            {r.token?.name && decodeEntities(r.token.name) !== sym ? <span className="ml-2 text-ink-3 max-lg:hidden">{decodeEntities(r.token.name)}</span> : null}
          </span>
          {mobileDetail ? <span className="num mt-0.5 block truncate text-cell text-ink-3 md:hidden">{mobileDetail}</span> : null}
        </span>
      </span>
      <span role="cell" className="num truncate text-right text-body text-ink-2 max-md:hidden">
        {r.amount != null ? amountText(r.amount) : null}
      </span>
      <span role="cell" className="flex min-w-0 items-center justify-end gap-2 text-body text-ink-3 max-md:hidden">
        {other ? (
          <>
            <span className="num truncate">{r.otherAmount != null ? `${amountText(r.otherAmount)} ${other}` : other}</span>
            <TokenAvatar src={r.other?.image} symbol={other} size={20} />
          </>
        ) : null}
      </span>
      <span role="cell" className="num text-right text-body text-ink">
        {r.usd > 0 ? usdExact(r.usd) : <span className="text-ink-3">No value</span>}
        <span className="mt-0.5 block text-cell text-ink-3 md:hidden">{timeAgo(r.time * 1000, now)}</span>
      </span>
      <span role="cell" className="text-right max-md:hidden">
        <a href={solscanTx(r.tx)} target="_blank" rel="noreferrer noopener" className="lnk text-label" aria-label={`Transaction ${shortAddress(r.tx, 6)} on Solscan`}>
          View<span className="go" aria-hidden="true">↗</span>
        </a>
      </span>
    </div>
  );
}

/**
 * Activity: the wallet's latest swaps from CoinGecko onchain wallet trades,
 * netted per transaction. When the deployment can't read trades, or the call
 * fails, the section says so in its own space. Bought and sold carry the
 * up and down tones, as on the KOLs page.
 */
export async function ActivitySection({ address, known, now }: { address: string; known: Holding[]; now: number }) {
  const a = await getWalletActivity(address, known);
  const head = (sub: string) => <SectionHead id="activity-title" title={TITLE} sub={sub} />;

  if (a.status === "needs-key") {
    return (
      <section aria-labelledby="activity-title" className="space-y-6">
        {head("Swaps over the last 7 days, from CoinGecko onchain wallet trades.")}
        <Notice title="Recent trades aren't available on this deployment.">Balances and prices above still come from Solana and CoinGecko.</Notice>
      </section>
    );
  }
  if (a.status === "unavailable") {
    return (
      <section aria-labelledby="activity-title" className="space-y-6">
        {head("Swaps over the last 7 days, from CoinGecko onchain wallet trades.")}
        <Notice title="CoinGecko didn't return this wallet's trades just now.">Reload in a minute.</Notice>
      </section>
    );
  }
  if (!a.rows.length) {
    return (
      <section aria-labelledby="activity-title" className="space-y-6">
        {head("Swaps over the last 7 days, from CoinGecko onchain wallet trades.")}
        <Notice title="No swaps in the last 7 days." />
      </section>
    );
  }

  const window = a.truncated && a.since ? `since ${stamp(a.since)} UTC (the latest 300 swap legs)` : "over the last 7 days";
  const sub = `${plural(a.rows.length, "trade")} ${window}: bought ${usdWords(a.boughtUsd)} and sold ${usdWords(a.soldUsd)} across ${plural(a.tokens, "token")}. Routed swaps are netted per transaction.`;
  const first = a.rows.slice(0, FIRST);
  const more = a.rows.slice(FIRST, FIRST + MORE);

  return (
    <section aria-labelledby="activity-title">
      {head(sub)}
      <div className="mt-6" role="table" aria-label="Recent trades">
        <Head />
        {first.map((r) => (
          <Row key={r.tx} r={r} now={now} />
        ))}
        {more.length ? (
          <HiddenTokens
            summary={
              a.rows.length > FIRST + MORE
                ? `The next ${more.length} of ${(a.rows.length - FIRST).toLocaleString("en-US")} older trades`
                : plural(more.length, "older trade")
            }
            rulesLabel="How trades are read"
            rules="Trades are read newest first from CoinGecko. A swap routed through several pools appears once, as what the wallet sent and what it received."
          >
            {more.map((r) => (
              <Row key={r.tx} r={r} now={now} />
            ))}
          </HiddenTokens>
        ) : null}
      </div>
      <p className="mt-4 text-label text-ink-3">Trades from CoinGecko onchain wallet trades. Values are in USD at the time of each trade.</p>
    </section>
  );
}

export function ActivitySkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading recent trades">
      <SectionHead id="activity-title" title={TITLE} sub="Reading this wallet's latest swaps from CoinGecko" />
      <div className="mt-6 space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-12 w-full" style={{ borderRadius: 8 }} />
        ))}
      </div>
    </section>
  );
}
