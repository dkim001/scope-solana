import Link from "next/link";
import { Suspense } from "react";
import { KOL_SOURCE, KOLS, kolAvatar } from "@/lib/kols";
import { CommandBar, type PaletteKol } from "./command";
import { StuckSentinel } from "./refresher";
import { MarketButton } from "./statusbar";
import { Watchlist } from "./watchlist";

/**
 * The 52px top bar (v5.1): liquid glass, sticky, with the content blurred
 * behind it. Left: the "Scope" wordmark and the five pages as a quiet nav
 * group whose active page sits on a lit fill. Then the search trigger (glass,
 * keyboard hint) and, on the right, the watchlist strip: SOL by default, any
 * coin or Solana token the user adds, each opening a glass card with its 24h
 * chart on hover, focus or tap (watchlist.tsx).
 *
 * Phones (below 768px, the global phone nav contract): the bar keeps the
 * wordmark, a compact "Search" button, a "Market" button (the status bar's
 * items in a sheet) and the compact watchlist (first ticker and a count); the
 * five pages move to the fixed liquid-glass tab bar at the bottom (TabBar,
 * 56px plus the home-indicator inset, published as --mobile-nav-h). The sticky
 * bar stays 52px (plus the top safe-area inset), which the token page's locked
 * desk and sticky tabs rely on. A 1px sentinel under the bar deepens the glass
 * (data-stuck) once the page scrolls.
 *
 * `sol` is accepted for compatibility and ignored: the watchlist replaced the
 * single SOL readout.
 */
/** The tracked KOL list for the palette, trimmed to what it searches. Built once per server process. */
const PALETTE_KOLS: PaletteKol[] = KOLS.map((k) => ({ name: k.name, wallet: k.wallet, twitter: k.twitter, avatar: kolAvatar(k) }));
const KOL_CREDIT = KOLS.length ? `KOL list from ${KOL_SOURCE.name}${KOL_SOURCE.snapshotDate ? `, ${fmtSnapshot(KOL_SOURCE.snapshotDate)}` : ""}` : null;

/** "2026-12-03" -> "3 Dec 2026". Anything else is shown as given. */
function fmtSnapshot(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

const NAV = [
  { id: "solana", href: "/", label: "Solana" },
  { id: "scanner", href: "/scanner", label: "Scanner" },
  { id: "markets", href: "/markets", label: "Markets" },
  { id: "kols", href: "/kols", label: "KOLs" },
] as const;

export function TopBar({ active }: { active?: "markets" | "solana" | "scanner" | "kols"; sol?: boolean }) {
  return (
    <>
      <header className="topbar">
        <Link href="/" className="wordmark" aria-label="Scope, home">
          Scope
        </Link>
        <nav aria-label="Primary" className="tb-nav max-md:hidden">
          {NAV.map((n) => (
            <Link key={n.id} href={n.href} className="navlink" aria-current={active === n.id ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="tb-tools">
          <Suspense
            fallback={
              <span aria-hidden="true" className="search-trigger">
                <span className="st-label max-md:hidden">Search tokens, coins, wallets</span>
                <span className="st-label md:hidden">Search</span>
              </span>
            }
          >
            <CommandBar kols={PALETTE_KOLS} kolCredit={KOL_CREDIT} />
          </Suspense>
          <Suspense
            fallback={
              <span aria-hidden="true" className="tb-btn md:hidden">
                Market
              </span>
            }
          >
            <MarketButton />
          </Suspense>
          <Suspense fallback={<div className="wl" aria-hidden="true" />}>
            <Watchlist />
          </Suspense>
        </div>
      </header>
      <Suspense fallback={null}>
        <StuckSentinel />
      </Suspense>
      <TabBar active={active} />
    </>
  );
}

/**
 * The phone tab bar (below 768px): the five pages as text tabs on liquid glass, fixed to the bottom edge,
 * 56px plus the home-indicator inset. The active page sits on the same lit fill as the desktop nav.
 * Server-rendered links, no client code. Hidden from 768px up (CSS), where the top bar carries the nav.
 */
function TabBar({ active }: { active?: (typeof NAV)[number]["id"] }) {
  return (
    <nav aria-label="Pages" className="tabbar">
      {NAV.map((n) => (
        <Link key={n.id} href={n.href} className="tab" aria-current={active === n.id ? "page" : undefined}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

const FOOTER_PAGES = [
  { href: "/", label: "Solana" },
  { href: "/scanner", label: "Scanner" },
  { href: "/markets", label: "Markets" },
  { href: "/kols", label: "KOLs" },
] as const;

/**
 * Site footer: the four pages, the read-only line, and the data credits (CoinGecko API and
 * GeckoTerminal; the kolscan.io KOL snapshot once the list is in). Whitespace above it, one hairline.
 * Phones drop the page links: the bottom tab bar already carries them.
 */
export function AppFooter() {
  return (
    <footer className="site-foot mt-24 shadow-[inset_0_1px_0_var(--line-hair)] max-md:mt-16">
      <div className="page grid gap-8 py-10 md:grid-cols-[auto_minmax(0,1fr)] md:gap-x-16">
        <div className="grid content-start gap-3">
          <Link href="/" className="wordmark w-fit" aria-label="Scope, home">
            Scope
          </Link>
          <nav aria-label="Footer" className="foot-nav flex flex-wrap gap-x-6 gap-y-2 text-body max-md:hidden">
            {FOOTER_PAGES.map((p) => (
              <Link key={p.href} href={p.href} className="lnk">
                {p.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="grid content-start gap-3 text-label text-ink-3 md:justify-items-end md:text-right">
          <p className="foot-note">
            <span className="font-medium text-ink-2">Read-only.</span> Scope never asks you to connect a wallet. Information, not financial advice.
          </p>
          <p className="foot-credits flex flex-wrap gap-x-6 gap-y-2 md:justify-end">
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="lnk">
              Data by CoinGecko API<span className="go" aria-hidden="true">↗</span>
            </a>
            <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer" className="lnk">
              On-chain data provided by GeckoTerminal<span className="go" aria-hidden="true">↗</span>
            </a>
            {KOL_CREDIT ? (
              <a href={KOL_SOURCE.url} target="_blank" rel="noreferrer" className="lnk">
                {KOL_CREDIT}
                <span className="go" aria-hidden="true">↗</span>
              </a>
            ) : null}
          </p>
        </div>
      </div>
    </footer>
  );
}
