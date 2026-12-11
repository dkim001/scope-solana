import type { ReactNode } from "react";

/** Loading shape for /kols: the head, the sentence, four figures and the first table, in quiet blocks. */
export function KolsSkeleton({ head }: { head: ReactNode }) {
  const bar = "rounded-md bg-[var(--ov-2)]";
  return (
    <div aria-busy="true" aria-label="Loading KOL activity">
      {head}
      <div className="mt-10 max-w-[44ch] space-y-3 max-md:mt-8">
        <div className={`${bar} h-7 w-full`} />
        <div className={`${bar} h-7 w-4/5`} />
        {/* Phones wrap the sentence over about five lines. */}
        <div className={`${bar} h-7 w-full md:hidden`} />
        <div className={`${bar} h-7 w-3/5 md:hidden`} />
      </div>
      <div className="mt-10 grid grid-cols-2 gap-x-8 gap-y-8 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <div className={`${bar} h-[18px] w-28`} />
            <div className={`${bar} mt-3 h-9 w-32`} />
          </div>
        ))}
      </div>
      <div className="mt-20 max-md:mt-12">
        <div className={`${bar} h-8 w-72`} />
        <div className={`${bar} mt-3 h-[22px] w-full max-w-[60ch]`} />
        <div className="mt-10 space-y-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-4">
              <div className={`${bar} size-7`} />
              <div className={`${bar} h-5 flex-1`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
