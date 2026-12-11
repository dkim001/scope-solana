"use client";

import { useState, type ReactNode } from "react";

/**
 * The rest of a list, folded on phones. Under 640px the rows passed in stay
 * hidden behind one full-width 44px button that says how many there are; from
 * 640px up they always show and the button is never drawn. The rows are
 * server-rendered children, so this island holds one boolean and nothing else.
 */
export function MoreRows({ count, noun, list = "ol", children }: { count: number; noun: string; list?: "ol" | "ul"; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const List = list;
  return (
    <>
      <List className={open ? undefined : "max-sm:hidden"}>{children}</List>
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn btn-quiet mt-2 h-11 w-full text-[15px] sm:hidden"
        >
          Show {count} more {noun}
        </button>
      )}
    </>
  );
}
