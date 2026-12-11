import { Suspense, type ReactNode } from "react";
import clsx from "clsx";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { ExternalLink } from "@/components/ui/primitives";
import { Signed, fmtCompactUsd } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { fmtCount, timeAgo } from "@/lib/format";
import {
  getKolTokenActivity,
  KOL_SOURCE,
  KOLS,
  kolAvatar,
  kolAvatarFallback,
  kolDisplayName,
  kolInitials,
  kolSnapshotLabel,
  type KolStatus,
  type KolTokenActivity,
} from "@/lib/kols";
import { KolAvatar } from "@/components/kols/avatar";
import { RegNote } from "./rail-marks";
import { RAIL_HEAD } from "./tabs-phone";

/**
 * "KOLs in this token" (v5): tracked KOL wallets from the dated kolscan.io
 * snapshot that traded this token in the last 24 hours, from CoinGecko's
 * onchain wallet data. One quiet line per KOL: their X profile picture
 * (initials when it won't load), name, net dollars (bought minus sold, the
 * only colour) and when. Every status says what it is: none traded, needs a
 * key, or didn't load. When none traded, the section folds to its header and
 * the credit line (v5.1: low-value sections stay quiet). The credit line
 * always shows.
 */

const HOURS = 24;
const SHOW = 6;

type Activity = { status: KolStatus; kols: KolTokenActivity[]; asOf: number; hours: number };

/** Cached per token for a few minutes; a failure is recorded as "unavailable", never thrown to the page. */
async function kolActivity(mint: string): Promise<Activity> {
  "use cache";
  cacheLife("minutes");
  try {
    return await getKolTokenActivity(mint, HOURS);
  } catch {
    return { status: "unavailable", kols: [], asOf: 0, hours: HOURS };
  }
}

/** "3 Dec 2026", the same day-month-year label the palette, footer, /kols, /solana and the wallet use; null without a snapshot date. */
function snapshotWhen(): string | null {
  return KOL_SOURCE.snapshotDate ? kolSnapshotLabel() : null;
}

function Credit({ className }: { className?: string }) {
  const when = snapshotWhen();
  return (
    <p className={clsx("mt-3 text-label text-ink-3", className)}>
      KOL list from{" "}
      <ExternalLink href={KOL_SOURCE.url} className="text-ink-2">
        {KOL_SOURCE.name}
      </ExternalLink>
      {when ? `, ${when}` : ""}. Trades from CoinGecko onchain data.
    </p>
  );
}

function KolRow({ a, now }: { a: KolTokenActivity; now: number }) {
  const net = a.boughtUsd - a.soldUsd;
  const tip = (
    <>
      Bought <span className="num">{fmtCompactUsd(a.boughtUsd)}</span>, sold <span className="num">{fmtCompactUsd(a.soldUsd)}</span> across{" "}
      <span className="num">{fmtCount(a.trades)}</span> {a.trades === 1 ? "trade" : "trades"} in the last {HOURS} hours.
    </>
  );
  return (
    <li className="grid h-12 grid-cols-[28px_minmax(0,1fr)_auto_64px] items-center gap-3">
      <KolAvatar src={kolAvatar(a.kol)} fallback={kolAvatarFallback(a.kol)} initials={kolInitials(a.kol)} size={28} />
      <span className="flex min-w-0 items-baseline gap-2">
        {/* Phones: both links are 44px tall inside the 48px row (the negative margins keep the line's height). */}
        <Link
          href={`/w/${a.kol.wallet}`}
          className="truncate text-cell font-medium text-ink hover:text-ink-hi max-lg:-my-3 max-lg:py-3 max-lg:text-[15px]"
          title={`${kolDisplayName(a.kol)}'s wallet`}
        >
          {kolDisplayName(a.kol)}
        </Link>
        {a.kol.twitter ? (
          <a href={`https://x.com/${a.kol.twitter}`} target="_blank" rel="noreferrer noopener" className="truncate text-label text-ink-3 hover:text-ink-2 max-lg:-my-3 max-lg:py-3">
            @{a.kol.twitter}
          </a>
        ) : null}
      </span>
      <Term tip={tip} align="right" underline={false}>
        <span className="text-right">
          {Math.abs(net) < 0.5 ? <span className="num num-14 text-ink-2">$0 net</span> : <Signed value={net} kind="compact" className="num-14" />}
        </span>
      </Term>
      <span className="text-right text-label text-ink-3">{a.lastTime > 0 ? timeAgo(a.lastTime * 1000, now * 1000) : ""}</span>
    </li>
  );
}

/** The section's head: title, and a grey descriptor that carries the empty case on its own. */
function Head({ sub }: { sub: string }) {
  return (
    <header className={RAIL_HEAD}>
      <h3 id="kols-title">
        KOLs in this token<span>{sub}</span>
      </h3>
    </header>
  );
}

async function KolsBody({ mint, symbol, now, className }: { mint: string; symbol: string; now: number; className?: string }) {
  const act = await kolActivity(mint);
  const tracked = KOLS.length;
  const frame = (sub: string, body: ReactNode) => (
    <section className={className} aria-labelledby="kols-title">
      <Head sub={sub} />
      {body}
    </section>
  );

  if (act.status === "needs-key") {
    return frame(
      `last ${HOURS}h`,
      <>
        <RegNote>KOL trades aren&apos;t available on this deployment.</RegNote>
        <Credit />
      </>,
    );
  }
  if (act.status === "unavailable") {
    return frame(
      `last ${HOURS}h`,
      <>
        <RegNote>KOL activity didn&apos;t load. CoinGecko&apos;s wallet data didn&apos;t answer; reload in a minute to retry.</RegNote>
        <Credit />
      </>,
    );
  }

  const rows = [...act.kols].sort((a, b) => b.boughtUsd + b.soldUsd - (a.boughtUsd + a.soldUsd));
  if (!rows.length) {
    // Folded: the head says it all, the credit line stays.
    return (
      <section className={clsx(className, "pb-3")} aria-labelledby="kols-title">
        <Head sub={tracked ? `none of ${fmtCount(tracked)} traded, ${act.hours || HOURS}h` : `none traded, ${act.hours || HOURS}h`} />
        <p className="sr-only">
          No tracked KOL wallet traded {symbol} in the last {act.hours || HOURS} hours.
        </p>
        <Credit className="mt-0" />
      </section>
    );
  }

  const buyers = rows.filter((a) => a.boughtUsd > a.soldUsd).length;
  const sellers = rows.filter((a) => a.soldUsd > a.boughtUsd).length;
  const asOf = act.asOf > 0 ? act.asOf : now;
  return frame(
    `last ${HOURS}h`,
    <>
      <p className="pb-1 text-cell text-ink-2">
        <span className="num text-ink">{rows.length}</span> of {fmtCount(tracked)} tracked KOLs traded {symbol}
        {buyers || sellers ? (
          <>
            : <span className="num text-ink">{buyers}</span> net {buyers === 1 ? "buyer" : "buyers"}, <span className="num text-ink">{sellers}</span> net{" "}
            {sellers === 1 ? "seller" : "sellers"}
          </>
        ) : null}
        .
      </p>
      <ul className="ledger">
        {rows.slice(0, SHOW).map((a) => (
          <KolRow key={a.kol.wallet} a={a} now={asOf} />
        ))}
      </ul>
      {rows.length > SHOW ? (
        <p className="mt-1 text-label text-ink-3">
          And <span className="num">{rows.length - SHOW}</span> more. The full list is on the{" "}
          <Link href="/kols" className="lnk">
            KOLs page
          </Link>
          .
        </p>
      ) : null}
      <Credit />
    </>,
  );
}

function KolsSkeleton({ className }: { className?: string }) {
  return (
    <section className={className} aria-labelledby="kols-title" aria-busy="true">
      <Head sub={`last ${HOURS}h`} />
      <div className="grid gap-3 pt-1" aria-hidden>
        <div className="skeleton h-[18px] w-4/5" />
        <div className="skeleton h-8 w-full" />
      </div>
    </section>
  );
}

export function KolsSection({ r, className }: { r: { address: string; symbol: string; generatedAt: number }; className?: string }) {
  return (
    <Suspense fallback={<KolsSkeleton className={className} />}>
      <KolsBody mint={r.address} symbol={r.symbol} now={r.generatedAt} className={className} />
    </Suspense>
  );
}
