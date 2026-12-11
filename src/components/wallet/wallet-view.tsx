import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MarketStatusItems } from "@/components/site/market-context";
import { StatusBar } from "@/components/site/statusbar";
import { kolByWallet, kolDisplayName } from "@/lib/kols";
import {
  buildBriefing,
  getWalletSnapshot,
  isWalletAddress,
  looksLikeMint,
  pickLossCandidates,
  verifiedSolName,
} from "@/lib/wallet-report";
import { ActivitySection, ActivitySkeleton } from "./activity";
import { DaySentence, EntityHeader, KeyStats } from "./entity-header";
import { HoldingsSection } from "./holdings";
import { readPortfolio } from "./hygiene";
import { PnlSection } from "./pnl";
import { PortfolioSection } from "./portfolio";
import { PostMortemSection, PostMortemSkeleton } from "./post-mortem";
import { RememberWallet } from "./recent";
import { Notice } from "./section-head";
import styles from "./dossier.module.css";

type Props = {
  params: Promise<{ address: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Wallet dossier (v5, Arkham-style): the entity header with labels and the
 * total, the day's sentence, ruled key stats, the portfolio (composition and
 * 24h heat map), holdings with spam and dust hidden by rule, recent trades,
 * profit and loss, and the exit-liquidity post-mortem. Sections with no data
 * are left out; failures are worded as failures.
 */
export async function WalletView({ params, searchParams }: Props) {
  const { address } = await params;
  if (!isWalletAddress(address)) notFound();
  const sp = await searchParams;
  const rawName = typeof sp.name === "string" ? sp.name : null;

  const [s, name] = await Promise.all([getWalletSnapshot(address), verifiedSolName(address, rawName)]);

  // A token mint pasted into /w means the token. Mints often hold balances, so check
  // whatever the balances are, after the snapshot so the RPC calls don't burst.
  if (!s.pnl?.tokens.length && (await looksLikeMint(address))) redirect(`/t/${address}`);

  const kol = kolByWallet(address);
  const p = readPortfolio(s);
  // Empty only when both balance reads answered: a failed SOL read is not zero SOL.
  const empty = s.rpcOk && s.solOk && s.holdings.length === 0 && !s.solBalance;
  const full = s.rpcOk && !empty;
  // The day's sentence reads the same split as the page: spam out, dust in.
  const b = full
    ? buildBriefing({
        ...s,
        holdings: [...p.listed, ...p.dust.map((x) => x.h)],
        totalUsd: p.total,
        change24hUsd: p.change24hUsd,
        change24hPct: p.change24hPct,
      })
    : null;

  const candidates = pickLossCandidates(s.pnl, 6);
  const pnlStatus = !s.pnl ? "unavailable" : s.pnl.complete ? "ok" : "partial";

  return (
    <>
      <main className={styles.page}>
        <EntityHeader s={s} p={p} name={name} kol={kol} />
        {b ? <DaySentence verdict={b.verdict} /> : null}

        {!s.rpcOk ? (
          <Notice title="Solana RPC didn't answer, so balances can't be read right now.">The public RPC is rate-limiting. Reload in a minute.</Notice>
        ) : empty ? (
          <Notice title="This wallet holds nothing right now: no SOL and no tokens.">
            {s.caps.pro ? (
              "If it traded before, its history still shows below."
            ) : (
              <>
                Paste another wallet, or{" "}
                <Link href="/w" className="lnk">
                  open an example
                </Link>
                .
              </>
            )}
          </Notice>
        ) : (
          <>
            <KeyStats s={s} p={p} />
            {s.pricesOk ? <PortfolioSection p={p} /> : null}
            <HoldingsSection s={s} p={p} />
          </>
        )}

        <Suspense fallback={<ActivitySkeleton />}>
          <ActivitySection address={address} known={s.holdings} now={s.generatedAt} />
        </Suspense>

        <PnlSection s={s} />

        {/* The post-mortem exists only where CoinGecko wallet PnL is available. No locked panel. */}
        {s.caps.pro ? (
          <Suspense fallback={<PostMortemSkeleton />}>
            <PostMortemSection address={address} candidates={candidates} pnlStatus={pnlStatus} pnl={s.pnl} />
          </Suspense>
        ) : null}
      </main>
      <StatusBar left={<MarketStatusItems />} updatedAt={s.generatedAt} lensKeys={null} />
      {full ? (
        <Suspense fallback={null}>
          <RememberWallet address={address} name={kol ? kolDisplayName(kol) : name} />
        </Suspense>
      ) : null}
    </>
  );
}
