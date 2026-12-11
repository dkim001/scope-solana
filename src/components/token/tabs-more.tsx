"use client";

import { useState, type ReactNode } from "react";

/**
 * Phones only (below 1024px): a long table shows its first rows and a
 * "Show all N" button under them, as the hub Markets pane does. Rows past
 * the cap carry `MORE_HIDDEN` (tabs-phone), which hides them until the
 * button is pressed.
 * The desk is untouched: its panes scroll.
 */
export function PhoneMore({
  total,
  cap,
  complete = true,
  children,
}: {
  total: number;
  cap: number;
  /** False when the rows are themselves a cut of a longer list: the button then says "Show N more", not "Show all". */
  complete?: boolean;
  children: ReactNode;
}) {
  const [all, setAll] = useState(false);
  return (
    <div className="group/more" data-all={all}>
      {children}
      {!all && total > cap ? (
        <div className="px-4 pt-1 pb-4 lg:hidden">
          <button type="button" className="btn btn-quiet h-11 w-full" onClick={() => setAll(true)}>
            {/* One text run, so the button's flex gap doesn't widen the spaces around the number. */}
            {complete ? (
              <span>
                Show all <span className="num">{total.toLocaleString("en-US")}</span>
              </span>
            ) : (
              <span>
                Show <span className="num">{(total - cap).toLocaleString("en-US")}</span> more
              </span>
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
