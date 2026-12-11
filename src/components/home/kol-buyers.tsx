"use client";

import { useState } from "react";

/**
 * The KOLs who bought a token, on the home KOL strip. The first two names
 * show with "and N more"; the whole line is one button that opens the full
 * list in place and closes it again, so the names a desktop pointer reads
 * from the hover title are a tap away on a phone too. On phones the line is
 * a 44px button placed last in the row (after the sold and liquidity
 * figures), so its height reads as the gap to the next row rather than a
 * hole inside this one; the island holds one boolean.
 */
export function KolBuyers({ names, lead = 2 }: { names: string[]; lead?: number }) {
  const [open, setOpen] = useState(false);
  const more = names.length - lead;
  if (more <= 0) return <p className="mt-1 truncate text-label text-ink-3 max-sm:order-last max-sm:whitespace-normal max-sm:pb-3">{names.join(", ")}</p>;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((o) => !o)}
      title={open ? undefined : names.join(", ")}
      className="group/buyers mt-1 flex w-full min-w-0 cursor-pointer items-center text-left text-label text-ink-3 max-sm:order-last max-sm:min-h-11"
    >
      {open ? (
        <span className="min-w-0 text-pretty">{names.join(", ")}</span>
      ) : (
        <span className="min-w-0 truncate max-sm:whitespace-normal">
          {names.slice(0, lead).join(", ")} and{" "}
          <span className="text-ink-2 transition-colors duration-100 group-hover/buyers:text-ink">
            <span className="num">{more}</span> more
          </span>
        </span>
      )}
    </button>
  );
}
