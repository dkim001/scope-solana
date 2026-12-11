import styles from "./dossier.module.css";

/** Kept for older imports; the dossier frame lives in dossier.module.css. */
export const WALLET_DESK = styles.page;

/** Same frame as the loaded dossier, so nothing jumps when the data lands. */
export function WalletSkeleton() {
  return (
    <main className={styles.page} aria-busy="true" aria-label="Loading wallet">
      {/* The entity header's shape: plate over the name on phones, beside it from 640px; nothing wider than the column. */}
      <div className="flex flex-col gap-7 sm:gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-col items-start gap-4 sm:flex-row sm:gap-5">
          <div className="skeleton size-14 shrink-0" style={{ borderRadius: 12 }} />
          <div className="w-full min-w-0 space-y-3">
            <div className="skeleton h-9 w-64 max-w-full" />
            <div className="skeleton h-4 w-56 max-w-full" />
            <div className="skeleton h-11 w-80 max-w-full md:h-4" />
          </div>
        </div>
        <div className="min-w-0 space-y-2 lg:flex lg:flex-col lg:items-end">
          <div className="skeleton h-4 w-20" />
          <div className="skeleton h-10 w-64 max-w-full sm:h-11" />
          <div className="skeleton h-5 w-48 max-w-full" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="skeleton h-7 w-full max-w-[760px]" />
        <div className="skeleton h-4 w-72" />
      </div>
      <div className={styles.stats}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton h-7 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <div className="skeleton h-7 w-32" />
          <div className="skeleton h-3 w-full" style={{ borderRadius: 3 }} />
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton h-9 w-full" />
          ))}
        </div>
        <div className="space-y-4">
          <div className="skeleton h-7 w-32" />
          <div className="skeleton aspect-[16/10] w-full" style={{ borderRadius: 4 }} />
        </div>
      </div>
      <div className="space-y-2">
        <div className="skeleton mb-4 h-7 w-32" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-12 w-full" />
        ))}
      </div>
    </main>
  );
}
