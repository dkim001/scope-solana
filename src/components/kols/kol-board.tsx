"use client";

import clsx from "clsx";
import Link from "next/link";
import { Fragment, useState } from "react";
import { TokenAvatar } from "@/components/ui/primitives";
import { KolLink, KolMark, TokenCell, fmtAgo, fmtUtc, usd } from "./parts";
import { useNow } from "./use-now";
import type { BoardRow, KolRef, TokenMap } from "./types";

const PAGE = 15;

type SortKey = "volume" | "trades" | "bought" | "sold" | "last";

/*
 * KOL | Wallet | Swaps | Bought | Sold | Last swap | chevron. The KOL column
 * takes the slack so the figures sit together on the right. Tablets drop
 * Wallet and Sold; phones keep KOL and Bought as two-line cells (swaps and
 * the last swap under the name, Sold under Bought) and a 44px chevron that
 * reaches into the row's padding.
 */
const GRID =
  "grid items-center gap-x-6 grid-cols-[minmax(0,1fr)_auto_32px] max-md:gap-x-3 md:grid-cols-[minmax(0,1fr)_72px_112px_112px_24px] lg:grid-cols-[minmax(0,1fr)_136px_80px_112px_112px_112px_24px]";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const VALUE: Record<Exclude<SortKey, "volume">, (r: BoardRow) => number> = {
  trades: (r) => r.trades,
  bought: (r) => r.boughtUsd,
  sold: (r) => r.soldUsd,
  last: (r) => r.lastTime,
};

/**
 * Tracked KOLs that traded in the window, ranked by USD traded. Headers sort;
 * clicking a row (or its chevron) opens the KOL's latest trades under it.
 */
export function KolBoard({ rows, kols, tokens, asOf }: { rows: BoardRow[]; kols: KolRef[]; tokens: TokenMap; asOf: number }) {
  const now = useNow(asOf);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "volume", dir: -1 });
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);

  const sorted = [...rows].sort((a, b) => {
    const d = sort.key === "volume" ? a.boughtUsd + a.soldUsd - (b.boughtUsd + b.soldUsd) : VALUE[sort.key](a) - VALUE[sort.key](b);
    return d * sort.dir;
  });
  const shown = all ? sorted : sorted.slice(0, PAGE);

  const head = (key: Exclude<SortKey, "volume">, label: string, className?: string) => {
    const on = sort.key === key;
    return (
      <span role="columnheader" aria-sort={on ? (sort.dir === -1 ? "descending" : "ascending") : "none"} className={clsx("text-right", className)}>
        <button
          type="button"
          onClick={() => setSort((s) => (s.key === key ? { key, dir: s.dir === -1 ? 1 : -1 } : { key, dir: -1 }))}
          className={clsx(
            "inline-flex min-h-11 items-center gap-1 rounded-md transition-colors hover:text-ink-2 focus-visible:shadow-[var(--ring-focus)]",
            on && "text-ink-hi",
          )}
        >
          <span aria-hidden="true" className={clsx("font-mono", !on && "invisible")}>
            {sort.dir === -1 ? "↓" : "↑"}
          </span>
          {label}
        </button>
      </span>
    );
  };

  return (
    <>
      <div role="table" aria-label="Tracked KOL wallets that traded in the last 24 hours" className="mt-8">
        <div role="rowgroup">
          <div role="row" className={clsx(GRID, "h-11 shadow-[inset_0_-1px_0_var(--color-line)] text-label font-medium text-ink-3")}>
            <span role="columnheader">KOL</span>
            <span role="columnheader" className="max-lg:hidden">
              Wallet
            </span>
            {head("trades", "Swaps", "max-md:hidden")}
            {head("bought", "Bought")}
            {head("sold", "Sold", "max-lg:hidden")}
            {head("last", "Last swap", "max-md:hidden")}
            <span role="columnheader">
              <span className="sr-only">Recent trades</span>
            </span>
          </div>
        </div>
        <div role="rowgroup" className="pt-2">
          {shown.map((r) => {
            const kol = kols[r.k];
            const isOpen = open === r.k;
            const panel = `kol-recent-${r.k}`;
            return (
              <Fragment key={kol.wallet}>
                <div
                  role="row"
                  onClick={(e) => {
                    // Links in the row keep their own job; anywhere else toggles the trades.
                    if ((e.target as HTMLElement).closest("a,button")) return;
                    setOpen(isOpen ? null : r.k);
                  }}
                  className={clsx(
                    GRID,
                    "-mx-3 min-h-[72px] cursor-pointer rounded-xl px-3 py-2 transition-colors hover:bg-[var(--ov-1)] active:bg-[var(--ov-1)] md:h-[64px] md:min-h-0 md:py-0",
                    isOpen && "bg-[var(--ov-1)]",
                  )}
                >
                  <span role="cell" className="flex min-w-0 items-center gap-3">
                    <KolMark kol={kol} className="max-md:size-10!" />
                    <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2.5">
                      {/* On phones the whole row opens the trades; "Open the wallet" in the panel is the link. */}
                      <KolLink kol={kol} className="font-semibold max-md:pointer-events-none" />
                      <span className="num mt-0.5 truncate text-cell text-ink-3 md:hidden">
                        {r.trades.toLocaleString("en-US")}
                        {r.capped ? "+" : ""} {r.trades === 1 && !r.capped ? "swap" : "swaps"}, last {fmtAgo(now, r.lastTime, true)}
                      </span>
                      {kol.twitter ? (
                        <a
                          href={`https://x.com/${kol.twitter}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="lnk truncate text-cell max-md:hidden"
                          aria-label={`${kol.name} on X, @${kol.twitter}`}
                        >
                          @{kol.twitter}
                        </a>
                      ) : null}
                    </span>
                  </span>
                  <span role="cell" className="max-lg:hidden">
                    <Link href={`/w/${kol.wallet}`} className="lnk font-mono text-cell" title={kol.wallet}>
                      {short(kol.wallet)}
                    </Link>
                  </span>
                  <span
                    role="cell"
                    className="num text-right text-body text-ink max-md:hidden"
                    title={
                      r.capped && r.since
                        ? `More than 300 swaps in 24h: Scope read the latest 300, back to ${fmtUtc(r.since)}`
                        : `${r.trades} trades across ${r.tokens} tokens`
                    }
                  >
                    {r.trades.toLocaleString("en-US")}
                    {r.capped ? "+" : ""}
                  </span>
                  <span role="cell" className="num text-right text-body text-ink">
                    {usd(r.boughtUsd)}
                    <span className="mt-0.5 block text-cell text-ink-3 md:hidden">{usd(r.soldUsd)} sold</span>
                  </span>
                  <span role="cell" className="num text-right text-body text-ink-2 max-lg:hidden">
                    {usd(r.soldUsd)}
                  </span>
                  <span role="cell" className="truncate text-right text-cell text-ink-2 max-md:hidden" title={fmtUtc(r.lastTime)}>
                    {fmtAgo(now, r.lastTime)}
                  </span>
                  <span role="cell" className="flex justify-end">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panel}
                      aria-label={`${isOpen ? "Hide" : "Show"} latest trades by ${kol.name}`}
                      onClick={() => setOpen(isOpen ? null : r.k)}
                      className="grid size-11 place-items-center rounded-md text-ink-3 transition-colors hover:text-ink focus-visible:shadow-[var(--ring-focus)] max-md:-mr-3 md:size-6"
                    >
                      <Chevron open={isOpen} />
                    </button>
                  </span>
                </div>
                {isOpen ? (
                  <div role="row" id={panel} className="pb-6 pt-2 md:pl-11">
                    <div role="cell" className="min-w-0">
                      <p className="text-cell text-ink-3">
                        Latest trades by {kol.name}, netted per transaction; repeated trades of one token in a row are added up.
                        {r.capped && r.since ? (
                          <span className="md:hidden"> More than 300 swaps in 24h: Scope read the latest 300, back to {fmtUtc(r.since)}.</span>
                        ) : null}
                      </p>
                      <ul className="mt-2 max-w-[720px] max-md:hidden">
                        {r.recent.map((t) => {
                          const tok = tokens[t.mint];
                          return (
                            <li
                              key={t.id}
                              className="grid h-12 grid-cols-[96px_64px_minmax(0,1fr)_80px_96px] items-center gap-x-4 text-cell"
                            >
                              <span className="text-ink-3" title={fmtUtc(t.t)}>
                                {fmtAgo(now, t.t)}
                              </span>
                              <span className={t.side === "buy" ? "text-up-mute" : "text-down-mute"}>{t.side === "buy" ? "Bought" : "Sold"}</span>
                              <span className="min-w-0">{tok ? <TokenCell token={tok} size={24} name={false} /> : null}</span>
                              <span className="text-right text-ink-3">{t.n ? `${t.n} trades` : ""}</span>
                              <span className="num text-right text-ink" title={t.n ? `${t.n} trades in a row, newest ${fmtUtc(t.t)}` : undefined}>
                                {usd(t.usd)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      {/* Phones: each trade as a two-line row (side and token over when), the whole row opening the token. */}
                      <ul className="mt-1 md:hidden">
                        {r.recent.map((t) => {
                          const tok = tokens[t.mint];
                          if (!tok) return null;
                          return (
                            <li key={t.id}>
                              <Link
                                href={`/t/${tok.mint}`}
                                className="-mx-3 grid min-h-14 grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-1.5 transition-colors active:bg-[var(--ov-1)]"
                              >
                                <TokenAvatar src={tok.image} symbol={tok.symbol} size={28} />
                                <span className="min-w-0">
                                  <span className="block truncate text-body">
                                    <span className={t.side === "buy" ? "text-up-mute" : "text-down-mute"}>{t.side === "buy" ? "Bought" : "Sold"}</span>{" "}
                                    <span className="font-semibold text-ink">{tok.symbol}</span>
                                  </span>
                                  <span className="mt-0.5 block truncate text-cell text-ink-3">
                                    {fmtAgo(now, t.t)}
                                    {t.n ? `, ${t.n} trades in a row` : ""}
                                  </span>
                                </span>
                                <span className="num text-right text-body text-ink">{usd(t.usd)}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-cell max-md:mt-1">
                        <Link href={`/w/${kol.wallet}`} className="lnk inline-flex min-h-11 items-center md:min-h-0">
                          Open the wallet
                          <span className="go" aria-hidden="true">
                            →
                          </span>
                        </Link>
                        {kol.twitter ? (
                          <a href={`https://x.com/${kol.twitter}`} target="_blank" rel="noreferrer noopener" className="lnk inline-flex min-h-11 items-center md:hidden">
                            @{kol.twitter} on X
                            <span className="go" aria-hidden="true">
                              ↗
                            </span>
                          </a>
                        ) : null}
                      </p>
                    </div>
                  </div>
                ) : null}
              </Fragment>
            );
          })}
        </div>
      </div>
      {rows.length > PAGE ? (
        <div className="mt-5 flex items-center gap-4">
          <button type="button" className="preset max-md:h-11 max-md:px-4" onClick={() => setAll((v) => !v)} aria-expanded={all}>
            {all ? "Show fewer" : `Show all ${rows.length}`}
          </button>
          <span className="text-cell text-ink-3">
            <span className="num">{shown.length}</span> of <span className="num">{rows.length}</span>
          </span>
        </div>
      ) : null}
    </>
  );
}

/** A quiet 14px chevron, drawn here rather than taken from an icon set; it turns over when the row is open. */
function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      aria-hidden="true"
      className={clsx("transition-transform duration-150", open && "rotate-180")}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 5.25 7 8.75l3.5-3.5" />
    </svg>
  );
}
