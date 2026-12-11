import { Suspense } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Signed } from "@/components/ui/figure";
import { TokenAvatar } from "@/components/ui/primitives";
import type { WalletTokenPnl } from "@/lib/cg/onchain";
import { QUOTE_MINTS } from "@/lib/cg/wallet";
import { shortAddress } from "@/lib/format";
import { getTokenImages, type WalletSnapshot } from "@/lib/wallet-report";
import { SectionHead } from "./section-head";
import { decodeEntities, plural, usdWords } from "./fmt";
import styles from "./dossier.module.css";

const N = 6;

const net = (t: WalletTokenPnl) => (t.realizedUsd ?? 0) + (t.unrealizedUsd ?? 0);

type Images = Record<string, string | null>;

function List({ title, rows, id, images }: { title: string; rows: WalletTokenPnl[]; id: string; images: Images }) {
  return (
    <div className="min-w-0" role="table" aria-labelledby={id}>
      <div className={clsx(styles.prow, styles.head)} role="row">
        <span id={id} role="columnheader" className="text-label text-ink-hi">
          {title}
        </span>
        <span role="columnheader" className="text-right text-label text-ink-3 max-sm:hidden">
          Bought
        </span>
        <span role="columnheader" className="text-right text-label text-ink-3 max-sm:hidden">
          Sold
        </span>
        <span role="columnheader" className="text-right text-label text-ink-3">
          Net PnL
        </span>
      </div>
      {rows.length ? (
        rows.map((t) => {
          const sym = decodeEntities(t.symbol) || shortAddress(t.address);
          return (
            <Link key={t.address} href={`/t/${t.address}`} prefetch={false} role="row" className={styles.prow}>
              <span role="cell" className="flex min-w-0 items-center gap-3">
                <TokenAvatar src={images[t.address] ?? null} symbol={sym} size={24} className="max-md:size-8!" />
                {/* Phones: the symbol over its buys and sells; one line from 768px. */}
                <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-3">
                  <span className="max-w-[14ch] shrink-0 truncate text-body font-semibold text-ink">{sym}</span>
                  <span className="truncate text-label text-ink-3 max-md:mt-0.5 max-md:text-cell">
                    {plural(t.buys, "buy")}, {plural(t.sells, "sell")}
                  </span>
                </span>
              </span>
              <span role="cell" className="num text-right text-body text-ink-2 max-sm:hidden">
                {t.boughtUsd != null ? usdWords(t.boughtUsd) : null}
              </span>
              <span role="cell" className="num text-right text-body text-ink-2 max-sm:hidden">
                {t.soldUsd != null ? usdWords(t.soldUsd) : null}
              </span>
              <span role="cell" className="text-right">
                <Signed value={net(t)} kind="compact" className="text-body" />
              </span>
            </Link>
          );
        })
      ) : (
        <p className="py-5 text-body text-ink-3">None in what Scope read.</p>
      )}
    </div>
  );
}

type Picked = { best: WalletTokenPnl[]; worst: WalletTokenPnl[]; read: string };

function pick(s: WalletSnapshot): Picked | null {
  const tokens = s.pnl?.tokens ?? [];
  if (!tokens.length) return null;
  // SOL and stablecoins are what the wallet trades with: their "PnL" is accounting noise, not a call.
  const sorted = [...tokens]
    .filter((t) => !QUOTE_MINTS.has(t.address) && (t.realizedUsd != null || t.unrealizedUsd != null))
    .sort((a, b) => net(b) - net(a));
  const best = sorted.filter((t) => net(t) >= 1).slice(0, N);
  const worst = [...sorted].reverse().filter((t) => net(t) <= -1).slice(0, N);
  if (!best.length && !worst.length) return null;
  const read = s.pnl!.complete
    ? `all ${plural(s.pnl!.read, "token")} it has traded`
    : s.pnl!.totalTokens != null
      ? `${s.pnl!.read.toLocaleString("en-US")} of the ${s.pnl!.totalTokens.toLocaleString("en-US")} tokens it has traded`
      : `${s.pnl!.read.toLocaleString("en-US")} tokens it has traded`;
  return { best, worst, read };
}

function PnlView({ p, images }: { p: Picked; images: Images }) {
  return (
    <section aria-labelledby="pnl-title">
      <SectionHead
        id="pnl-title"
        title="Profit and loss"
        sub={`Best and worst tokens by realized plus unrealized profit, lifetime, from CoinGecko wallet PnL, leaving out SOL and stablecoins. Scope read ${p.read}.`}
      />
      <div className="mt-6 grid gap-x-16 gap-y-10 lg:grid-cols-2">
        <List id="pnl-best" title="Best" rows={p.best} images={images} />
        <List id="pnl-worst" title="Worst" rows={p.worst} images={images} />
      </div>
    </section>
  );
}

/** The same lists once the logos CoinGecko knows are looked up. */
async function PnlWithLogos({ s, p }: { s: WalletSnapshot; p: Picked }) {
  const images = await getTokenImages(
    [...p.best, ...p.worst].map((t) => t.address),
    s.holdings,
  ).catch(() => ({}) as Images);
  return <PnlView p={p} images={images} />;
}

/**
 * Profit and loss: the wallet's best and worst tokens by realized plus
 * unrealized PnL, lifetime, from CoinGecko wallet PnL, each with its logo.
 * Left out entirely when CoinGecko returned none: no locked panel, no fake
 * history. The lists render at once with the logos already known from the
 * holdings and fill in the rest when the lookup answers.
 */
export function PnlSection({ s }: { s: WalletSnapshot }) {
  const p = pick(s);
  if (!p) return null;
  const known: Images = {};
  for (const h of s.holdings) if (h.image) known[h.mint] = h.image;
  return (
    <Suspense fallback={<PnlView p={p} images={known} />}>
      <PnlWithLogos s={s} p={p} />
    </Suspense>
  );
}
