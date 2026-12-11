import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";
import { ExternalLink, TokenAvatar } from "@/components/ui/primitives";
import { Signed, fmtCompactUsd } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { fmtPct, fmtPrice, fmtTokenAmount, fmtUsd, shortAddress } from "@/lib/format";
import { dexName } from "@/lib/analysis/catalysts";
import type { TokenReport } from "@/lib/report";
import type { OwnerKind } from "@/lib/solana/rpc";
import { PhoneMore } from "./tabs-more";
import { MORE_HIDDEN, PHONE_ROWS } from "./tabs-phone";

/**
 * Bottom-tab tables (spec 5.5, 6.3; v4.1 6.20): Top holders and Pools, as
 * `.gtable` grids in the recessed frame (v5: no row gauges or header ticks;
 * each cell states its figure).
 * Top holders is cumulative (Kraken): hovering or focusing row N lights rows
 * 1 to N and its Share cell reads "Top N: X%", summed on the server from the
 * loaded shares. Server components. The Large trades tab filters by the lens
 * window, so it lives in tabs-trades.
 *
 * An empty cell renders nothing, and a column with no data in any row is
 * left out.
 */

/**
 * A phone holder row (below 1024px): the holder over its tag, the share over a second figure. The whole row opens
 * the account on Solscan (a stretched link), so it is one tap target; tags are plain words, not chips.
 */
function PhoneHolderRow({
  rank,
  href,
  name,
  mono,
  tag,
  tagTone,
  share,
  second,
  muted,
  hidden,
}: {
  rank: number;
  href: string;
  name: string;
  mono: boolean;
  tag?: ReactNode;
  tagTone?: "warn";
  share: string;
  second?: ReactNode;
  muted?: boolean;
  hidden?: boolean;
}) {
  return (
    <div className={clsx("gt-row", hidden && MORE_HIDDEN)} role="row">
      <span role="cell" className="font-mono text-label text-ink-3">
        {two(rank)}
      </span>
      <span role="cell" className="min-w-0 text-left">
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className={clsx("block truncate after:absolute after:inset-0 after:z-[1]", mono ? "font-mono text-[14px] leading-5" : "text-[15px] leading-5", muted ? "text-ink-2" : "text-ink")}
        >
          {name}
        </a>
        {tag ? <span className={clsx("block truncate text-label", tagTone === "warn" ? "text-warn" : "text-ink-3")}>{tag}</span> : null}
      </span>
      <span role="cell">
        <span className={clsx("p", muted && "text-ink-3")}>{share}</span>
        {second ? <span className="s">{second}</span> : null}
      </span>
    </div>
  );
}

/** The plain-word tag for a holder row on phones (the desk shows chips). */
function holderWord(kind: OwnerKind | undefined, label?: string): string | null {
  if (kind === "burn") return "Burned";
  if (kind === "pool") return label ?? "Pool or program";
  if (kind === "program") return label && label !== "Program" ? label : "Pool or program";
  if (kind === "multisig") return "Multisig";
  if (kind === "contract") return "Unidentified contract";
  return null;
}

type Tone = "up" | "down" | "warn" | "ink";

function Mark({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className="wchip" data-tone={tone}>
      {children}
    </span>
  );
}

/**
 * The tag for a non-wallet owner (Holder.ownerKind and its label). Plain wallets get none.
 * Every kind but multisig is left out of the wallet figures.
 */
function OwnerTag({ kind, label }: { kind: OwnerKind | undefined; label?: string }) {
  if (kind === "burn") return <Mark>Burned</Mark>;
  // A pool or a known protocol comes with a name ("Raydium pool", "Wormhole bridge"); a bare program account is most likely a pool or vault we don't list.
  if (kind === "pool") return <Mark tone="ink">{label ?? "Pool or program"}</Mark>;
  if (kind === "program") return <Mark tone="ink">{label && label !== "Program" ? label : "Pool or program"}</Mark>;
  if (kind === "multisig")
    return (
      <Mark>
        <Term tip="A Squads vault or a token multisig, controlled through a multisig program rather than a single key. It counts as a holder." underline={false}>
          Multisig
        </Term>
      </Mark>
    );
  if (kind === "contract")
    return (
      <Mark>
        <Term
          tip="Controlled by a program Scope couldn't identify. It could be a team treasury, a vesting lock or a protocol vault, so it's left out of the wallet figures."
          underline={false}
        >
          Unidentified contract
        </Term>
      </Mark>
    );
  return null;
}

/** A price as a cap level on the header's basis ("$48M MC" or "$48M FDV"), or as a price when there is no basis. */
export function capLevel(r: Pick<TokenReport, "levelSupply" | "levelLabel">, price: number): string {
  return r.levelSupply ? `${fmtUsd(price * r.levelSupply)} ${r.levelLabel}` : fmtPrice(price);
}

const two = (n: number) => String(n).padStart(2, "0");

/** Solana's incinerator: tokens sent here are burned. */
const INCINERATOR = "1nc1nerator11111111111111111111111111111111";

/**
 * A name for a holder address from loaded data only: a pool Scope has loaded reads "Pool, Meteora", the
 * incinerator reads "Burn". Anything else has no name here (the row keeps the mono address or its own label).
 */
function knownAddress(r: TokenReport, address: string): string | null {
  if (address === INCINERATOR) return "Burn";
  const pool = r.pools.find((p) => p.address === address);
  return pool ? `Pool, ${dexName(pool.dex)}` : null;
}

/** The Share cell of a cumulative table: the row's own share, swapped for the running total while the row is hovered or focused. */
function CumShare({ own, n, total, muted }: { own: string; n: number; total: number; muted?: string }) {
  return (
    <span className={clsx("p", muted)}>
      <span className="cum-off">{own}</span>
      <span className="cum text-ink">
        <span className="font-sans text-ink-3">Top {n}: </span>
        {fmtPct(total, { signed: false, digits: 1 })}
      </span>
    </span>
  );
}

const SHARE_TIP =
  "Share of supply. Hover or focus a row to add it up with every row above it.";

export function HoldersTable({ r }: { r: TokenReport }) {
  const rows = r.holders?.rows;
  if (rows?.length) {
    const top = [...rows].sort((a, b) => a.rank - b.rank).slice(0, 10);
    const top10 = top.reduce((s, h) => s + h.pct, 0);
    // Exchange share from labelled rows only.
    const exchange = top.filter((h) => h.kind === "exchange").reduce((s, h) => s + h.pct, 0);
    const shown = [...rows].sort((a, b) => a.rank - b.rank);
    const max = Math.max(...rows.map((x) => x.pct), 0.0001);
    const hasValue = rows.some((h) => h.valueUsd != null);
    const hasCost = rows.some((h) => h.costKnown && h.avgBuyUsd);
    const hasPnl = rows.some((h) => h.costKnown && h.unrealizedUsd != null);
    const cols = ["48px", "minmax(180px,1.8fr)", "minmax(120px,0.9fr)", hasValue && "minmax(80px,0.8fr)", hasCost && "minmax(112px,1fr)", hasPnl && "minmax(120px,1fr)"]
      .filter(Boolean)
      .join(" ");
    const cumulative = shown.reduce<number[]>((acc, h) => [...acc, (acc[acc.length - 1] ?? 0) + h.pct], []);
    return (
      <div>
        <p className="px-4 pt-3 pb-2 text-cell text-ink">
          Top 10 accounts own <span className="num">{fmtPct(top10, { signed: false, digits: 1 })}</span>
          {exchange > 0 ? (
            <span className="text-ink-3">
              {" "}
              <span className="num">{fmtPct((exchange / top10) * 100, { signed: false, digits: 1 })}</span> of it in exchange wallets
            </span>
          ) : null}
        </p>
        <div className="max-lg:hidden">
          <div className="gtable cumulative compact" style={{ "--cols": cols } as CSSProperties} role="table" aria-label="Top holders">
            <div className="gt-head" role="row">
              <span role="columnheader">#</span>
              <span role="columnheader" className="tl text-left">
                Holder
              </span>
              <span role="columnheader">
                <Term tip={SHARE_TIP} align="right">
                  Share
                </Term>
              </span>
              {hasValue ? <span role="columnheader">Value</span> : null}
              {hasCost ? <span role="columnheader">Avg buy</span> : null}
              {hasPnl ? <span role="columnheader">Unrealized</span> : null}
            </div>
            {shown.map((h, i) => {
              const counted = h.kind === "wallet" || h.kind === "multisig";
              const muted = counted ? undefined : "text-ink-3";
              const known = h.label ? null : knownAddress(r, h.address);
              const named = (h.kind !== "exchange" && h.label) || known;
              return (
                <div key={h.address} className="gt-row" role="row" style={{ "--p": h.pct / max } as CSSProperties}>
                  <span role="cell" className="idx">
                    {two(h.rank)}
                  </span>
                  <span role="cell" className="flex min-w-0 items-center gap-2 text-left">
                    <ExternalLink
                      href={`https://solscan.io/account/${h.address}`}
                      className={clsx("min-w-0 truncate", named ? "text-cell" : "font-mono text-label")}
                      arrow={false}
                    >
                      {named || shortAddress(h.address)}
                    </ExternalLink>
                    {h.address === r.info?.developerAddress ? <Mark tone="warn">Developer</Mark> : null}
                    {h.kind === "exchange" ? (
                      <Mark>{h.label ?? "Exchange"}</Mark>
                    ) : h.ownerKind && h.ownerKind !== "wallet" ? (
                      <OwnerTag kind={h.ownerKind} label={h.ownerLabel} />
                    ) : h.kind === "multisig" ? (
                      <OwnerTag kind="multisig" />
                    ) : h.kind === "program" ? (
                      <Mark tone="ink">Pool or program</Mark>
                    ) : null}
                  </span>
                  <span role="cell" className="whitespace-nowrap">
                    <CumShare own={fmtPct(h.pct, { signed: false, digits: 2 })} n={i + 1} total={cumulative[i]} muted={muted} />
                  </span>
                  {hasValue ? (
                    <span role="cell" className="dim">
                      <span className={clsx("p", muted)}>{h.valueUsd != null ? fmtCompactUsd(h.valueUsd) : null}</span>
                    </span>
                  ) : null}
                  {hasCost ? (
                    <span role="cell" className="dim">
                      {h.costKnown && h.avgBuyUsd ? <span className={clsx("p", muted)}>{capLevel(r, h.avgBuyUsd)}</span> : <span className="s">Unknown</span>}
                    </span>
                  ) : null}
                  {hasPnl ? (
                    <span role="cell">
                      {h.costKnown && h.unrealizedUsd != null ? (
                        <span className="p">
                          <Signed value={h.unrealizedUsd} kind="compact" />
                          {h.unrealizedPct != null ? (
                            <>
                              {" "}
                              <Signed value={h.unrealizedPct} digits={0} colored={false} className="text-ink-3" />
                            </>
                          ) : null}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        {/* Phones: two-line rows (holder over its tag or unrealized result, share over value held), first five, then "Show all". */}
        <PhoneMore total={shown.length} cap={PHONE_ROWS}>
          <div className="gtable lg:hidden" style={{ "--cols": "44px minmax(0,1fr) auto", "--rule-x": "16px" } as CSSProperties} role="table" aria-label="Top holders">
            <div className="gt-head" role="row">
              <span role="columnheader">#</span>
              <span role="columnheader" className="text-left">
                Holder
              </span>
              <span role="columnheader">{hasValue ? "Share, value" : "Share"}</span>
            </div>
            {shown.map((h, i) => {
              const counted = h.kind === "wallet" || h.kind === "multisig";
              const known = h.label ? null : knownAddress(r, h.address);
              const named = (h.kind !== "exchange" && h.label) || known;
              const dev = h.address === r.info?.developerAddress;
              const tag = dev
                ? "Developer"
                : h.kind === "exchange"
                  ? (h.label ?? "Exchange")
                  : h.ownerKind && h.ownerKind !== "wallet"
                    ? holderWord(h.ownerKind, h.ownerLabel)
                    : h.kind === "multisig"
                      ? "Multisig"
                      : h.kind === "program"
                        ? "Pool or program"
                        : null;
              const pnl =
                h.costKnown && h.unrealizedUsd != null ? (
                  <span className="num">
                    <Signed value={h.unrealizedUsd} kind="compact" /> <span className="font-sans text-ink-3">unrealized</span>
                  </span>
                ) : null;
              return (
                <PhoneHolderRow
                  key={h.address}
                  rank={h.rank}
                  href={`https://solscan.io/account/${h.address}`}
                  name={named || shortAddress(h.address)}
                  mono={!named}
                  tag={tag ?? pnl}
                  tagTone={dev ? "warn" : undefined}
                  share={fmtPct(h.pct, { signed: false, digits: 2 })}
                  second={h.valueUsd != null ? fmtCompactUsd(h.valueUsd) : undefined}
                  muted={!counted}
                  hidden={i >= PHONE_ROWS}
                />
              );
            })}
          </div>
        </PhoneMore>
        <p className="px-4 py-3 text-label text-ink-3">
          The {rows.length} largest holders CoinGecko lists. Entry prices come from each wallet&apos;s DEX buys; tokens received by transfer have no entry price. Pools,
          programs and exchanges are greyed out and left out of the wallet figures.
        </p>
      </div>
    );
  }

  const rpc = r.rpcHolders;
  const supply = r.supply;
  if (rpc?.length && supply) {
    const top10 = rpc.slice(0, 10).reduce((s, h) => s + h.amount, 0);
    const max = Math.max(...rpc.map((h) => h.amount), 1);
    const cumulative = rpc.reduce<number[]>((acc, h) => [...acc, (acc[acc.length - 1] ?? 0) + (h.amount / supply) * 100], []);
    return (
      <div>
        <p className="px-4 pt-3 pb-2 text-cell text-ink">
          Top 10 accounts own <span className="num">{fmtPct((top10 / supply) * 100, { signed: false, digits: 1 })}</span>
        </p>
        <div className="max-lg:hidden">
          <div
            className="gtable cumulative compact"
            style={{ "--cols": "48px minmax(200px,2fr) minmax(96px,1fr) minmax(120px,0.9fr)" } as CSSProperties}
            role="table"
            aria-label="Largest token accounts"
          >
            <div className="gt-head" role="row">
              <span role="columnheader">#</span>
              <span role="columnheader" className="tl text-left">
                Owner
              </span>
              <span role="columnheader">Tokens</span>
              <span role="columnheader">
                <Term tip={SHARE_TIP} align="right">
                  Share
                </Term>
              </span>
            </div>
            {rpc.map((h, i) => {
              const muted = h.isProgramOwned ? "text-ink-3" : undefined;
              const pct = (h.amount / supply) * 100;
              const known = knownAddress(r, h.owner);
              return (
                <div key={h.tokenAccount} className="gt-row" role="row" style={{ "--p": h.amount / max } as CSSProperties}>
                  <span role="cell" className="idx">
                    {two(i + 1)}
                  </span>
                  <span role="cell" className="flex min-w-0 items-center gap-2 text-left">
                    <ExternalLink href={`https://solscan.io/account/${h.owner}`} className={clsx("min-w-0 truncate", known ? "text-cell" : "font-mono text-label")} arrow={false}>
                      {known ?? shortAddress(h.owner)}
                    </ExternalLink>
                    {h.ownerKind ? <OwnerTag kind={h.ownerKind} label={h.label} /> : h.isProgramOwned ? <Mark tone="ink">Pool or program</Mark> : null}
                  </span>
                  <span role="cell" className="dim">
                    <span className={clsx("p", muted)}>{fmtTokenAmount(h.amount)}</span>
                  </span>
                  <span role="cell" className="whitespace-nowrap">
                    <CumShare own={fmtPct(pct, { signed: false, digits: 2 })} n={i + 1} total={cumulative[i]} muted={muted} />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {/* Phones: two-line rows (owner over its tag, share over tokens held), first five, then "Show all". */}
        <PhoneMore total={rpc.length} cap={PHONE_ROWS}>
          <div className="gtable lg:hidden" style={{ "--cols": "44px minmax(0,1fr) auto" } as CSSProperties} role="table" aria-label="Largest token accounts">
            <div className="gt-head" role="row">
              <span role="columnheader">#</span>
              <span role="columnheader" className="text-left">
                Owner
              </span>
              <span role="columnheader">Share, tokens</span>
            </div>
            {rpc.map((h, i) => {
              const known = knownAddress(r, h.owner);
              return (
                <PhoneHolderRow
                  key={h.tokenAccount}
                  rank={i + 1}
                  href={`https://solscan.io/account/${h.owner}`}
                  name={known ?? shortAddress(h.owner)}
                  mono={!known}
                  tag={h.ownerKind ? holderWord(h.ownerKind, h.label) : h.isProgramOwned ? "Pool or program" : null}
                  share={fmtPct((h.amount / supply) * 100, { signed: false, digits: 2 })}
                  second={fmtTokenAmount(h.amount)}
                  muted={h.isProgramOwned}
                  hidden={i >= PHONE_ROWS}
                />
              );
            })}
          </div>
        </PhoneMore>
        <p className="px-4 py-3 text-label text-ink-3">
          The 20 largest token accounts, read directly from Solana. Pools, programs, burned tokens and unidentified contracts are greyed out and left out of wallet
          concentration; multisig vaults count as holders.
        </p>
      </div>
    );
  }
  return null;
}

/** True when the Top holders tab has rows to show. */
export function hasHolderRows(r: TokenReport): boolean {
  return !!(r.holders?.rows.length || (r.rpcHolders?.length && r.supply));
}

/** "Dec 1, 2023" (UTC), or null. */
function poolDate(iso: string | null | undefined): string | null {
  const t = iso ? new Date(iso) : null;
  return t && Number.isFinite(t.getTime()) ? t.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null;
}

/** The pair name without GeckoTerminal's fee suffix ("BONK / SOL 0.25%"). */
const pairName = (name: string) => name.replace(/\s+\d+(\.\d+)?%$/, "");

/** CoinGecko's logos for the usual quote tokens; any other pair side shows its monogram. */
const QUOTE_ICON: Record<string, string> = {
  SOL: "https://coin-images.coingecko.com/coins/images/4128/large/solana.png",
  WSOL: "https://coin-images.coingecko.com/coins/images/4128/large/solana.png",
  USDC: "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png",
  USDT: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png",
};

/** Both sides' icons in the pair's own order ("BONK / SOL": BONK, then SOL), overlapped by a few pixels. */
function PairIcons({ r, p, size = 20 }: { r: TokenReport; p: TokenReport["pools"][number]; size?: number }) {
  const other = p.quoteSymbol && p.quoteSymbol !== "?" ? p.quoteSymbol : "";
  const token = <TokenAvatar key="t" src={r.image} symbol={r.symbol} size={size} />;
  const quote = <TokenAvatar key="q" src={QUOTE_ICON[other.toUpperCase()] ?? null} symbol={other || "?"} size={size} />;
  return (
    <span className="inline-flex shrink-0 items-center [&>*+*]:-ml-1.5" aria-hidden>
      {p.baseIsToken ? [token, quote] : [quote, token]}
    </span>
  );
}

export function PoolsTable({ r }: { r: TokenReport }) {
  const pools = [...r.pools].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
  if (!pools.length) return null;
  const listed = pools.reduce((s, p) => s + (p.reserveUsd && p.reserveUsd > 0 ? p.reserveUsd : 0), 0);
  // Share of the token's liquidity, the identity bar's figure, when that figure is CoinGecko's all-pool total and
  // covers every listed pool. Otherwise (a summed or unconfirmed figure) it is a share of the pools listed here.
  const ofToken = r.liquidityPools == null && !r.liquidityUnconfirmed && r.liquidityUsd > 0 && r.liquidityUsd >= listed;
  const total = ofToken ? r.liquidityUsd : listed;
  const ofListed = !ofToken && r.poolsTruncated;
  const hasLocked = pools.some((p) => p.lockedLiquidityPct != null);
  const hasCreated = pools.some((p) => p.createdAt);
  const cols = [
    "minmax(104px,1fr)",
    "minmax(184px,1.6fr)",
    "minmax(80px,0.8fr)",
    "minmax(84px,0.8fr)",
    total > 0 && "minmax(104px,1fr)",
    hasLocked && "minmax(80px,0.6fr)",
    hasCreated && "minmax(104px,0.8fr)",
  ]
    .filter(Boolean)
    .join(" ");
  const shareTip = ofToken
    ? `Each pool's part of ${r.symbol}'s ${fmtCompactUsd(r.liquidityUsd)} of liquidity, CoinGecko's total across all its pools.`
    : ofListed
      ? `Each pool's part of the ${fmtCompactUsd(listed)} held by the ${pools.length} pools listed here. More pools exist, so it overstates each pool's share of all ${r.symbol} liquidity.`
      : `Each pool's part of the ${fmtCompactUsd(listed)} held by the pools listed here.`;
  const shareOf = (p: (typeof pools)[number]) => (total > 0 && p.reserveUsd && p.reserveUsd > 0 ? p.reserveUsd / total : 0);

  return (
    <div>
      {/* Desk: every column, the pane scrolls. */}
      <div className="gtable compact max-lg:hidden" style={{ "--cols": cols } as CSSProperties} role="table" aria-label="Pools">
        <div className="gt-head" role="row">
          <span role="columnheader">DEX</span>
          <span role="columnheader" className="tl text-left">
            Pair
          </span>
          <span role="columnheader">Liquidity</span>
          <span role="columnheader">Volume 24h</span>
          {total > 0 ? (
            <span role="columnheader">
              <Term tip={shareTip} align="right">
                {ofListed ? "Share of listed" : "Share"}
              </Term>
            </span>
          ) : null}
          {hasLocked ? <span role="columnheader">LP locked</span> : null}
          {hasCreated ? <span role="columnheader">Created</span> : null}
        </div>
        {pools.map((p) => {
          const share = shareOf(p);
          const main = p.address === r.mainPool?.address;
          return (
            <div key={p.address} className="gt-row" role="row" aria-current={main ? "true" : undefined} style={share > 0 ? ({ "--p": share } as CSSProperties) : undefined}>
              <span role="cell" className="truncate text-cell text-ink">
                {dexName(p.dex)}
              </span>
              <span role="cell" className="flex min-w-0 items-center gap-2 text-left text-cell">
                <PairIcons r={r} p={p} />
                <span className="min-w-0 truncate">
                  <ExternalLink href={`https://www.geckoterminal.com/solana/pools/${p.address}`}>{pairName(p.name)}</ExternalLink>
                  {main ? <span className="ml-2 text-label text-ink-3">Main</span> : null}
                </span>
              </span>
              <span role="cell">
                <span className="p">{p.reserveUsd != null ? fmtCompactUsd(p.reserveUsd) : null}</span>
              </span>
              <span role="cell" className="dim">
                <span className="p">{p.volume.h24 != null ? fmtCompactUsd(p.volume.h24) : null}</span>
              </span>
              {total > 0 ? (
                <span role="cell">
                  {/* The row's gauge draws this share; the cell states it. */}
                  {share > 0 ? <span className="p text-ink-2">{fmtPct(share * 100, { signed: false, digits: share < 0.1 ? 1 : 0 })}</span> : null}
                </span>
              ) : null}
              {hasLocked ? (
                <span role="cell" className="dim">
                  <span className="p">{p.lockedLiquidityPct != null ? fmtPct(p.lockedLiquidityPct, { signed: false, digits: 0 }) : null}</span>
                </span>
              ) : null}
              {hasCreated ? (
                <span role="cell" className="dim">
                  <span className="p">{poolDate(p.createdAt)}</span>
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Phones: two-line rows (pair over DEX, liquidity over 24h volume), the first five, then "Show all". */}
      <PhoneMore total={pools.length} cap={PHONE_ROWS} complete={!r.poolsTruncated}>
        <div className="gtable lg:hidden" style={{ "--cols": "minmax(0,1fr) auto" } as CSSProperties} role="table" aria-label="Pools">
          <div className="gt-head" role="row">
            <span role="columnheader">Pool</span>
            <span role="columnheader">Liquidity</span>
          </div>
          {pools.map((p, i) => {
            const main = p.address === r.mainPool?.address;
            const share = shareOf(p);
            return (
              <div
                key={p.address}
                className={clsx("gt-row", i >= PHONE_ROWS && MORE_HIDDEN)}
                role="row"
                aria-current={main ? "true" : undefined}
                style={share > 0 ? ({ "--p": share } as CSSProperties) : undefined}
              >
                <span role="cell" className="flex min-w-0 items-center gap-3">
                  <PairIcons r={r} p={p} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] leading-5">
                      {/* The whole row opens the pool (a stretched link): one 52px tap target. */}
                      <ExternalLink href={`https://www.geckoterminal.com/solana/pools/${p.address}`} className="after:absolute after:inset-0 after:z-[1]">
                        {pairName(p.name)}
                      </ExternalLink>
                    </span>
                    <span className="block truncate text-label text-ink-3">
                      {dexName(p.dex)}
                      {main ? <span className="ml-2 text-ink-2">Main pool</span> : null}
                    </span>
                  </span>
                </span>
                <span role="cell">
                  <span className="p">{p.reserveUsd != null ? fmtCompactUsd(p.reserveUsd) : null}</span>
                  {p.volume.h24 != null ? (
                    <span className="s">
                      {fmtCompactUsd(p.volume.h24)} <span className="font-sans">24h volume</span>
                    </span>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
      </PhoneMore>

      <p className="px-4 py-3 text-label text-ink-3">
        {r.poolsTruncated ? `The ${pools.length} largest pools GeckoTerminal lists; more exist.` : `Every pool GeckoTerminal lists for ${r.symbol}.`}
        <span className="max-lg:hidden">
          {ofToken
            ? ` Share is each pool's part of ${r.symbol}'s ${fmtCompactUsd(r.liquidityUsd)} of liquidity, CoinGecko's total across all its pools.`
            : ofListed
              ? " Share of listed is each pool's part of the liquidity in these pools only."
              : " Share is each pool's part of the liquidity listed here."}
        </span>
      </p>
    </div>
  );
}
