import { Suspense } from "react";
import Link from "next/link";
import { AppFooter, TopBar } from "@/components/site/topbar";
import { OpenWallet } from "@/components/wallet/open-wallet";
import { WALLET_DESK } from "@/components/wallet/skeletons";

/**
 * Shown when /w/[address] gets something that isn't a Solana address. The
 * wallet page streams, so by the time the address is checked the response has
 * started with a 200; Next still marks this page noindex.
 */
export default function WalletNotFound() {
  return (
    <>
      <TopBar active="kols" />
      <main className={WALLET_DESK}>
        <header className="max-w-[760px]">
          <h1 className="text-[36px] leading-[42px] font-semibold tracking-[-0.025em] text-ink-hi">That isn&apos;t a Solana wallet address</h1>
          <p className="mt-3 text-lead text-ink-2">Addresses are 32 to 44 letters and numbers. Paste one, or a .sol name.</p>
          <div className="mt-8">
            <Suspense fallback={<div className="h-11 rounded-ctl bg-well" />}>
              <OpenWallet />
            </Suspense>
          </div>
          <p className="mt-4 text-label text-ink-3">
            <Link href="/w" className="lnk">
              Open an example wallet<span className="go" aria-hidden="true">↗</span>
            </Link>
          </p>
        </header>
      </main>
      <AppFooter />
    </>
  );
}
