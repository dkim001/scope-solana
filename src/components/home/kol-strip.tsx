import Link from "next/link";
import { TokenAvatar } from "@/components/ui/primitives";
import { fmtUsd, shortAddress } from "@/lib/format";
import { kolSnapshotLabel } from "@/lib/kols";
import { HIDDEN_NAME_TITLE, isMaskedName, safeLabel } from "./display-name";
import { KolBuyers } from "./kol-buyers";
import { Bone } from "./parts";
import { KOL_SOURCE, loadKolsView, loadTrenches } from "./solana-data";
import { SectionHead, StatusLine } from "./solana-parts";

/**
 * What KOLs are buying (v5): the tokens tracked KOL wallets bought in the
 * last 24 hours, most KOLs first, as one open strip. It reads the same view
 * as /kols (components/kols/data.ts) and applies the same hide rule there:
 * under $10K of liquidity, or likely rug signals from the screen. So this
 * page never leads with a token /kols hides; the hidden count is shown next
 * to the link. The KOL list is a dated kolscan.io snapshot and is credited as
 * such; activity comes from CoinGecko's onchain wallet data, so every status
 * (needs a key, didn't load, nothing bought) is said in words.
 *
 * Phones (v5.2): one stacked row per token, the token on the left (a 44px
 * link), KOLs and dollars on the right, buyer names and the sold and
 * liquidity figures under it; the screening rule is spelled out instead of
 * living in a hover tooltip, "and N more" buyers open in place with a tap
 * (kol-buyers.tsx) rather than only in a hover title, and "All KOLs" is a
 * full-width button after the rows rather than a small one in the head.
 */

const SHOWN = 6;

function Head({ hidden }: { hidden?: number }) {
  return (
    <SectionHead
      id="kols"
      title="What KOLs are buying"
      sub={
        <>
          Last 24h, most KOLs first. List from{" "}
          <a href={KOL_SOURCE.url} target="_blank" rel="noreferrer noopener" className="lnk text-ink-2" title={`List snapshot: ${kolSnapshotLabel()}`}>
            {KOL_SOURCE.name}
          </a>
          .
        </>
      }
      tools={
        <>
          {hidden ? (
            <span className="text-label text-ink-3" title="Under $10K of liquidity, or likely rug signals from Scope's screen (heuristics, not verdicts). The same rule as the KOLs page.">
              <span className="num text-ink-2">{hidden}</span> hidden by screening
              <span className="md:hidden">: under $10K of liquidity or likely rug signals</span>
            </span>
          ) : null}
          <Link href="/kols" prefetch={false} className="btn-quiet inline-flex h-9 items-center rounded-[8px] px-3 text-label font-medium text-ink-2 hover:text-ink max-md:h-11 max-md:px-4 max-md:text-cell max-sm:hidden">
            All KOLs
          </Link>
        </>
      }
    />
  );
}

/** Phones: the way to every KOL comes after the rows, full width, where the thumb is once they are read. */
function PhoneAll() {
  return (
    <Link href="/kols" prefetch={false} className="btn btn-quiet mt-6 h-11 w-full text-[15px] sm:hidden">
      All KOLs
    </Link>
  );
}

export async function KolStrip() {
  const [view, trenches] = await Promise.all([loadKolsView(), loadTrenches()]);
  // A token whose details the KOL sweep didn't look up borrows its logo and name from the trenches map when it is there.
  const onMap = new Map(trenches.tiles.map((t) => [t.mint, t]));
  if (!view || view.status !== "ok") {
    return (
      <>
        <Head />
        {view?.status === "needs-key" ? (
          <StatusLine>KOL trades come from CoinGecko&rsquo;s onchain wallet data, which needs an Analyst API key. This deployment doesn&rsquo;t have one, so nothing is shown.</StatusLine>
        ) : (
          <StatusLine>KOL wallet activity didn&rsquo;t load from CoinGecko just now. The page tries again within a minute.</StatusLine>
        )}
        <PhoneAll />
      </>
    );
  }
  const visible = view.buying.filter((b) => !b.hidden);
  const hidden = view.buying.length - visible.length;
  const rows = visible.slice(0, SHOWN);
  return (
    <>
      <Head hidden={hidden} />
      {!rows.length ? (
        <StatusLine>
          {hidden
            ? `Tracked KOL wallets bought ${hidden} ${hidden === 1 ? "token" : "tokens"} in the last 24 hours, and every one is under $10K of liquidity or shows likely rug signals, so none is listed. The KOLs page can show them.`
            : "No tracked KOL wallet bought a token in the last 24 hours."}
        </StatusLine>
      ) : (
        <ul className="grid grid-cols-2 gap-x-5 gap-y-8 max-sm:grid-cols-1 max-sm:gap-y-4 sm:gap-x-8 lg:grid-cols-3 xl:grid-cols-1 xl:gap-y-5">
          {rows.map((b) => {
            const t = view.tokens[b.mint];
            const m = onMap.get(b.mint);
            const known = Boolean(t?.name || t?.image);
            const symbol = (known ? t?.symbol : m?.symbol) || t?.symbol || shortAddress(b.mint);
            const name = (known ? t?.name : m?.name) || "";
            const image = t?.image ?? m?.image ?? null;
            const masked = isMaskedName(symbol, name);
            const label = safeLabel(symbol, b.mint, name);
            const buyers = b.buyers.map((i) => view.kols[i]?.name).filter(Boolean) as string[];
            return (
              <li key={b.mint} className="min-w-0 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-4 xl:grid xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center xl:gap-x-4">
                <Link href={`/t/${b.mint}`} prefetch={false} className="group flex min-w-0 items-center gap-3 max-md:min-h-11" title={masked ? HIDDEN_NAME_TITLE : undefined}>
                  <TokenAvatar src={masked ? null : image} symbol={label} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold text-ink group-hover:text-ink-hi">{label}</span>
                    <span className="block truncate text-label text-ink-3">{!masked && name && name !== symbol ? name : <span className="font-mono">{shortAddress(b.mint)}</span>}</span>
                  </span>
                </Link>
                <p className="mt-3 text-cell text-ink max-sm:mt-0 max-sm:text-right max-sm:whitespace-nowrap xl:mt-0 xl:text-right xl:whitespace-nowrap">
                  <span className="num">{b.buyers.length}</span> {b.buyers.length === 1 ? "KOL" : "KOLs"} bought <span className="num">{fmtUsd(b.boughtUsd)}</span>
                </p>
                <div className="flex min-w-0 flex-col max-sm:col-span-2 max-sm:mt-1 max-sm:pl-12 xl:col-span-2 xl:mt-1 xl:pl-12">
                  <KolBuyers names={buyers} lead={2} />
                  <div className="max-sm:flex max-sm:flex-wrap max-sm:gap-x-4 xl:flex xl:flex-wrap xl:gap-x-4">
                    {b.sellers.length ? (
                      <p className="mt-1 text-label text-ink-3">
                        <span className="num text-ink-2">{b.sellers.length}</span> sold <span className="num text-ink-2">{fmtUsd(b.soldUsd)}</span>
                      </p>
                    ) : null}
                    {b.liquidityUsd != null ? (
                      <p className="mt-1 text-label text-ink-3">
                        Liquidity <span className="num text-ink-2">{fmtUsd(b.liquidityUsd)}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <PhoneAll />
    </>
  );
}

export function KolStripSkeleton() {
  return (
    <>
      <Head />
      <div className="grid grid-cols-2 gap-8 max-sm:grid-cols-1 max-sm:gap-6 lg:grid-cols-3 xl:grid-cols-1 xl:gap-5" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-3">
            <Bone className="h-9 w-32" />
            <Bone className="h-4 w-full" />
          </div>
        ))}
      </div>
    </>
  );
}
