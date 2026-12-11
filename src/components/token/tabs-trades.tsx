"use client";

import clsx from "clsx";
import { useState, type CSSProperties } from "react";
import { ExternalLink } from "@/components/ui/primitives";
import { fmtCompactUsd } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { useLens, type Window } from "@/components/site/lens";
import { fmtPrice, fmtUsd, shortAddress } from "@/lib/format";
import type { TokenReport } from "@/lib/report";
import type { Trade } from "@/lib/cg/onchain";
import { tradeWindow } from "./feed-coverage";
import { PhoneMore } from "./tabs-more";
import { MORE_HIDDEN, PHONE_ROWS } from "./tabs-phone";

/**
 * The Large trades bottom tab (spec 6.3, 7.3): trades over the size floor,
 * filtered to the lens window on the client. Older loaded trades stay one
 * click away. Market cap at trade is the trade price times today's supply,
 * so it is marked "(est.)".
 */

const SECS: Record<Window, number> = { "5m": 300, "1h": 3600, "6h": 6 * 3600, "24h": 24 * 3600 };
const WORD: Record<Window, string> = { "5m": "5 minutes", "1h": "hour", "6h": "6 hours", "24h": "24 hours" };

/** The trades inside the lens window and the ones before it. */
export function useWindowTrades(r: TokenReport): { w: Window; inWindow: Trade[]; older: Trade[] } {
  const { w } = useLens();
  const from = r.generatedAt - SECS[w];
  const inWindow: Trade[] = [];
  const older: Trade[] = [];
  for (const t of r.whaleTrades) (t.time >= from ? inWindow : older).push(t);
  return { w, inWindow, older };
}

/** "14:02" within a day of the snapshot, "Nov 30 14:02" before that (UTC). */
function stamp(t: number, now: number): string {
  const d = new Date(t * 1000);
  const time = d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  if (now - t < 24 * 3600) return time;
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} ${time}`;
}

const TONE = {
  buy: "color-mix(in oklab, var(--color-up) 12%, transparent)",
  sell: "color-mix(in oklab, var(--color-down) 12%, transparent)",
} as const;

export function TradesPanel({ r }: { r: TokenReport }) {
  const { w, inWindow, older } = useWindowTrades(r);
  const [showOlder, setShowOlder] = useState(false);
  const now = r.generatedAt;
  const span = tradeWindow(r.coverage, now);
  const from = r.coverage.whaleFrom != null && r.coverage.whaleTo != null ? Math.min(r.coverage.whaleFrom, r.coverage.whaleTo) : null;
  const coversWindow = from != null && from <= now - SECS[w] + 60;
  const scope = r.coverage.whaleScope === "all" ? ", across all pools" : r.coverage.whaleScope === "main" ? ", in the main pool" : "";
  const phrase = coversWindow ? `in the last ${WORD[w]}` : (span ?? "");
  const rows = (showOlder ? [...inWindow, ...older] : inWindow).slice(0, 60);
  const max = Math.max(...rows.map((t) => t.usd), 1);
  const ranks = new Map((r.topHolders ?? []).map((h) => [h.address, h] as const));
  const dev = r.info?.developerAddress ?? null;
  const capWord = r.levelLabel;

  // Showing older trades too, the line names the span all loaded trades cover.
  const listPhrase = showOlder && older.length ? (span ?? phrase) : phrase;
  const sideWord = (t: Trade) => (
    <span className={clsx("text-cell font-medium", t.kind === "buy" ? "text-up" : "text-down")}>{t.kind === "buy" ? "Buy" : "Sell"}</span>
  );
  const capAt = (t: Trade) =>
    t.priceUsd > 0 ? (
      r.levelSupply ? (
        <>
          {fmtCompactUsd(t.priceUsd * r.levelSupply)} <span className="text-ink-3">(est.)</span>
        </>
      ) : (
        fmtPrice(t.priceUsd)
      )
    ) : null;
  const walletTag = (t: Trade) => {
    const holder = ranks.get(t.wallet);
    return dev === t.wallet ? (
      <span className="wchip" data-tone="warn">
        Developer
      </span>
    ) : holder ? (
      <span className="wchip">Holder #{holder.rank}</span>
    ) : null;
  };
  const capHead = r.levelSupply ? (
    <Term tip={`The trade price times today's ${capWord === "MC" ? "circulating" : "total"} supply. Supply can change, so it's an estimate.`} align="right">
      {capWord} at trade
    </Term>
  ) : (
    "Price"
  );

  return (
    <div>
      {rows.length ? (
        <>
          <p className="px-4 pt-3 pb-2 text-label text-ink-3">
            Trades over {fmtUsd(r.whaleMinUsd)} {listPhrase}
            {scope}.
          </p>
          {/* Desk: every column. */}
          <div
            className="gtable compact max-lg:hidden"
            style={{ "--cols": "minmax(96px,0.9fr) 56px minmax(80px,0.8fr) minmax(128px,1.2fr) minmax(150px,1.5fr) 92px" } as CSSProperties}
            role="table"
            aria-label="Large trades"
          >
            <div className="gt-head" role="row">
              <span role="columnheader">Time UTC</span>
              <span role="columnheader" className="text-left">
                Side
              </span>
              <span role="columnheader">Size</span>
              <span role="columnheader">{capHead}</span>
              <span role="columnheader" className="text-left">
                Wallet
              </span>
              <span role="columnheader" />
            </div>
            {rows.map((t, i) => {
              const holder = ranks.get(t.wallet);
              return (
                <div key={`${t.tx}-${t.wallet}-${i}`} className="gt-row" role="row" style={{ "--p": t.usd / max, "--tone": TONE[t.kind] } as CSSProperties}>
                  <span role="cell" className="font-mono text-label text-ink-2">
                    {stamp(t.time, now)}
                  </span>
                  <span role="cell" className="text-left">
                    {sideWord(t)}
                  </span>
                  <span role="cell">
                    <span className="p">{fmtCompactUsd(t.usd)}</span>
                  </span>
                  <span role="cell" className="dim">
                    {t.priceUsd > 0 ? <span className="p">{capAt(t)}</span> : null}
                  </span>
                  <span role="cell" className="flex min-w-0 items-center gap-2 text-left">
                    <ExternalLink href={`https://solscan.io/account/${t.wallet}`} className={clsx("min-w-0 truncate", holder?.label ? "text-cell" : "font-mono text-label")} arrow={false}>
                      {holder?.label ?? shortAddress(t.wallet)}
                    </ExternalLink>
                    {walletTag(t)}
                  </span>
                  <span role="cell" className="text-label">
                    <ExternalLink href={`https://solscan.io/tx/${t.tx}`}>Solscan</ExternalLink>
                  </span>
                </div>
              );
            })}
          </div>

          {/*
            Phones: two-line rows (side and size over time, cap at trade over wallet), the first five, then "Show all".
            The whole row is one tap target, the trade on Solscan (a stretched link); the wallet is plain text there
            so no second, smaller target sits inside it.
          */}
          <PhoneMore key={`${w}-${showOlder}`} total={rows.length} cap={PHONE_ROWS} complete={rows.length === inWindow.length + (showOlder ? older.length : 0)}>
            <div className="gtable lg:hidden" style={{ "--cols": "minmax(0,1fr) minmax(0,auto)" } as CSSProperties} role="table" aria-label="Large trades">
              <div className="gt-head" role="row">
                <span role="columnheader">Trade (UTC)</span>
                <span role="columnheader">{capHead}</span>
              </div>
              {rows.map((t, i) => {
                const holder = ranks.get(t.wallet);
                return (
                  <div
                    key={`${t.tx}-${t.wallet}-${i}`}
                    className={clsx("gt-row", i >= PHONE_ROWS && MORE_HIDDEN)}
                    role="row"
                    style={{ "--p": t.usd / max, "--tone": TONE[t.kind] } as CSSProperties}
                  >
                    <span role="cell" className="min-w-0">
                      <a
                        href={`https://solscan.io/tx/${t.tx}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="flex items-baseline gap-2 after:absolute after:inset-0 after:z-[1]"
                        aria-label={`${t.kind === "buy" ? "Buy" : "Sell"} of ${fmtCompactUsd(t.usd)} at ${stamp(t.time, now)} UTC, on Solscan`}
                      >
                        <span className={clsx("text-[15px] leading-5 font-medium", t.kind === "buy" ? "text-up" : "text-down")}>{t.kind === "buy" ? "Buy" : "Sell"}</span>
                        <span className="num num-15 text-ink">{fmtCompactUsd(t.usd)}</span>
                      </a>
                      <span className="block font-mono text-label text-ink-3">{stamp(t.time, now)}</span>
                    </span>
                    <span role="cell" className="min-w-0">
                      <span className="p">{capAt(t)}</span>
                      <span className="flex min-w-0 items-center justify-end gap-2 text-label">
                        {dev === t.wallet ? <span className="shrink-0 text-warn">Developer</span> : holder ? <span className="shrink-0 text-ink-2">Holder #{holder.rank}</span> : null}
                        <span className={clsx("min-w-0 truncate text-ink-3", holder?.label ? "" : "font-mono")}>{holder?.label ?? shortAddress(t.wallet)}</span>
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </PhoneMore>
        </>
      ) : (
        // An empty window: one sentence, not the description line repeated as "No trades ...".
        <p className="px-4 pt-3 pb-3 text-cell text-ink-2">
          No trades over {fmtUsd(r.whaleMinUsd)} {phrase}
          {scope}.
        </p>
      )}
      {older.length ? (
        <div className="px-4 pt-1 pb-3">
          <button type="button" className="txt-btn max-lg:min-h-11" aria-expanded={showOlder} onClick={() => setShowOlder((v) => !v)}>
            {showOlder ? (
              `Only the last ${WORD[w]}`
            ) : (
              <>
                Show <span className="num">{older.length}</span> older {older.length === 1 ? "trade" : "trades"}
                {span ? ` ${span.replace(/^in /, "from ")}` : ""}
              </>
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
