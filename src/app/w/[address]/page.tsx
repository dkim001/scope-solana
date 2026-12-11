import { Suspense } from "react";
import type { Metadata } from "next";
import { MarketStatusItems } from "@/components/site/market-context";
import { MarkReady, Refresher } from "@/components/site/refresher";
import { StatusBar } from "@/components/site/statusbar";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { WalletSkeleton } from "@/components/wallet/skeletons";
import { WalletView } from "@/components/wallet/wallet-view";

export const metadata: Metadata = {
  title: "Wallet",
  description: "A Solana wallet as a dossier: what it holds, what moved in the last 24 hours, what it traded and how each figure was priced.",
};

export default function WalletPage({ params, searchParams }: PageProps<"/w/[address]">) {
  return (
    <>
      <TopBar active="kols" />
      <Suspense
        fallback={
          <>
            <WalletSkeleton />
            <StatusBar left={<MarketStatusItems />} lensKeys={null} />
          </>
        }
      >
        <WalletView params={params} searchParams={searchParams} />
      </Suspense>
      <AppFooter />
      <Suspense fallback={null}>
        <Refresher />
        <MarkReady />
      </Suspense>
    </>
  );
}
