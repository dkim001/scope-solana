import clsx from "clsx";
import type { ReactNode } from "react";
import { Coverage } from "@/components/ui/primitives";
import { DistributionBar, SplitBar, Term } from "@/components/ui/viz";
import { fmtPct, fmtPrice, fmtUsd } from "@/lib/format";
import type { TokenReport } from "@/lib/report";
import type { HolderExclusions } from "@/lib/analysis/holders";
import { andList } from "./concentration";
import { RAIL_HEAD } from "./tabs-phone";

/**
 * Rail section 4, Holders ("who controls supply", spec 6.3): the top 10 /
 * next 30 / rest split with direct labels, the exchange share from labelled
 * rows only, in profit against underwater from the holder analysis, and up to
 * three break-even rows. Server component.
 */

/** What was left out of the wallet figures, in plain words. */
const EXCLUDED_NAMES: Record<Exclude<keyof HolderExclusions, "unidentified">, string> = {
  pools: "pools",
  programs: "programs",
  burned: "burned tokens",
  exchanges: "exchanges",
};

const pct1 = (v: number) => fmtPct(v, { signed: false, digits: v > 0 && v < 10 ? 1 : 0 });

/** An inspector row: label on the left, figure on the right (36px). */
function Inspect({ label, value, tone }: { label: ReactNode; value: ReactNode; tone?: "up" | "down" }) {
  return (
    <div className="flex h-9 items-center justify-between gap-3">
      <span className="min-w-0 truncate text-label text-ink-2">{label}</span>
      <span className={clsx("num num-14 shrink-0", tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-ink")}>{value}</span>
    </div>
  );
}

export function HoldersSection({ r, className }: { r: TokenReport; className?: string }) {
  const h = r.holders;
  const dist = r.info?.holders;
  if (!h && dist?.top10 == null) return null;
  const level = (price: number) => (r.levelSupply ? `${fmtUsd(price * r.levelSupply)} ${r.levelLabel}` : fmtPrice(price));

  // What the wallet figures leave out. Older cached analyses carry no breakdown.
  const ex = h?.excluded ?? null;
  const leftOut = ex
    ? (Object.keys(EXCLUDED_NAMES) as (keyof typeof EXCLUDED_NAMES)[]).filter((k) => ex[k] > 0).sort((a, b) => ex[b] - ex[a])
    : [];
  const unidentified = ex?.unidentified ?? 0;
  const leftOutText = ex ? andList([...leftOut.map((k) => EXCLUDED_NAMES[k]), ...(unidentified > 0 ? ["unidentified contracts"] : [])]) : "pools, programs and exchanges";
  const word = (k: keyof typeof EXCLUDED_NAMES) => EXCLUDED_NAMES[k].charAt(0).toUpperCase() + EXCLUDED_NAMES[k].slice(1);

  // The split: CoinGecko's distribution when it has one (pools and exchanges included), else the largest wallets.
  const split =
    dist?.top10 != null
      ? [
          { label: "Top 10", value: dist.top10 ?? 0 },
          { label: "Next 30", value: (dist.top11to20 ?? 0) + (dist.top21to40 ?? 0) },
          { label: "Rest", value: dist.rest ?? 0 },
        ]
      : h
        ? [
            { label: h.walletCount >= 10 ? "Top 10" : `Top ${h.walletCount}`, value: h.top10Pct },
            ...(h.walletCount > 10 ? [{ label: `11 to ${h.walletCount}`, value: Math.max(0, h.coveredPct - h.top10Pct) }] : []),
            { label: "Rest", value: Math.max(0, 100 - h.coveredPct) },
          ]
        : null;
  const splitTip =
    dist?.top10 != null
      ? "Supply held by the 10 largest accounts, the next 30 and everyone else, per CoinGecko. Pools and exchanges count as accounts here."
      : `Supply held by the largest wallets CoinGecko lists, with ${leftOutText} removed, and everyone else.`;

  const verdict = (() => {
    if (!h) return dist?.top10 != null ? `The 10 largest accounts hold ${fmtPct(dist.top10, { signed: false, digits: 0 })} of supply, pools and exchanges included.` : null;
    if (h.confidence === "low") return "Too few large holders have a known entry price to say who's in profit.";
    const [lo, hi] = h.profitRange;
    const range = Math.abs(hi - lo) < 0.05 ? fmtPct(lo * 100, { signed: false, digits: 0 }) : `${Math.round(lo * 100)} to ${Math.round(hi * 100)}%`;
    return `${range} of the largest holders' supply is in profit.`;
  })();

  const exchanges = ex?.exchanges ?? 0;
  const notWallets = ex ? Math.max(0, h!.excludedPct - unidentified - exchanges) : 0;
  const notWalletKeys = leftOut.filter((k) => k !== "exchanges");

  return (
    <section className={className} aria-labelledby="holders-title">
      <header className={RAIL_HEAD}>
        <h3 id="holders-title">
          Holders<span>who controls supply</span>
        </h3>
      </header>
      {verdict ? <p className="pb-3 text-label text-ink-2">{verdict}</p> : null}

      {split ? (
        <div>
          <div className="mb-2 text-label text-ink-3">
            <Term tip={splitTip}>Supply split</Term>
          </div>
          <DistributionBar segments={split} merge={false} height={6} />
        </div>
      ) : null}

      {ex && (exchanges > 0 || notWallets > 0 || unidentified > 0) ? (
        <div className="mt-3">
          {exchanges > 0 ? (
            <Inspect
              label={<Term tip="Wallets CoinGecko labels as exchanges. They hold for many customers, so they're left out of the wallet figures.">Exchanges hold</Term>}
              value={pct1(exchanges)}
            />
          ) : null}
          {notWallets > 0 ? (
            <Inspect
              label={
                notWalletKeys.length > 1 ? (
                  <Term tip={`${notWalletKeys.map((k) => `${word(k)} ${fmtPct(ex[k], { signed: false, digits: 1 })}`).join(", ")}. Left out of the wallet figures.`}>Not wallets</Term>
                ) : notWalletKeys.length === 1 ? (
                  word(notWalletKeys[0])
                ) : (
                  "Not wallets"
                )
              }
              value={pct1(notWallets)}
            />
          ) : null}
          {unidentified > 0 ? (
            <Inspect
              label={
                <Term tip="Accounts controlled by a program Scope couldn't identify: a team treasury, a vesting lock or a protocol vault. Left out of the wallet figures.">
                  Unidentified contracts
                </Term>
              }
              value={pct1(unidentified)}
            />
          ) : null}
        </div>
      ) : null}

      {h && h.confidence !== "low" ? (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3 text-label">
            <span className="text-ink-2">
              In profit <span className="num text-up">{fmtPct(h.profitShare * 100, { signed: false, digits: 0 })}</span>
            </span>
            <span className="text-ink-2">
              Underwater <span className="num text-down">{fmtPct(h.underwaterShare * 100, { signed: false, digits: 0 })}</span>
            </span>
          </div>
          <SplitBar left={h.profitShare} right={h.underwaterShare} height={3} className="mt-2" />
          <p className="mt-2 text-label text-ink-3">
            {h.confidence === "high" ? "High" : "Medium"} confidence. Entry unknown for{" "}
            <span className="num">{fmtPct(h.unknownShare * 100, { signed: false, digits: 0 })}</span>.
          </p>

          {h.breakEven.length ? (
            <div className="mt-4">
              {/* holders.breakEven: shares of all included supply (the bar's base), counting only known entries, so each is a floor. */}
              <p className="text-label text-ink-3">
                Where the largest holders break even: at least this share of their supply is underwater below each level, counting only{" "}
                <Term tip="Tokens received by transfer have no entry price and aren't counted, so the real share underwater can be higher.">known entries</Term>.
              </p>
              <div className="ledger mt-1">
                {h.breakEven.slice(0, 3).map((b) => {
                  // Compare prices, not caps: the entry is above today's price, so this share is underwater now.
                  const above = r.priceUsd != null && b.price > r.priceUsd;
                  return (
                    <div key={b.q} className="grid h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                      <span className="truncate text-label text-ink-2">
                        <span className="num">{Math.round(b.q * 100)}%</span> {above ? "already underwater" : "underwater below"}
                      </span>
                      <span className={clsx("num num-14 text-right", above ? "text-down" : "text-ink")}>{level(b.price)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          <Coverage>
            Covers the {h.walletCount} largest wallets CoinGecko reports ({fmtPct(h.coveredPct, { signed: false, digits: 1 })} of supply)
            {h.excludedPct > 0 ? `, with ${leftOutText} (${fmtPct(h.excludedPct, { signed: false, digits: 1 })}) removed` : ""}. Multisig vaults count as wallets.
            Weighted by tokens held. Entry prices are known for {fmtPct(h.coverage * 100, { signed: false, digits: 0 })} of that supply; tokens received by transfer
            have no entry price and count as unknown.
          </Coverage>
        </div>
      ) : null}
    </section>
  );
}
