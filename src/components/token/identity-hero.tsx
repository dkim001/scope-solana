"use client";

import clsx from "clsx";
import type { CSSProperties } from "react";
import { Roll } from "@/components/ui/controls";
import { Figure, Price, Signed, fmtCompactUsd } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import type { Window } from "@/components/site/lens";
import type { TokenView } from "@/lib/share/twin";
import { useDeskState } from "./desk-state";

const FADE: CSSProperties = { transition: "opacity var(--dur-fade) var(--ease-std)" };

/** "9h", "45m": how far change24h really reaches when the main pool is younger than a day. */
function shortSpan(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  return `${Math.round(hours)}h`;
}

/**
 * The change for the window and the word under it ("24h", "move"): beside the
 * figure on the desk, under it on phones. v5: a coloured figure, no tinted
 * chip (colour only where it means up or down).
 */
function ChangeStack({ value, word }: { value: number; word: string }) {
  return (
    <span className="flex items-baseline gap-2 lg:grid lg:justify-items-start lg:gap-0">
      <Signed value={value} digits={1} className="num num-17 whitespace-nowrap" />
      <span className="text-label text-ink-3">{word}</span>
    </span>
  );
}

/**
 * The identity hero (spec v4.1 6.17, v5 restraint): a sentence-case label
 * ("Market cap", or "FDV"), the 40px figure (32px on phones) and the coloured
 * change for the lens window. While a
 * catalyst or a chart candle is hovered, the desk scrub replaces it with that
 * candle's real values, with a 160ms cross-fade; leaving restores the live
 * snapshot. Server-rendered at full opacity: it is the page's LCP element and
 * never rolls on first paint.
 *
 * The 88px bar (80px on short desks) has no room for a chip under the
 * bracket, so on the desk the chip and its window word stand beside the
 * figure; phones put them on the figure's baseline, after it.
 */
export function IdentityHero({ r, className }: { r: TokenView; className?: string }) {
  const { scrub } = useDeskState();
  const scrubbing = scrub != null;
  const twin = r.twin ?? null;
  // Wrapped SOL: SOL's market cap when CoinGecko's figure loaded, else the wrapped supply's value, named as such.
  const capWord = twin && !twin.coinCap ? "Wrapped supply value" : r.mcIsFdv ? "FDV" : "Market cap";
  const mc = r.marketCap;
  const hasCap = mc != null && Number.isFinite(mc);
  const win = r.changeWindowHours;
  const dayWord = win > 0 && win < 23.5 ? `last ${shortSpan(win)}` : "24h";
  const p = r.mainPool;
  const variants: { w: Window; value: number | null; word: string }[] = [
    { w: "5m", value: p?.change.m5 ?? null, word: "5m" },
    { w: "1h", value: p?.change.h1 ?? null, word: "1h" },
    { w: "6h", value: p?.change.h6 ?? null, word: "6h" },
    { w: "24h", value: r.change24h, word: dayWord },
  ];
  const wrapped = twin?.wrappedCap != null && Number.isFinite(twin.wrappedCap) ? fmtCompactUsd(twin.wrappedCap) : null;
  const tip = twin
    ? twin.coinCap
      ? `${twin.name}'s market cap, per CoinGecko. Wrapped ${twin.name} redeems 1:1 for ${twin.name}${wrapped ? `; the wrapped supply on Solana is worth ${wrapped}` : ""}.`
      : `Wrapped ${twin.name} on Solana times the price. ${twin.name}'s own market cap didn't load from CoinGecko, so this is not ${twin.name}'s market cap.`
    : r.mcIsFdv
      ? "Fully diluted value: price times total supply. CoinGecko hasn't verified the circulating supply, so there is no verified float."
      : "Price times the tokens in circulation.";
  // Phones: the change sits on the figure's baseline (one line, wrapping only if it must), so the header stays compact.
  const row = "flex min-w-0 max-lg:flex-wrap max-lg:items-baseline max-lg:gap-x-3 max-lg:gap-y-0.5 lg:items-center lg:gap-4";

  return (
    <div className={clsx("grid min-w-0 [grid-template-areas:'hero']", className)}>
      {/* Live snapshot */}
      <div className="min-w-0 [grid-area:hero]" style={{ ...FADE, opacity: scrubbing ? 0 : 1 }} aria-hidden={scrubbing || undefined}>
        <div className="flex h-[18px] items-center">
          {hasCap ? (
            <Term tip={tip}>
              <span className="text-label font-medium whitespace-nowrap text-ink-3">{capWord}</span>
            </Term>
          ) : (
            <span className="text-label font-medium whitespace-nowrap text-ink-3">Price</span>
          )}
        </div>
        <div className={row}>
          <span className="inline-flex items-baseline">
            {hasCap ? (
              <Roll text={fmtCompactUsd(mc)} dim="unit" className="num num-32 text-ink-hi lg:num-40" ariaLabel={`${capWord} ${fmtCompactUsd(mc)}`} />
            ) : (
              <Price v={r.priceUsd} size={40} hero className="max-lg:num-32" />
            )}
          </span>
          {variants.map((v) =>
            v.value != null && Number.isFinite(v.value) ? (
              <span key={v.w} data-win={v.w} className="flex">
                <ChangeStack value={v.value} word={v.word} />
              </span>
            ) : null,
          )}
        </div>
      </div>

      {/*
        Scrubbed candle: a real historical value, never a fake tick. A read-only readout painted over the live
        snapshot, so it never takes pointer events: the "Market cap" / "FDV" tip under it stays tappable.
      */}
      <div className="pointer-events-none min-w-0 [grid-area:hero]" style={{ ...FADE, opacity: scrubbing ? 1 : 0 }} aria-hidden={!scrubbing || undefined}>
        {scrub ? (
          <>
            <div className="h-[18px] truncate text-label text-ink-3">{scrub.label}</div>
            <div className={row}>
              <span className="inline-flex items-baseline">
                {scrub.cap != null && Number.isFinite(scrub.cap) ? (
                  <Figure value={scrub.cap} size={40} hero className="max-lg:num-32" />
                ) : (
                  <Price v={scrub.price} size={40} hero className="max-lg:num-32" />
                )}
              </span>
              {scrub.change != null && Number.isFinite(scrub.change) ? <ChangeStack value={scrub.change} word={scrub.word ?? "\u00a0"} /> : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
