import { AppFooter, TopBar } from "@/components/site/topbar";
import { WalletSkeleton } from "@/components/wallet/skeletons";

export default function Loading() {
  return (
    <>
      <TopBar active="kols" />
      <WalletSkeleton />
      <AppFooter />
    </>
  );
}
