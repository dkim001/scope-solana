import clsx from "clsx";
import { Coverage, Section } from "@/components/ui/primitives";
import { fmtPct, fmtPrice, fmtUsd } from "@/lib/format";
import { profileCandles, profileSpan, type VolumeProfile } from "@/lib/analysis/volume-profile";

/**
 * Index (in profile.bins, low to high) of the bin holding `price`, computed
 * from the log-spaced bin edges so a price at the window high still lands in
 * the top bin. -1 when the price is outside the profile's range.
 */
export function currentBinIndex(profile: Pick<VolumeProfile, "bins">, price: number): number {
  const n = profile.bins.length;
  if (!n || !(price > 0)) return -1;
  const lo = profile.bins[0].lo;
  const hi = profile.bins[n - 1].hi;
  if (price < lo * (1 - 1e-9) || price > hi * (1 + 1e-9)) return -1;
  const step = (Math.log(hi) - Math.log(lo)) / n;
  return Math.min(n - 1, Math.max(0, Math.floor((Math.log(price) - Math.log(lo)) / step)));
}

/**
 * One zone: a full-width 8px track with the zone's volume filled from the
 * left at its true length (no minimum width), so a quiet zone reads as a
 * short fill on a solid track, never a lone square, capsule or tick column.
 * A zone under 2% of the busiest one (the same floor that trims the profile's
 * range) is the bare track, since a run of 1-7px slivers would read as ticks.
 */
function ZoneBar({ share, poc }: { share: number; poc: boolean }) {
  const p = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 0;
  return (
    <div className="relative h-2 overflow-hidden rounded-[2px] bg-[rgb(255_255_255/0.05)]" aria-hidden>
      {p >= 0.02 ? (
        <i className="absolute inset-y-0 left-0 block" style={{ width: `${p * 100}%`, background: poc ? "var(--color-ink)" : "var(--color-ink-3)" }} />
      ) : null}
    </div>
  );
}

/** Volume-at-price, labeled as where trading happened, not as cost basis. */
export function TradingZones({
  profile,
  price,
  levelSupply,
  levelLabel,
  bare = false,
}: {
  /** Render without the panel frame, for use inside a tabbed panel */
  bare?: boolean;
  profile: VolumeProfile;
  price: number;
  /** report.levelSupply: price times this is the cap level */
  levelSupply: number | null;
  /** report.levelLabel */
  levelLabel: "MC" | "FDV";
}) {
  const lvl = (p: number) => (levelSupply ? fmtUsd(p * levelSupply) : fmtPrice(p));
  const suffix = levelSupply ? ` ${levelLabel}` : "";
  // The span and candle size the profile really covers (the 30-day 4-hour series can fall back to 7 days of hourly candles).
  const span = `the last ${profileSpan(profile)}`;
  const source = profile.intervalSeconds > 0 ? profileCandles(profile) : null;
  const above = profile.shareAbove;
  const share = fmtPct(above * 100, { signed: false, digits: 0 });
  const verdict =
    above > 0.6
      ? `${share} of the volume over ${span} traded above today's price. Many recent buyers are underwater.`
      : above < 0.25
        ? `Only ${share} of the volume over ${span} traded above today's price. Most recent buyers are in profit.`
        : `${share} of the volume over ${span} traded above today's price.`;

  // Show bins top-down (high price first), trimmed to the populated range,
  // always keeping the bin that holds today's price.
  const n = profile.bins.length;
  const bins = [...profile.bins].reverse();
  const curAsc = currentBinIndex(profile, price);
  const cur = curAsc >= 0 ? n - 1 - curAsc : -1;
  const max = Math.max(...bins.map((b) => b.volume));
  let first = bins.findIndex((b) => b.volume > max * 0.02);
  let last = bins.length - 1 - [...bins].reverse().findIndex((b) => b.volume > max * 0.02);
  if (first < 0) first = 0;
  if (cur >= 0) {
    first = Math.min(first, cur);
    last = Math.max(last, cur);
  }
  const visible = bins.slice(first, last + 1);
  // Share of all the profile's volume that traded above each level (bins are high to low), for the row's hover title.
  const total = bins.reduce((sum, b) => sum + b.volume, 0);
  const aboveShare = bins.map((_, i) => (total > 0 ? bins.slice(0, i).reduce((sum, b) => sum + b.volume, 0) / total : 0));

  const body = (
    <div className="grid gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1fr)_220px]">
      <div className="min-w-0" role="img" aria-label={`Volume at each ${levelSupply ? levelLabel : "price"} level over ${span}`}>
        {visible.map((b, i) => {
          const isCurrent = first + i === cur;
          const isPoc = b === profile.poc;
          const showLabel = i % 3 === 0 || isCurrent || isPoc;
          return (
            <div
              key={first + i}
              className={clsx(
                // Phones: 16px rows, so a 30-level profile stays about one screen tall.
                "grid h-5 grid-cols-[72px_minmax(0,1fr)_32px] items-center gap-3 max-md:h-4",
                isCurrent && "shadow-[inset_0_1px_0_var(--color-ink)]",
              )}
              title={`${lvl(b.mid)}${suffix}: ${fmtPct(aboveShare[first + i] * 100, { signed: false, digits: 0 })} of the volume over ${span} traded above this level`}
            >
              <span className={clsx("num num-14 truncate", isCurrent ? "text-ink" : "text-ink-3")}>{showLabel ? lvl(b.mid) : ""}</span>
              <ZoneBar share={max > 0 ? b.volume / max : 0} poc={isPoc} />
              <span className="text-label text-ink-2">{isCurrent ? "Now" : ""}</span>
            </div>
          );
        })}
      </div>
      {/* Phones: the "Show how this is measured" toggle is a 44px target (the Coverage primitive's summary). */}
      <div className="grid content-start max-md:[&_summary]:min-h-11">
      {/* Phones: the levels sit two by two under the profile instead of in one long column. */}
      <dl className="grid gap-4 max-md:grid-cols-2 max-md:gap-x-4">
        <div>
          <dt className="text-label text-ink-3">Most traded level</dt>
          <dd className="num num-15 text-ink">
            {lvl(profile.poc.mid)}
            {suffix}
          </dd>
        </div>
        <div>
          <dt className="text-label text-ink-3">Average traded price</dt>
          <dd className="num num-15 text-ink">
            {lvl(profile.vwap)}
            {suffix}
          </dd>
        </div>
        {profile.supportBelow ? (
          <div>
            <dt className="text-label text-ink-3">Heaviest zone below</dt>
            <dd className="num num-15 text-ink">
              {lvl(profile.supportBelow.mid)}
              {suffix}
            </dd>
          </div>
        ) : null}
        {profile.resistanceAbove ? (
          <div>
            <dt className="text-label text-ink-3">Heaviest zone above</dt>
            <dd className="num num-15 text-ink">
              {lvl(profile.resistanceAbove.mid)}
              {suffix}
            </dd>
          </div>
        ) : null}
      </dl>
        <Coverage>
          Where volume traded over {span}
          {source ? `, from ${source}` : ""}. It shows where recent buyers got in, but it isn&apos;t a holder count. The brightest bar is the most traded level, and
          the line marked Now is today&apos;s price.<span className="max-lg:hidden"> Hover a level to see how much volume traded above it.</span>
        </Coverage>
      </div>
    </div>
  );
  if (bare) {
    return (
      <div className="px-4 py-3">
        <p className="mb-4 text-cell text-ink-2">{verdict}</p>
        {body}
      </div>
    );
  }
  return (
    <Section title="Trading zones" verdict={verdict}>
      {body}
    </Section>
  );
}
