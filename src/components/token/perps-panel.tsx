import { Suspense } from "react";
import { Figure } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { fundingWords, getHlPerps, HL_SOURCE, perpFor, type HlPerp } from "@/lib/hyperliquid";
import { RAIL_HEAD } from "./tabs-phone";

/**
 * "Perps on Hyperliquid" (v5): shown only for tokens with a CoinGecko listing
 * whose symbol has a live Hyperliquid perp (BONK as kBONK, WIF, TRUMP, PUMP,
 * FARTCOIN...). Requiring the CoinGecko id keeps a random memecoin that
 * borrows a famous ticker from picking up the famous coin's perp. Three quiet
 * figures (funding with who pays, open interest, 24h volume) and the perp's
 * price against spot. Renders nothing when there's no match.
 */

const BASELINE_APR = 10.95;
const TIP = `Hyperliquid perpetual futures, read from its public API. Funding is paid every hour; this is the current hourly rate times 24 times 365, a snapshot, not a forecast. ${BASELINE_APR}% a year is Hyperliquid's baseline, so well above it means longs are crowded and below zero means shorts are. Matched to this token by its CoinGecko listing and ticker.`;

type R = { symbol: string; priceUsd: number | null; info: { coingeckoId: string | null } | null };

export function PerpsPanel({ r, className }: { r: R; className?: string }) {
  if (!r.info?.coingeckoId || !r.symbol) return null;
  return (
    <Suspense fallback={null}>
      <PerpsBody r={r} className={className} />
    </Suspense>
  );
}

async function PerpsBody({ r, className }: { r: R; className?: string }) {
  const d = await getHlPerps();
  if (d.status !== "ok") return null;
  const p = perpFor(d.perps, r.symbol);
  if (!p) return null;
  return (
    <section className={className} aria-labelledby="perps-title">
      <header className={RAIL_HEAD}>
        {/* Plain text: the rail head styles every span inside the h3 as the grey descriptor, so the tooltip lives on the funding label. */}
        <h3 id="perps-title">
          Perps on Hyperliquid<span>{p.coin}</span>
        </h3>
      </header>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-1 pt-1">
        <Cell
          label={
            <Term tip={TIP} side="top">
              Funding, a year
            </Term>
          }
        >
          <span className={`num num-15 text-ink`}>
            {p.fundingApr < 0 ? "−" : ""}
            {Math.abs(p.fundingApr).toFixed(1)}%
          </span>
        </Cell>
        <Cell label="Open interest">
          <Figure value={p.openInterestUsd} size={15} className="text-ink" />
        </Cell>
        <Cell label="Volume 24h">
          <Figure value={p.volume24hUsd} size={15} className="text-ink" />
        </Cell>
      </dl>
      <p className="mt-2 text-label text-ink-3">
        {fundingWords(p.fundingApr)}
        <Basis p={p} spot={r.priceUsd} />. Perps data from{" "}
        <a href={`${HL_SOURCE.url}/${encodeURIComponent(p.coin)}`} target="_blank" rel="noreferrer noopener" className="text-ink-2 hover:text-ink">
          Hyperliquid
        </a>
        .
      </p>
    </section>
  );
}

/** ", perp 0.4% above spot" when both prices are known and the gap is worth saying. */
function Basis({ p, spot }: { p: HlPerp; spot: number | null }) {
  if (!spot || spot <= 0) return null;
  const perpPerToken = p.markPx / p.perUnit;
  const pct = (perpPerToken / spot - 1) * 100;
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.1 || Math.abs(pct) > 20) return null;
  return (
    <>
      ; the perp trades <span className="num text-ink-2">{Math.abs(pct).toFixed(1)}%</span> {pct > 0 ? "above" : "below"} spot
    </>
  );
}

function Cell({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-label text-ink-3">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
