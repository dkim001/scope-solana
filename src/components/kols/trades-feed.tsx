"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Segmented, TokenAvatar } from "@/components/ui/primitives";
import { KolLink, KolMark, QuietButton, TokenCell, fmtAgo, fmtUtc, usd } from "./parts";
import { useNow } from "./use-now";
import type { KolRef, TokenMap, TradeRow } from "./types";

const PAGE = 20;
type Side = "all" | "buy" | "sell";
type Size = "50" | "1000";

/* Time | KOL | Side | Token | Amount | Market cap, from 768px up. Phones read each trade as a sentence. */
const GRID = "grid items-center gap-x-6 grid-cols-[88px_minmax(0,0.8fr)_64px_minmax(0,1.6fr)_96px_104px]";
/** The segmented filters at 44px on phones, each option the full height of the track. */
const SEG = "max-md:h-11 max-md:p-0";

/** Recent KOL trades, newest first, with side and size filters. */
export function TradesFeed({ rows, kols, tokens, asOf }: { rows: TradeRow[]; kols: KolRef[]; tokens: TokenMap; asOf: number }) {
  const now = useNow(asOf);
  const [side, setSide] = useState<Side>("all");
  const [size, setSize] = useState<Size>("50");
  const [limit, setLimit] = useState(PAGE);
  const min = Number(size);
  const list = rows.filter((r) => (side === "all" || r.side === side) && r.usd >= min && tokens[r.mint]);
  const shown = list.slice(0, limit);

  return (
    <div>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Segmented<Side>
          label="Side"
          className={SEG}
          options={[
            { value: "all", label: "All" },
            { value: "buy", label: "Buys" },
            { value: "sell", label: "Sells" },
          ]}
          value={side}
          onChange={(v) => {
            setSide(v);
            setLimit(PAGE);
          }}
        />
        <Segmented<Size>
          label="Minimum size"
          className={SEG}
          options={[
            { value: "50", label: "$50+" },
            { value: "1000", label: "$1K+" },
          ]}
          value={size}
          onChange={(v) => {
            setSize(v);
            setLimit(PAGE);
          }}
        />
      </div>

      {shown.length === 0 ? (
        <p className="mt-8 text-body text-ink-3">No tracked wallet made a trade like that in the window.</p>
      ) : (
        <>
          {/* 768px and up: columns */}
          <div role="table" aria-label="Recent trades by tracked KOL wallets" className="mt-4 max-md:hidden">
            <div role="rowgroup">
              <div role="row" className={clsx(GRID, "h-11 shadow-[inset_0_-1px_0_var(--color-line)] text-label font-medium text-ink-3")}>
                <span role="columnheader">Time</span>
                <span role="columnheader">KOL</span>
                <span role="columnheader">Side</span>
                <span role="columnheader">Token</span>
                <span role="columnheader" className="text-right">
                  Amount
                </span>
                <span role="columnheader" className="text-right">
                  Market cap
                </span>
              </div>
            </div>
            <div role="rowgroup" className="pt-2">
              {shown.map((r) => {
                const tok = tokens[r.mint];
                return (
                  <div key={r.id} role="row" className={clsx(GRID, "-mx-3 h-[56px] rounded-xl px-3 transition-colors hover:bg-[var(--ov-1)]")}>
                    <span role="cell" className="text-cell text-ink-3" title={fmtUtc(r.t)}>
                      {fmtAgo(now, r.t)}
                    </span>
                    <span role="cell" className="flex min-w-0 items-center gap-2.5 text-body">
                      <KolMark kol={kols[r.k]} size={24} />
                      <KolLink kol={kols[r.k]} />
                    </span>
                    <span role="cell" className={clsx("text-body", r.side === "buy" ? "text-up-mute" : "text-down-mute")}>
                      {r.side === "buy" ? "Bought" : "Sold"}
                    </span>
                    <span role="cell" className="min-w-0 text-body">
                      <TokenCell token={tok} size={24} />
                    </span>
                    <span role="cell" className="num text-right text-body text-ink">
                      {usd(r.usd)}
                    </span>
                    <span role="cell" className="num text-right text-body text-ink-2">
                      {tok.capUsd != null && tok.capIsFdv ? (
                        <span className="mr-1.5 text-label text-ink-3" title="Fully diluted value: CoinGecko has no reliable market cap for this token">
                          FDV
                        </span>
                      ) : null}
                      {tok.capUsd != null ? usd(tok.capUsd) : <span className="sr-only">Not known</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Phones: one sentence per trade; the whole row opens the token. */}
          <ul className="mt-4 md:hidden" aria-label="Recent trades by tracked KOL wallets">
            {shown.map((r) => {
              const tok = tokens[r.mint];
              const kol = kols[r.k];
              return (
                <li key={r.id}>
                  <Link
                    href={`/t/${tok.mint}`}
                    className="-mx-3 grid min-h-16 grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-2 transition-colors active:bg-[var(--ov-1)]"
                  >
                    <TokenAvatar src={tok.image} symbol={tok.symbol} size={32} />
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-1.5 text-body text-ink">
                        <KolMark kol={kol} size={20} />
                        <span className="min-w-0 truncate">
                          <span className="font-medium">{kol.name}</span>{" "}
                          <span className={r.side === "buy" ? "text-up-mute" : "text-down-mute"}>{r.side === "buy" ? "bought" : "sold"}</span>{" "}
                          <span className="font-semibold">{tok.symbol}</span>
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-cell text-ink-3">
                        {fmtAgo(now, r.t)}
                        {tok.capUsd != null ? (tok.capIsFdv ? `, FDV ${usd(tok.capUsd)}` : `, ${usd(tok.capUsd)} cap`) : ""}
                      </span>
                    </span>
                    <span className="num text-right text-body text-ink">{usd(r.usd)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {list.length > PAGE ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          {limit < list.length ? <QuietButton onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - limit)} more</QuietButton> : null}
          {limit > PAGE ? <QuietButton onClick={() => setLimit(PAGE)}>Show fewer</QuietButton> : null}
          <span className="text-cell text-ink-3">
            <span className="num">{Math.min(limit, list.length)}</span> of <span className="num">{list.length}</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
