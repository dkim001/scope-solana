import clsx from "clsx";
import type { ReactNode } from "react";
import { TokenAvatar, WordChip } from "@/components/ui/primitives";
import { Figure, Price, priceParts } from "@/components/ui/figure";
import { CopyButton } from "@/components/ui/controls";
import { Meter, Term } from "@/components/ui/viz";
import { duration, fmtCount, fmtPct, shortAddress } from "@/lib/format";
import type { TokenReport } from "@/lib/report";
import type { TokenView } from "@/lib/share/twin";
import { andList, concentrationLevel, concentrationOf, largestWallets } from "./concentration";
import { ChipRow } from "./identity-chips";
import { snapshotOf } from "./identity-snapshot";
import { SinceLastLook } from "./watch";

/**
 * The identity bar (spec v4.1 6.17): the page's one machined instrument
 * (`tile-hero`, set by the workspace; no keyline since v5.1), with the identity block and
 * the value-over-label pairs. Server-rendered; the hero between them is a
 * client island (identity-hero) and the Watch and Share actions live in the
 * workspace.
 *
 * Grid placement comes from `.token-ws > .identity` (foundation). The pairs
 * sit in a `display: contents` `.vsep` wrapper, so each pair is still a grid
 * cell and a fading separator (D2) stands in each 24px column gap. Below
 * 1024px the bar stacks (spec 6.4): the block and hero span both columns and
 * the pairs become a compact two-by-two keyline grid (Price, Liquidity,
 * Volume 24h, Top 10; Holders and Age step in when one of those is missing).
 */

/** Keyline cell look for the pairs on phones. */
const PHONE_PAIR = "max-lg:py-2.5 max-lg:shadow-[inset_0_var(--hair)_0_var(--line-hair-strong)]";

/** The phone grid's pairs in order of priority; the first four present show (two when only two or three are). */
const PHONE_PRIORITY = ["price", "liq", "vol", "top10", "holders", "age"] as const;

/** Chips on the machined face are engraved plates (D19 `.wchip.plate`), 20px tall on the desk. */
const CHIP = "plate lg:h-5";

const AGE_UNIT: Record<string, string> = { minute: "m", hour: "h", day: "d", month: "mo", year: "y" };

/**
 * "3.5y", "8mo", "12d", "14h", "45m": the token's age in one short word. It
 * compacts lib/format's duration(), the same helper the Safety "Age" check
 * uses, so the identity line and the check always round the same figure.
 */
export function compactAge(days: number | null): string | null {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  const m = /^([\d.]+) (minute|hour|day|month|year)s?$/.exec(duration(days * 86_400_000));
  if (!m) return null;
  return `${m[1].replace(/\.0$/, "")}${AGE_UNIT[m[2]]}`;
}

/** The first pool's opening date, "Dec 1, 2023", or null. */
function firstPoolDate(r: TokenReport): string | null {
  const created = r.pools.map((p) => (p.createdAt ? new Date(p.createdAt).getTime() : null)).filter((t): t is number => t != null && Number.isFinite(t));
  if (!created.length) return null;
  return new Date(Math.min(...created)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "Apr 10, 2020" from unix seconds */
function utcDate(t: number): string {
  return new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * The age to show. Wrapped SOL's report age is its oldest pool's, so the page
 * shows SOL's CoinGecko history instead (lib/share/listed), and nothing when
 * that didn't load rather than a pool's age passed off as SOL's.
 */
function shownAge(r: TokenView): string | null {
  if (r.twin && r.twin.listedSince == null) return null;
  return compactAge(r.ageDays);
}

/** "Nov 30, 14:02 UTC" */
function utcStamp(iso: string): string | null {
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return null;
  const date = t.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = t.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

export function IdentityBlock({ r, className }: { r: TokenView; className?: string }) {
  const sameName = r.name.trim().toLowerCase() === r.symbol.trim().toLowerCase();
  const quote = r.mainPool?.quoteSymbol && r.mainPool.quoteSymbol !== "?" ? r.mainPool.quoteSymbol : null;
  const age = shownAge(r);
  const since = firstPoolDate(r);
  const twinSince = r.twin?.listedSince != null ? utcDate(r.twin.listedSince) : null;
  const lp = r.market?.launchpad ?? null;
  const bonding = lp && !lp.completed && lp.graduation != null && Number.isFinite(lp.graduation) ? Math.max(0, Math.min(100, lp.graduation)) : null;
  const graduated = lp?.completed && lp.completedAt ? utcStamp(lp.completedAt) : null;

  return (
    <div className={clsx("flex min-w-0 items-center gap-3", className)}>
      <TokenAvatar src={r.image} symbol={r.symbol} size={40} eager className="self-start max-lg:mt-0.5 lg:self-center" />
      <div className="min-w-0 flex-1">
        {/* Two-tone name (4.2): the name in ink-hi, the ticker the same size in ink-quiet. A ticker equal to the name is not repeated. */}
        <h1 className="name-2t flex min-w-0 items-baseline lg:leading-6">
          <span className="truncate">{sameName ? r.symbol : r.name}</span>
          {sameName ? null : <span className="tk shrink-0">{r.symbol}</span>}
        </h1>
        {/*
          Line 2: the main pool's pair, the short address with Copy, and the age. The pair gives way first on the
          1024-1399px desk, where the block column is 240px; the address, Copy and age always fit.
        */}
        <div className="flex h-[18px] min-w-0 items-center gap-2 text-label max-lg:mt-0.5">
          {quote ? (
            <span className="min-w-0 truncate text-ink-3 lg:max-[1399px]:hidden" title={`${r.symbol}/${quote}`}>
              {r.symbol}
              <span aria-hidden>/</span>
              <span className="sr-only"> paired with </span>
              {quote}
            </span>
          ) : null}
          <span className="shrink-0 font-mono text-ink-3" title={r.address}>
            {shortAddress(r.address, 4)}
          </span>
          {/* A 44px tap area on phones, folded into the 18px line by negative margins. */}
          <CopyButton value={r.address} className="min-h-0 shrink-0 max-lg:-mx-2 max-lg:-my-[13px] max-lg:h-11 max-lg:px-2" />
          {age ? (
            <Term
              className="shrink-0"
              tip={
                r.twin && twinSince
                  ? `${r.twin.name}'s CoinGecko price history starts ${twinSince}. Wrapped ${r.twin.name} redeems 1:1 for it.${since ? ` The oldest wrapped pool listed here opened ${since}.` : ""}`
                  : `${since ? `First pool opened ${since}.` : "Age of the token's oldest pool."}${graduated ? ` Graduated from the launchpad's bonding curve ${graduated}.` : ""}`
              }
            >
              <span className="num num-13 text-ink-2">{age}</span>
            </Term>
          ) : null}
        </div>
        {/*
          v5 restraint: a chip only for what shows nowhere else on the page (bonding progress, "Since your last look",
          a trending rank). The venue, category and graduation time live in Flow, Tokenomics and the age tooltip, so
          most tokens show no chip row at all. Every chip is neutral.
        */}
        <ChipRow className="mt-1 flex h-5 min-w-0 flex-wrap gap-1.5 empty:hidden max-lg:h-auto">
          {bonding != null ? (
            <WordChip className={CHIP}>
              <span>
                Bonding <span className="num">{Math.round(bonding)}%</span>
              </span>
              <span className="inline-flex w-10">
                <Meter value={bonding} max={100} height={4} tone="ink" />
              </span>
            </WordChip>
          ) : null}
          <SinceLastLook address={r.address} snap={snapshotOf(r)} chipClassName={CHIP} />
          {r.trendingRank ? <WordChip className={CHIP}>Trending #{r.trendingRank}</WordChip> : null}
        </ChipRow>
      </div>
    </div>
  );
}

/** A SOL amount the way prices are written, without the dollar sign: 0.0<sub>7</sub>9214 SOL. */
function SolAmount({ v }: { v: number }) {
  const parts = priceParts(v, 4);
  if (parts) {
    return (
      <span role="img" aria-label={`${v.toPrecision(4)} SOL`}>
        0.0<sub className="zsub">{parts.zeros}</sub>
        {parts.digits} SOL
      </span>
    );
  }
  const text = v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Number(v.toPrecision(4)));
  return <span>{text} SOL</span>;
}

/**
 * One identity pair (v5): the label over the value, TradingView key-stats
 * style, with an optional grey second line. No bars, rulers or tick strips:
 * the figure and its context line carry it. Every desk pair is the same box
 * with its content from the top, so the values share one baseline.
 */
type IdPairProps = {
  label: ReactNode;
  value: ReactNode;
  line2?: ReactNode;
  tone?: "warn" | "down";
  className?: string;
};

function IdPair({ label, value, line2, tone, className }: IdPairProps) {
  return (
    <dl className={clsx("m-0 grid min-w-0 content-center gap-0.5 lg:h-16 lg:content-start lg:pt-1", PHONE_PAIR, className)}>
      <dt className="text-label whitespace-nowrap text-ink-3">{label}</dt>
      <dd className={clsx("m-0 num num-17 whitespace-nowrap", tone === "warn" ? "text-warn" : tone === "down" ? "text-down" : "text-ink")}>{value}</dd>
      {line2 ? <dd className="m-0 truncate text-label text-ink-3">{line2}</dd> : null}
    </dl>
  );
}

export function IdentityPairs({ r, solPrice }: { r: TokenView; solPrice: number | null }) {
  const pairs: (IdPairProps & { key: (typeof PHONE_PRIORITY)[number] })[] = [];
  // Wrapped SOL whose SOL figures didn't load: its cap is only the wrapped supply's value, so no "% of MC" lines are built on it.
  const wrappedOnly = !!r.twin && !r.twin.coinCap;
  const mc = wrappedOnly ? null : r.marketCap;

  // Price, with the In SOL line when the SOL price is known. No 24h range: the snapshot carries no 24h high and low.
  // Wrapped SOL is 1 SOL by construction; dividing two prices read at different times would print 1.008 SOL.
  if (r.priceUsd != null && Number.isFinite(r.priceUsd) && r.marketCap != null) {
    const inSol = r.twin ? null : solPrice && solPrice > 0 ? r.priceUsd / solPrice : null;
    const line2 = r.twin ? `1 ${r.twin.name}` : inSol ? <SolAmount v={inSol} /> : undefined;
    pairs.push({ key: "price", label: "Price", value: <Price v={r.priceUsd} size={17} />, line2 });
  }

  // Liquidity, with its share of the cap as the grey second line.
  if (r.liquidityUsd > 0) {
    const unconfirmed = r.liquidityUnconfirmed;
    const share = mc && mc > 0 && !unconfirmed ? r.liquidityUsd / mc : null;
    const capWord = r.mcIsFdv ? "FDV" : r.twin ? `${r.twin.name} MC` : "MC";
    const shareText = share != null ? fmtPct(share * 100, { signed: false, digits: share < 0.1 ? 1 : 0 }) : null;
    pairs.push({
      key: "liq",
      label: (
        <Term
          tip={
            unconfirmed
              ? "The pools report this much liquidity, but almost nothing traded against it in 24 hours, so Scope can't confirm it is real."
              : `Money in the token's trading pools. Every trade swaps against it, so less liquidity means bigger price moves. The second line is its share of ${r.mcIsFdv ? "FDV" : "market cap"}.`
          }
        >
          Liquidity
        </Term>
      ),
      value: <Figure value={r.liquidityUsd} size={17} />,
      tone: unconfirmed ? "warn" : undefined,
      line2: unconfirmed ? "Unconfirmed" : shareText ? `${shareText} of ${capWord}` : undefined,
    });
  }

  // Volume 24h, with its turnover of the cap as the second line.
  if (r.volume24h != null && Number.isFinite(r.volume24h)) {
    const turnover = mc && mc > 0 ? r.volume24h / mc : null;
    pairs.push({
      key: "vol",
      label: (
        <Term
          tip={
            r.twin
              ? `Wrapped ${r.twin.name} traded across Solana DEX pools in the last 24 hours, per CoinGecko's onchain data. ${r.twin.name} trades on centralised exchanges too, so its total volume is higher.${mc ? ` The second line is this onchain volume as a share of ${r.twin.name}'s market cap.` : ""}`
              : "Dollars traded across the token's pools in the last 24 hours, per CoinGecko. The second line is that volume as a share of the cap."
          }
        >
          Volume 24h
        </Term>
      ),
      value: <Figure value={r.volume24h} size={17} />,
      line2:
        turnover != null && Number.isFinite(turnover)
          ? `${fmtPct(turnover * 100, { signed: false, digits: turnover < 0.1 ? 1 : 0 })} of ${r.mcIsFdv ? "FDV" : r.twin ? `${r.twin.name} MC` : "MC"}`
          : undefined,
    });
  }

  // Holders, per CoinGecko.
  const dist = r.info?.holders;
  if (dist?.count != null && Number.isFinite(dist.count)) {
    pairs.push({
      key: "holders",
      className: "pair-holders lg:max-[1399px]:hidden",
      label: <Term tip="Wallets holding the token, per CoinGecko.">Holders</Term>,
      value: fmtCount(dist.count),
    });
  }

  // Top 10: the same figure, basis and level as the Safety row, on the page's one ruler (D7). Never gold.
  const conc = concentrationOf(r);
  if (conc && Number.isFinite(conc.pct)) {
    const n = conc.count ?? 10;
    const level = concentrationLevel(r.risk);
    const tone = level === "danger" || level === "caution" ? "warn" : undefined;
    const notCounting = conc.excluded?.length ? `, not counting ${andList(conc.excluded)}` : "";
    const unidentified = conc.unidentifiedPct ?? 0;
    const other = unidentified > 0 ? ` Another ${fmtPct(unidentified, { signed: false, digits: unidentified < 1 ? 1 : 0 })} sits in accounts Scope couldn't identify.` : "";
    const tip =
      conc.basis === "distribution"
        ? "Share of supply in the 10 largest accounts, per CoinGecko. Pools and exchanges are included, so individual wallets likely hold less."
        : conc.basis === "chain"
          ? `Share of supply held by ${largestWallets(n)} read from Solana${notCounting}. Exchange wallets can't be told apart here.${other}`
          : `Share of supply held by ${largestWallets(n)} CoinGecko lists${notCounting}.${other}`;
    const word = conc.basis === "distribution" || n === 10 ? "Top 10" : n === 1 ? "Top wallet" : `Top ${n}`;
    const pctText = fmtPct(conc.pct, { signed: false, digits: 1 });
    pairs.push({
      key: "top10",
      className: "pair-top10 lg:max-[1399px]:hidden",
      label: (
        <Term tip={tip} align="right">
          {word}
        </Term>
      ),
      value: pctText,
      tone,
      line2: "of supply",
    });
  }

  // Age: phones only (the desktop identity line carries it). Wrapped SOL dates from SOL's CoinGecko history.
  const age = shownAge(r);
  if (age) {
    const since = r.twin?.listedSince != null ? utcDate(r.twin.listedSince) : firstPoolDate(r);
    pairs.push({ key: "age", className: "lg:hidden", label: "Age", value: age, line2: since ? `Since ${since}` : undefined });
  }

  // Phones: an even two-by-two (or one-by-two) grid of the pairs that matter most; the rest hide below 1024px.
  const present = PHONE_PRIORITY.filter((k) => pairs.some((p) => p.key === k));
  const onPhone = new Set(present.slice(0, present.length >= 4 ? 4 : present.length >= 2 ? 2 : present.length));

  // A contents wrapper keeps every pair a cell of the identity grid; whitespace separates them, not rules.
  return (
    <div className="contents">
      {pairs.map(({ key, className, ...p }) => (
        <IdPair key={key} {...p} className={clsx(className, !onPhone.has(key) && "max-lg:hidden")} />
      ))}
    </div>
  );
}
