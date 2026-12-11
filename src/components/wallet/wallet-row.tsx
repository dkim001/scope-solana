import Link from "next/link";
import type { ReactNode } from "react";
import { KolAvatar } from "@/components/kols/avatar";
import { kolAvatar, kolAvatarFallback, kolByWallet, kolInitials } from "@/lib/kols/list";
import { monogramOf } from "./fmt";

/**
 * One wallet in a landing list: the initials plate (a tracked KOL's X picture), a name over the short
 * address, an optional note, and Open. Open list rows with one rule, no box.
 * Shared by the examples, the tracked KOLs and Recent (no hooks, so it works
 * on both sides).
 */
export function WalletRow({ href, address, title, note }: { href: string; address: string; title: string | null; note?: ReactNode }) {
  const short = address.length > 13 ? `${address.slice(0, 6)}…${address.slice(-6)}` : address;
  // A tracked KOL's wallet shows their X profile picture in place of the initials.
  const kol = kolByWallet(address);
  return (
    <li>
      <Link
        href={href}
        prefetch={false}
        className="grid min-h-16 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-4 border-b border-line px-2 py-2 transition-colors duration-100 ease-linear hover:bg-[var(--ov-2)] md:grid-cols-[40px_minmax(0,200px)_minmax(0,1fr)_auto] md:gap-6"
      >
        {kol ? (
          <KolAvatar src={kolAvatar(kol)} fallback={kolAvatarFallback(kol)} initials={kolInitials(kol)} size={40} radius={10} />
        ) : (
          <span className="well grid size-10 place-items-center rounded-[10px] text-[15px] font-semibold text-ink-2" aria-hidden="true">
            {monogramOf(address, title)}
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-body font-semibold text-ink">{title ?? short}</span>
          <span className="block truncate font-mono text-label text-ink-3">{short}</span>
        </span>
        <span className="hidden truncate text-body text-ink-3 md:block">{note}</span>
        <span className="lnk text-label font-medium">
          Open<span className="go" aria-hidden="true">↗</span>
        </span>
      </Link>
    </li>
  );
}
