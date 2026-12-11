import "./scanner.css";

/**
 * The board's shape while the first read streams in: the filter row (one Filters button and the status on
 * phones), the column switch under 1024px, and three panes (one under 1024px) of flat placeholder rows.
 * Heights match the loaded board so nothing moves when it arrives.
 */
export function ScannerSkeleton() {
  return (
    <div className="scan-board flex flex-col gap-6 max-sm:gap-5" aria-busy="true" aria-label="Loading the scanner">
      <div className="flex flex-wrap items-center justify-between gap-2 max-md:flex-nowrap">
        <div className="flex flex-wrap items-center gap-2 max-md:hidden">
          <span className="scan-ghost h-9 w-[150px] rounded-[10px]" />
          <span className="scan-ghost h-9 w-[150px] rounded-[10px]" />
          <span className="scan-ghost h-9 w-[150px] rounded-[10px]" />
        </div>
        <span className="scan-ghost h-11 w-[96px] rounded-[10px] md:hidden" />
        <span className="scan-ghost h-9 w-[200px] rounded-[10px] max-md:h-11 max-md:w-[180px]" />
      </div>
      <div className="scan-switch-wrap lg:hidden" aria-hidden="true">
        <span className="scan-ghost block h-full rounded-[14px]" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className={i ? "scan-col max-lg:hidden" : "scan-col"}>
            <div className="scan-head">
              <span className="scan-ghost block h-6 w-[140px] max-lg:hidden" />
              <span className="scan-ghost mt-2 block h-[18px] w-[85%] max-lg:mt-0 max-lg:h-10" />
              <span className="scan-ghost mt-2 block h-5 w-[45%] max-md:mt-1 max-md:h-11" />
            </div>
            <div className="scan-list">
              {Array.from({ length: 7 }, (_, j) => (
                <div key={j} className="scan-card max-sm:gap-3 max-sm:px-4">
                  <span className="scan-ghost h-10 w-10 shrink-0 rounded-[10px]" />
                  <div className="min-w-0 flex-1">
                    <span className="scan-ghost block h-5 w-[55%]" />
                    <span className="scan-ghost mt-2 block h-5 w-[85%]" />
                    <span className="scan-ghost mt-1.5 block h-[18px] w-[65%]" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
