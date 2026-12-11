import clsx from "clsx";
import type { ReactNode } from "react";
import { Coverage } from "@/components/ui/primitives";
import { Signed, fmtCompactUsd } from "@/components/ui/figure";
import { WindowCells } from "@/components/ui/controls";
import { SplitBar, Term } from "@/components/ui/viz";
import type { Window } from "@/components/site/lens";
import { fmtCount, fmtPct, fmtUsd } from "@/lib/format";
import { dexName } from "@/lib/analysis/catalysts";
import { sizeFor } from "@/lib/analysis/trade-plan";
import { IMPACT_CAUTION, IMPACT_DANGER, sellImpactPct, type RiskSnapshot } from "@/lib/analysis/risk";
import type { TokenReport } from "@/lib/report";
import { concentrationCount, largestWallets } from "./concentration";
import { RAIL_HEAD } from "./tabs-phone";
import { ScaleBar } from "./rail-marks";
import { Fold } from "./rail-fold";

/**
 * Rail sections 1 and 5 (spec 6.3): Flow, which replaces the v3 Buy/sell
 * pressure and Whale flow modules, and Sell size, which replaces Trade impact
 * and carries the former Exit check as its last row. Server components; the
 * window cells are the client lens control.
 *
 * There is no buy/sell volume split anywhere: GeckoTerminal pools carry none.
 * Trade and trader splits are always labelled as trades or traders.
 */

const WINDOWS: { w: Window; key: "m5" | "h1" | "h6" | "h24"; hours: number; word: string }[] = [
  { w: "5m", key: "m5", hours: 5 / 60, word: "5 minutes" },
  { w: "1h", key: "h1", hours: 1, word: "hour" },
  { w: "6h", key: "h6", hours: 6, word: "6 hours" },
  { w: "24h", key: "h24", hours: 24, word: "24 hours" },
];

/** A Flow row. `strong` rows carry the read (who outnumbers whom, large wallets' net); the rest are context. */
function Row({ label, left, right, bar, strong = false }: { label: ReactNode; left: ReactNode; right?: ReactNode; bar?: ReactNode; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2 py-2.5">
      <span className={clsx("text-label", strong ? "text-ink-2" : "text-ink-3")}>{label}</span>
      <span className="min-w-0 truncate">{left}</span>
      <span className="min-w-0 truncate text-right">{right}</span>
      {bar ? <div className="col-span-2 col-start-2 flex items-center">{bar}</div> : null}
    </div>
  );
}

/** A number followed by its noun in ink-3: "234 buys". Strong counts are larger and brighter. */
function Count({ n, noun, strong = false }: { n: string; noun: string; strong?: boolean }) {
  return (
    <>
      <span className={clsx("num", strong ? "num-15 text-ink-hi" : "num-14 text-ink-2")}>{n}</span> <span className="text-label text-ink-3">{noun}</span>
    </>
  );
}

export function FlowSection({ r, className }: { r: TokenReport; className?: string }) {
  const p = r.mainPool;
  if (!p) return null;
  const now = r.generatedAt;
  const vol24 = p.volume.h24;
  const dev = r.info?.developerAddress ?? null;
  // The span the large trades cover; a window they don't fully cover gets no net row.
  const wFrom = r.coverage.whaleFrom;
  const wTo = r.coverage.whaleTo;
  const covers = (secs: number) => wFrom != null && wTo != null && now - wTo <= 15 * 60 && Math.min(wFrom, wTo) <= now - secs + 60;
  const scope = r.coverage.whaleScope === "main" ? ", in the main pool" : r.coverage.whaleScope === "all" ? ", across all pools" : "";

  return (
    <section className={className} aria-labelledby="flow-title">
      <header className={RAIL_HEAD}>
        <h3 id="flow-title">
          Flow<span>main pool, {dexName(p.dex)}</span>
        </h3>
      </header>
      {/* The desk's lens control. Phones already have the lens above the chart (one primary control per screen), so they get a read-only readout. */}
      <WindowCells className="max-lg:hidden" cells={WINDOWS.map((x) => ({ w: x.w, value: p.change[x.key] }))} />
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-well p-1 shadow-[var(--mat-well)] lg:hidden" aria-label="Price change by window">
        {WINDOWS.map((x) => (
          <div key={x.w} className="relative isolate grid h-14 place-content-center justify-items-center gap-0.5">
            {/* The lens window's cell gets the raised fill; a [data-win] span shows only while that window is on. */}
            <span data-win={x.w} aria-hidden className="absolute inset-0 -z-10 rounded-lg bg-raised" />
            <span className="font-mono text-label text-ink-3">{x.w}</span>
            <Signed value={p.change[x.key]} className="num-15" />
          </div>
        ))}
      </div>
      {WINDOWS.map((x) => {
        const t = p.txns[x.key];
        const vol = p.volume[x.key];
        const pace = x.w !== "24h" && vol != null && vol24 != null && vol24 > 0 ? vol / ((vol24 * x.hours) / 24) : null;
        const traders = t.buyers != null && t.sellers != null;
        const secs = x.hours * 3600;
        const showNet = r.whaleTrades.length > 0 && covers(secs);
        const inWindow = showNet ? r.whaleTrades.filter((tr) => tr.time >= now - secs) : [];
        const net = inWindow.reduce((s, tr) => s + (tr.kind === "buy" ? tr.usd : -tr.usd), 0);
        const devTrades = dev ? inWindow.filter((tr) => tr.wallet === dev) : [];
        const devNet = devTrades.reduce((s, tr) => s + (tr.kind === "buy" ? tr.usd : -tr.usd), 0);
        return (
          <div key={x.w} data-win={x.w} className="mt-1">
            {/* Distinct wallets say more than trade counts (one bot can make hundreds of trades), so Traders leads when it exists. */}
            {traders ? (
              <Row
                strong
                label="Traders"
                left={<Count strong n={fmtCount(t.buyers)} noun={t.buyers === 1 ? "buyer" : "buyers"} />}
                right={<Count strong n={fmtCount(t.sellers)} noun={t.sellers === 1 ? "seller" : "sellers"} />}
                bar={<SplitBar left={t.buyers} right={t.sellers} height={3} />}
              />
            ) : null}
            <Row
              strong={!traders}
              label="Trades"
              left={<Count strong={!traders} n={fmtCount(t.buys)} noun={t.buys === 1 ? "buy" : "buys"} />}
              right={<Count strong={!traders} n={fmtCount(t.sells)} noun={t.sells === 1 ? "sell" : "sells"} />}
              bar={traders ? undefined : <SplitBar left={t.buys} right={t.sells} height={3} />}
            />
            {vol != null && Number.isFinite(vol) ? (
              <Row
                label="Volume"
                left={<span className="num num-14 text-ink-2">{fmtCompactUsd(vol)}</span>}
                right={
                  pace != null && Number.isFinite(pace) ? (
                    <Term tip={`Volume in the last ${x.word} against an even share of the 24-hour total. 1x is the usual pace.`} align="right" underline={false}>
                      <Count n={`${pace < 10 ? pace.toFixed(1) : Math.round(pace)}x`} noun="24h pace" />
                    </Term>
                  ) : undefined
                }
              />
            ) : null}
            {showNet ? (
              <Row
                strong
                label={
                  <Term tip={`Large trades net: dollars bought minus sold by large wallets in the last ${x.word}${scope}. Only trades over ${fmtUsd(r.whaleMinUsd)} count.`}>
                    Large net
                  </Term>
                }
                left={
                  <>
                    <Signed value={net} kind="compact" className="num-15" /> <span className="text-label text-ink-3">net</span>
                  </>
                }
                right={
                  <span className="text-label text-ink-3">
                    {inWindow.length ? (
                      <>
                        <span className="num">{inWindow.length}</span> over {fmtUsd(r.whaleMinUsd)}
                      </>
                    ) : (
                      `None over ${fmtUsd(r.whaleMinUsd)}`
                    )}
                  </span>
                }
                bar={
                  devTrades.length ? (
                    <span className="text-label text-ink-3">
                      Developer <Signed value={devNet} kind="compact" />
                    </span>
                  ) : undefined
                }
              />
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** The pools the liquidity row summed ("all its pools", "20 of its pools", "3 pools"), so the estimate note matches it. */
function liquidityScope(risk: RiskSnapshot): string | null {
  const verdict = risk.checks.find((c) => c.id === "liquidity")?.verdict ?? "";
  return /\bacross (all its pools|\d+ of its pools|\d+ pools?)\b/.exec(verdict)?.[1] ?? null;
}

const SIZES = [1_000, 5_000, 10_000, 50_000];

/**
 * A modelled drop as shown: "−4.2%", or ">99%" once it would round to 100.
 * A constant-product sale never takes the price to zero, so "−100%" would
 * overstate the model (and contradict the share headline's "more than 99%").
 */
function dropText(pct: number, digits: number): string {
  return Number(pct.toFixed(digits)) >= 100 ? ">99%" : fmtPct(-pct, { digits });
}

/** The same rule in a sentence: "about 64%", or "more than 99%". */
function dropWords(pct: number): string {
  return Number(pct.toFixed(0)) >= 100 ? "more than 99%" : `about ${fmtPct(pct, { signed: false, digits: 0 })}`;
}

function impactTone(pct: number): "down" | "warn" | undefined {
  return pct > IMPACT_DANGER ? "down" : pct > IMPACT_CAUTION ? "warn" : undefined;
}

/**
 * Sell size. The rail leaves it out for large caps (rail-rank) and folds it
 * (`folded`) when a $10K sale would barely move the price.
 */
export function SellSizeSection({ r, folded = false, className }: { r: TokenReport; folded?: boolean; className?: string }) {
  // No estimate from liquidity that can't be confirmed (see report.liquidityUnconfirmed).
  if (r.liquidityUnconfirmed || !(r.liquidityUsd > 0)) return null;
  const rows = SIZES.map((usd) => ({ usd, pct: sellImpactPct(usd, r.liquidityUsd) })).filter((x): x is { usd: number; pct: number } => x.pct != null);
  if (!rows.length) return null;
  const exitDrop = r.exit.top10Drop;
  const exitPct = r.exit.top10Pct;
  const n = concentrationCount(r.risk);
  const who = largestWallets(n);
  const exitTone = exitDrop == null ? undefined : exitDrop > 50 ? "down" : exitDrop > 20 ? "warn" : undefined;
  const max = Math.max(20, ...rows.map((x) => x.pct), exitDrop ?? 0);
  const b2 = sizeFor(r.liquidityUsd, 0.02, "buy");
  const scope = liquidityScope(r.risk);
  const toneText = (t: "down" | "warn" | undefined) => (t === "down" ? "text-down" : t === "warn" ? "text-warn" : "text-ink-2");

  const content = (
    <>
      <p className="pb-2 text-label text-ink-2">
        <Term tip="How far the price would move if you sold this much at once, estimated from the liquidity in the token's pools. Bigger moves mean more slippage on the way in and the way out.">
          Estimated from pool liquidity.
        </Term>
        {b2 != null ? (
          <>
            {" "}
            A buy of <span className="num text-ink">{fmtUsd(b2)}</span> moves the price about 2%.
          </>
        ) : null}
      </p>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_64px] items-center gap-x-3">
        {rows.map((x) => {
          const tone = impactTone(x.pct);
          return (
            <div key={x.usd} className="col-span-3 grid h-9 grid-cols-subgrid items-center">
              <span className="num num-13 text-ink-3">Sell {fmtCompactUsd(x.usd)}</span>
              <ScaleBar value={x.pct} max={max} width="100%" />
              <span className={clsx("num num-14 text-right", toneText(tone))}>{dropText(x.pct, x.pct < 1 ? 2 : 1)}</span>
            </div>
          );
        })}
        {exitDrop != null && exitPct != null ? (
          <div className="col-span-3 grid h-9 grid-cols-subgrid items-center shadow-[inset_0_1px_0_var(--color-line)]">
            <span className="text-label text-ink-2">
              <Term
                tip={
                  <>
                    If {who} (<span className="num">{fmtPct(exitPct, { signed: false, digits: 1 })}</span> of supply) sold at once, price would fall{" "}
                    <span className="num">{dropWords(exitDrop)}</span>.
                  </>
                }
                side="top"
              >
                {n == null ? "If the largest sold" : n === 1 ? "If the top wallet sold" : `If the top ${n} sold`}
              </Term>
            </span>
            <ScaleBar value={exitDrop} max={max} width="100%" />
            <span className={clsx("num num-14 text-right", toneText(exitTone))} aria-label={`Price falls ${dropWords(exitDrop)}`}>
              {dropText(exitDrop, 0)}
            </span>
          </div>
        ) : null}
      </div>
      <Coverage>
        Constant-product estimate {scope ? `across ${scope}` : "on the token's liquidity"}. Real routing can do somewhat better, so treat it as an order of magnitude.
      </Coverage>
    </>
  );

  if (folded) {
    const ten = rows.find((x) => x.usd === 10_000);
    return (
      <Fold id="sell-size-title" title="Sell size" summary={ten ? `Sell $10K: ${dropText(ten.pct, ten.pct < 1 ? 2 : 1)}` : undefined} className={className}>
        {content}
      </Fold>
    );
  }
  return (
    <section className={className} aria-labelledby="sell-size-title">
      <header className={RAIL_HEAD}>
        <h3 id="sell-size-title">
          Sell size<span>price drop if sold at once</span>
        </h3>
      </header>
      {content}
    </section>
  );
}
