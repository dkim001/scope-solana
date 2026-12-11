"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { CommandInline, type PaletteKol } from "@/components/site/command";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SOL_NAME = /^[a-z0-9][a-z0-9._-]*\.sol$/i;

/**
 * "Open a wallet": the 44px inline search plus an Open button. Enter on a
 * highlighted result is handled by the search itself; the button (or Enter
 * with no result list) opens an address or a .sol name directly. Anything
 * else keeps focus in the field, where token results are listed. The
 * tracked KOL list (built on the server, like the top bar's palette) lets a
 * KOL's name find their wallet here too.
 */
export function OpenWallet({ kols, kolCredit = null }: { kols?: PaletteKol[]; kolCredit?: string | null }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      role="search"
      aria-label="Open a wallet"
      className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const input = form.current?.querySelector("input");
        const q = input?.value.trim() ?? "";
        if (BASE58.test(q)) router.push(`/w/${q}`);
        else if (SOL_NAME.test(q)) router.push(`/go?q=${encodeURIComponent(q.toLowerCase())}`);
        else input?.focus();
      }}
    >
      {/* Phones: a 48px field with 16px type, so iOS doesn't zoom the page on focus. */}
      <div className="min-w-0 flex-1 max-sm:[&_input]:h-12 max-sm:[&_input]:text-[16px]">
        <CommandInline kols={kols} kolCredit={kolCredit} />
      </div>
      {/* Phones: a full-width 48px button under the field. */}
      <button type="submit" className="btn btn-primary h-12 w-full shrink-0 px-5 text-[16px] sm:h-11 sm:w-auto sm:text-[14px]">
        <span className="sm:hidden">Open wallet</span>
        <span className="max-sm:hidden">Open</span>
      </button>
    </form>
  );
}
