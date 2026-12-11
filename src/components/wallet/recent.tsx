"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SectionHead } from "./section-head";
import { WalletRow } from "./wallet-row";

/**
 * Recent wallets, read from the same localStorage list the search palette
 * keeps ("tell:recent"). Storage can be blocked or cleared, so every read and
 * write is wrapped and the page renders correctly without it.
 */

const KEY = "tell:recent";
const MAX = 6;
const SAFE_HREF = /^\/w\/[1-9A-HJ-NP-Za-km-z]{32,44}$|^\/go\?q=[A-Za-z0-9._%-]+$/;

type Recent = { kind: "token" | "wallet"; href: string; title: string; sub?: string; image?: string | null; mono?: string };

/** Titles that carry no name: what this list and the palette store for a bare address. */
const UNNAMED = new Set(["Wallet", "Open as wallet"]);

function parse(raw: string | null): Recent[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(isRecent);
  } catch {
    return [];
  }
}

function isRecent(v: unknown): v is Recent {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    (o.kind === "token" || o.kind === "wallet") &&
    typeof o.href === "string" &&
    typeof o.title === "string" &&
    (o.mono === undefined || typeof o.mono === "string") &&
    (o.sub === undefined || typeof o.sub === "string")
  );
}

let cacheRaw: string | null | undefined;
let cacheList: Recent[] = [];
const EMPTY: Recent[] = [];

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function snapshot(): Recent[] {
  const raw = readRaw();
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    cacheList = parse(raw);
  }
  return cacheList;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

/** Records this wallet in the recent list when the page opens. Renders nothing. */
export function RememberWallet({ address, name }: { address: string; name: string | null }) {
  useEffect(() => {
    const href = `/w/${address}`;
    if (!SAFE_HREF.test(href)) return;
    try {
      const prev = parse(readRaw());
      // Opened by address after an earlier visit by .sol name: keep that name rather than overwrite it with "Wallet".
      const known = name ?? prev.find((r) => r.kind === "wallet" && (r.mono === address || r.href === href) && !UNNAMED.has(r.title))?.title ?? null;
      const entry: Recent = { kind: "wallet", href, title: known ?? "Wallet", mono: address };
      const rest = prev.filter((r) => r.href !== href && !(r.kind === "wallet" && (r.mono === address || (known != null && r.title === known))));
      window.localStorage.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, MAX)));
    } catch {
      // Storage blocked or full: recents are a convenience only.
    }
  }, [address, name]);
  return null;
}

/** A stored query, decoded; a malformed escape stays as written rather than throwing during render. */
function decoded(q: string): string {
  try {
    return decodeURIComponent(q);
  } catch {
    return q;
  }
}

/** The /w landing's Recent list: wallets opened on this device, hidden when there are none. */
export function RecentWallets() {
  const list = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const wallets = list.filter((r) => r.kind === "wallet" && SAFE_HREF.test(r.href)).slice(0, MAX);
  if (!wallets.length) return null;
  return (
    <section className="min-w-0" aria-labelledby="recent-title">
      <SectionHead id="recent-title" title="Recent" sub="Wallets you opened on this device." />
      <ul className="mt-5 border-t border-line">
        {wallets.map((r) => {
          const mono = r.mono ?? (r.href.startsWith("/go?q=") ? decoded(r.href.slice(6)) : r.href.slice(3));
          const named = !UNNAMED.has(r.title);
          return <WalletRow key={r.href} href={r.href} address={mono || r.title} title={named ? r.title : null} />;
        })}
      </ul>
    </section>
  );
}
