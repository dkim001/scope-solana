import Link from "next/link";

/**
 * The closing way to the Solana page: one quiet, full-width link with what
 * the page holds, so a reader who came for Solana tokens finds it without
 * hunting the top bar.
 */
export function SolanaBand() {
  return (
    <section aria-label="Solana markets">
      <Link
        href="/"
        prefetch={false}
        className="group flex flex-wrap items-center justify-between gap-x-10 gap-y-4 rounded-[14px] bg-[rgb(255_255_255/0.018)] px-8 py-7 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)] transition-colors duration-150 hover:bg-[var(--ov-2)] focus-visible:shadow-[var(--ring-focus)] max-sm:px-5 max-sm:py-5"
      >
        <span className="min-w-0">
          <span className="block text-[22px] leading-7 font-semibold tracking-[-0.012em] text-ink-hi">Solana markets</span>
          <span className="mt-1.5 block max-w-[70ch] text-[15px] leading-[22px] text-ink-3">
            Solana tokens only: the trenches heat map, trending pools with real 24h candles, new launches and launchpads, screening for rug signals, and what KOL wallets are buying.
          </span>
        </span>
        <span className="inline-flex h-11 items-center gap-3 rounded-[10px] bg-[var(--ov-2)] px-4 text-[15px] font-medium text-ink transition-colors duration-150 group-hover:bg-[var(--ov-3)] group-hover:text-ink-hi">
          Open Solana
          <span aria-hidden className="text-ink-2 transition-transform duration-150 group-hover:translate-x-0.5">
            →
          </span>
        </span>
      </Link>
    </section>
  );
}
