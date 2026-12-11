"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { KolStack, QuietButton, TokenCell, namesLine, usd } from "./parts";
import type { BuyingRow, KolRef, TokenMap } from "./types";

const PAGE = 12;

/* Token | Bought by | Bought | Sold | Market cap | Liquidity | Signal, from 768px up. Phones get two-line cards instead. */
const GRID =
  "grid items-center gap-x-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_88px_88px_96px] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.4fr)_96px_96px_104px_104px_128px]";

/**
 * "What KOLs are buying": one line per token, most buyers first. Tokens with
 * thin liquidity or strong rug signals are hidden by default, with the count
 * on the toggle.
 */
export function BuyingTable({
  rows,
  kols,
  tokens,
  thinUsd,
  total,
}: {
  rows: BuyingRow[];
  kols: KolRef[];
  tokens: TokenMap;
  thinUsd: number;
  /** Tokens with two or more buyers in all (rows hold only the screened ones with the most buyers) */
  total: number;
}) {
  const [showHidden, setShowHidden] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const hiddenCount = rows.filter((r) => r.hidden).length;
  const visible = showHidden ? rows : rows.filter((r) => !r.hidden);
  const shown = visible.slice(0, limit);
  const names = (ids: number[]) => ids.map((i) => kols[i]);

  return (
    <div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-[80ch] text-cell text-ink-3" title={`${total.toLocaleString("en-US")} tokens had two or more KOL buyers; the ${rows.length} with the most buyers were screened. Signals are heuristics, not verdicts.`}>
          {hiddenCount > 0 ? (
            <>
              <span className="num text-ink-2">{hiddenCount}</span> of <span className="num text-ink-2">{rows.length}</span> hidden for under {usd(thinUsd)} of liquidity or strong rug signals.
            </>
          ) : (
            <>None of the <span className="num text-ink-2">{rows.length}</span> has under {usd(thinUsd)} of liquidity or strong rug signals.</>
          )}
        </p>
        {hiddenCount > 0 ? (
          <QuietButton
            pressed={showHidden}
            onClick={() => {
              setShowHidden((v) => !v);
              setLimit(PAGE);
            }}
          >
            {showHidden ? `Hide the ${hiddenCount}` : `Show ${hiddenCount} hidden`}
          </QuietButton>
        ) : null}
      </div>

      <div role="table" aria-label="Tokens bought by two or more tracked KOL wallets in the last 24 hours" className="mt-4 max-md:hidden">
        <div role="rowgroup">
          <div role="row" className={clsx(GRID, "h-11 shadow-[inset_0_-1px_0_var(--color-line)] text-label font-medium text-ink-3")}>
            <span role="columnheader">Token</span>
            <span role="columnheader">Bought by</span>
            <span role="columnheader" className="text-right">
              Bought
            </span>
            <span role="columnheader" className="text-right">
              Sold
            </span>
            <span role="columnheader" className="text-right max-lg:hidden">
              Market cap
            </span>
            <span role="columnheader" className="text-right">
              Liquidity
            </span>
            <span role="columnheader" className="max-lg:hidden">
              <span className="sr-only">Signal</span>
            </span>
          </div>
        </div>
        <div role="rowgroup" className="pt-2">
          {shown.map((r) => {
            const t = tokens[r.mint];
            const buyers = names(r.buyers);
            const sellers = names(r.sellers);
            return (
              <div key={r.mint} role="row" className={clsx(GRID, "-mx-3 h-[60px] rounded-xl px-3 transition-colors hover:bg-[var(--ov-1)]")}>
                <span role="cell" className="min-w-0">
                  {t ? <TokenCell token={t} /> : null}
                </span>
                <span role="cell" className="flex min-w-0 items-center gap-3" title={buyers.map((k) => k.name).join(", ")}>
                  <KolStack kols={buyers} max={3} size={24} />
                  <span className="num text-body text-ink-hi">{buyers.length}</span>
                  <span className="truncate text-cell text-ink-2">{namesLine(buyers, 2)}</span>
                </span>
                <span role="cell" className="num text-right text-body text-ink">
                  {usd(r.boughtUsd)}
                </span>
                <span
                  role="cell"
                  className="num text-right text-body text-ink-2"
                  title={sellers.length ? `Sold by ${sellers.length}: ${namesLine(sellers, 6)}` : "No tracked wallet sold it"}
                >
                  {r.soldUsd > 0 ? usd(r.soldUsd) : <span className="text-ink-3">$0</span>}
                </span>
                <span role="cell" className="num text-right text-body text-ink-2 max-lg:hidden">
                  {t?.capUsd != null && t.capIsFdv ? (
                    <span className="mr-1.5 text-label text-ink-3" title="Fully diluted value: CoinGecko has no reliable market cap for this token">
                      FDV
                    </span>
                  ) : null}
                  {t?.capUsd != null ? usd(t.capUsd) : <span className="sr-only">Not known</span>}
                </span>
                <span role="cell" className="num text-right text-body text-ink-2">
                  {r.liquidityUsd != null ? usd(r.liquidityUsd) : <span className="sr-only">Not known</span>}
                </span>
                <span role="cell" className="min-w-0 max-lg:hidden">
                  {r.signal ? (
                    <span className="wchip max-w-full truncate" title={r.signal.detail}>
                      {r.signal.label}
                    </span>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Phones: one two-line card per token, the whole card opening the token. */}
      <div className="mt-6 md:hidden">
        <p aria-hidden="true" className="flex justify-between pb-2 text-label font-medium text-ink-3">
          <span>Token and KOL buyers</span>
          <span>Bought, sold</span>
        </p>
        <ul aria-label="Tokens bought by two or more tracked KOL wallets in the last 24 hours">
          {shown.map((r) => (
            <BuyingCard key={r.mint} r={r} kols={kols} tokens={tokens} />
          ))}
        </ul>
      </div>

      {visible.length > PAGE ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {limit < visible.length ? (
            <QuietButton onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, visible.length - limit)} more</QuietButton>
          ) : null}
          {limit > PAGE ? <QuietButton onClick={() => setLimit(PAGE)}>Show fewer</QuietButton> : null}
          <span className="text-cell text-ink-3">
            <span className="num">{Math.min(limit, visible.length)}</span> of <span className="num">{visible.length}</span> listed
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A token on phones: logo, symbol and name over the buyers' faces and count
 * (and the screening signal when it has one), with Bought over Sold on the
 * right. Cap and liquidity live on the token page.
 */
function BuyingCard({ r, kols, tokens }: { r: BuyingRow; kols: KolRef[]; tokens: TokenMap }) {
  const t = tokens[r.mint];
  if (!t) return null;
  const buyers = r.buyers.map((i) => kols[i]);
  const showName = t.name && t.name !== t.symbol;
  return (
    <li>
      <Link
        href={`/t/${r.mint}`}
        className="-mx-3 grid min-h-[72px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-2.5 transition-colors active:bg-[var(--ov-1)]"
      >
        <TokenAvatar src={t.image} symbol={t.symbol} size={36} />
        <span className="min-w-0">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="shrink-0 truncate text-body font-semibold text-ink">{t.symbol}</span>
            {showName ? <span className="truncate text-cell text-ink-3">{t.name}</span> : null}
          </span>
          <span className="mt-1 flex min-w-0 items-center gap-2 text-cell">
            <KolStack kols={buyers} max={3} size={20} />
            <span className="num shrink-0 text-ink-2">
              {buyers.length} {buyers.length === 1 ? "buyer" : "buyers"}
            </span>
            {r.signal ? <span className="truncate text-ink-3">{r.signal.label}</span> : null}
          </span>
        </span>
        <span className="text-right">
          <span className="num block text-body text-ink">{usd(r.boughtUsd)}</span>
          <span className="num mt-1 block text-cell text-ink-3">{r.soldUsd > 0 ? `${usd(r.soldUsd)} sold` : "None sold"}</span>
        </span>
      </Link>
    </li>
  );
}
