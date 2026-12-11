import clsx from "clsx";
import type { ReactNode } from "react";

/**
 * One quiet "Method" toggle per section: the long provenance and method text
 * folds behind it so the main pages stay short. A native details element, so
 * it works without JavaScript; the summary is a 44px target on touch screens.
 */
export function Method({ children, label = "Method", className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <details className={clsx("group", className)}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-label text-ink-3 underline decoration-ink-4 underline-offset-4 transition-colors hover:text-ink-2 md:min-h-0 [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">{label}</span>
        <span className="hidden group-open:inline">Hide {label.toLowerCase()}</span>
      </summary>
      <div className="mt-3 max-w-[96ch] space-y-2 text-label text-pretty text-ink-3 max-md:mt-1">{children}</div>
    </details>
  );
}
