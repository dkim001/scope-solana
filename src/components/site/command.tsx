"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { CoinHit } from "@/lib/quotes";
import { fmtPct, fmtUsd, shortAddress } from "@/lib/format";
import { useIsPhone } from "./sheet";
import { addWatch, fmtCap, SOL_LOGO, useWatchlist, WATCH_MAX, type WatchItem } from "./watchlist-store";

/**
 * Search (spec 4.3): the top-bar trigger and ⌘K palette (CommandBar), and the
 * inline 44px search used on /w and the wallet not-found page (CommandInline).
 * Token results come from /api/search, suggestions from /api/trending, and
 * coins on any chain from CoinGecko's search (/api/quote/search): a coin native
 * to Solana opens Scope's token page, any other opens CoinGecko in a new tab.
 * Recent picks live in localStorage under "tell:recent". The palette also
 * jumps to Scope's pages and, when the server passes the tracked list, to KOL
 * wallets by name or X handle (with their X picture). The preview pane can add
 * the selected token or coin to the top-bar watchlist.
 */

/* ---------- Data ---------- */

type Hit = {
  address: string;
  name: string;
  symbol: string;
  image: string | null;
  /** Market cap, or FDV when the pool has no market cap: `capKind` says which ("mc" or "fdv"); null means the API didn't say */
  marketCap: number | null;
  capKind: "mc" | "fdv" | null;
  change24h: number | null;
  liquidityUsd: number | null;
  volume24h: number | null;
};

type Recent = {
  kind: "token" | "wallet";
  href: string;
  title: string;
  sub?: string;
  image?: string | null;
  mono?: string;
};

type Item = {
  id: string;
  href: string;
  /** Row title at 14/600 */
  title: string;
  /** Inline after the title at 13 ink-3 */
  sub?: string;
  /** Second line in Geist Mono 14 ink-2 (an address or a .sol name) */
  mono?: string;
  /** Mono line in the preview pane, when it differs from the row's (a full address) */
  previewMono?: string;
  /** Larger title in the preview pane, when it differs from the row title */
  previewTitle?: string;
  /** Second line in Geist 13 ink-3 (a page's short descriptor) */
  line?: string;
  image: string | null;
  initials: string;
  /** No letter box when there is no image: the row keeps the icon column empty (Scope's own pages) */
  bare?: boolean;
  /** Live search or trending fields: the only numbers the palette shows */
  hit?: Hit;
  /** 1-based rank in the trending list */
  rank?: number;
  /** What "Recent" remembers. Page rows have none: they are not saved. */
  recent?: Recent;
  /** One quiet line in the preview pane (a page's descriptor, the KOL list credit) */
  note?: string;
  /** Opens off-site in a new tab (a CoinGecko coin page) */
  external?: boolean;
  /** What "Add to watchlist" saves */
  watch?: WatchItem;
};

/** A tracked KOL wallet, passed down from the server (lib/kols snapshot). */
export type PaletteKol = { name: string; wallet: string; twitter: string | null; avatar?: string | null };

type Group = { label: string; aside?: string; items: Item[] };
type Scope = "tokens" | "wallets" | "all";
type SearchResult = { q: string; hits: Hit[]; failed: boolean };
type CoinResult = { q: string; coins: CoinHit[]; failed: boolean };
type Kols = { list: PaletteKol[]; credit: string | null };
const NO_KOLS: Kols = { list: [], credit: null };

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isSolName = (q: string) => /^[a-z0-9][a-z0-9._-]*\.sol$/i.test(q) && q.length > 4;
const RECENT_KEY = "tell:recent";
const RECENT_MAX = 6;
const SAFE_HREF = /^\/(?:t|w)\/[1-9A-HJ-NP-Za-km-z]{32,44}$|^\/go\?q=[A-Za-z0-9._%-]+$/;
const PREFETCH_HREF = /^\/(?:t|w)\/|^\/(?:markets|scanner|kols|w)?$/;

/** Scope's own pages: the palette's "Go to" rows. Descriptors say what the page is, not what it promises. */
const PAGES: { href: string; title: string; line: string; note: string; image: string | null; words: string }[] = [
  { href: "/", title: "Solana", line: "Tokens and pools", note: "Solana tokens and pools", image: SOL_LOGO, words: "solana sol home trending trenches new pools launchpads" },
  { href: "/scanner", title: "Scanner", line: "New and graduating pools, live", note: "New, graduating and graduated Solana pools, live", image: null, words: "scanner scan new pairs pulse trenches graduating migrated bonding pump" },
  { href: "/markets", title: "Markets", line: "Bitcoin and the large caps", note: "All crypto: Bitcoin and the large caps, 24h", image: null, words: "markets crypto bitcoin btc heat map heatmap movers catalysts perps" },
  { href: "/kols", title: "KOLs", line: "Tracked KOL wallets", note: "Tracked KOL wallets and their trades", image: null, words: "kols kol influencers callers wallets" },
];

const SCOPES: { id: Exclude<Scope, "all">; label: string }[] = [
  { id: "tokens", label: "Tokens" },
  { id: "wallets", label: "Wallets" },
];

function asHit(v: unknown): Hit | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.address !== "string" || !BASE58.test(o.address)) return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  return {
    address: o.address,
    name: typeof o.name === "string" ? o.name : "",
    symbol: typeof o.symbol === "string" ? o.symbol : "",
    image: typeof o.image === "string" && /^https:\/\//.test(o.image) ? o.image : null,
    marketCap: n(o.marketCap),
    capKind: o.capKind === "mc" || o.capKind === "fdv" ? o.capKind : null,
    change24h: n(o.change24h),
    liquidityUsd: n(o.liquidityUsd),
    volume24h: n(o.volume24h),
  };
}

/**
 * Search ranking: 24h volume first, stated liquidity only as the tiebreak.
 * Liquidity alone lets a pool with a large stated reserve and almost no
 * trading sit above the real token.
 */
function rankHits(hits: Hit[]): Hit[] {
  return [...hits].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0) || (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
}

const twinKey = (s: string) => s.trim().toLowerCase();

/** Addresses of hits whose name or symbol another hit in the same list shares (a lookalike pair). */
function twinsOf(hits: Hit[]): Set<string> {
  const count = new Map<string, number>();
  const keys = (h: Hit) => [...new Set([twinKey(h.name), twinKey(h.symbol)].filter(Boolean))];
  for (const h of hits) for (const k of keys(h)) count.set(k, (count.get(k) ?? 0) + 1);
  return new Set(hits.filter((h) => keys(h).some((k) => (count.get(k) ?? 0) > 1)).map((h) => h.address));
}

/** "$WIF" -> "wif": case, spacing and a leading "$" don't count when matching what was typed. */
const normQ = (s: string) => s.trim().replace(/^\$+/, "").toLowerCase();

/**
 * One ranked list from the Solana token hits and the CoinGecko coins, so a ticker search opens the
 * token everyone means ("wif" opens dogwifhat, not catwifhat; "bonk" opens Bonk).
 *
 * - A coin whose Solana mint is also a token hit is one row: the token's (it opens Scope's page),
 *   carrying CoinGecko's market cap and rank.
 * - Order: an exact symbol or name match first (case and a leading "$" ignored; a coin's CoinGecko
 *   id also counts), then by size. A CoinGecko-listed row counts its market cap. An unlisted pool's
 *   stated cap or FDV counts only as far as its 24h trading backs it (at most 50x its volume), so a
 *   lookalike with a large stated cap and no trading can't sit above the real token.
 */
function mergeResults(q: string, hits: Hit[], coins: CoinHit[], ranks: Map<string, number>): Item[] {
  const t = normQ(q);
  const byMint = new Map<string, CoinHit>();
  for (const c of coins) if (c.mint && !byMint.has(c.mint)) byMint.set(c.mint, c);
  const twins = twinsOf(hits);
  const rows: { item: Item; exact: boolean; weight: number }[] = [];
  for (const h of hits) {
    const c = byMint.get(h.address);
    const merged: Hit = c
      ? { ...h, image: h.image ?? c.image, marketCap: c.cap ?? h.marketCap, capKind: c.cap != null ? "mc" : h.capKind, change24h: h.change24h ?? c.change24h }
      : h;
    const item = tokenItem(merged, ranks.get(h.address), twins.has(h.address));
    if (c?.rank) item.note = `CoinGecko rank ${c.rank}.`;
    const exact = normQ(h.symbol) === t || normQ(h.name) === t || (!!c && (normQ(c.symbol) === t || c.id === t));
    const weight = c?.cap ?? Math.min(h.marketCap ?? 0, (h.volume24h ?? 0) * 50);
    rows.push({ item, exact, weight });
  }
  const shown = new Set(hits.map((h) => h.address));
  for (const c of coins) {
    if (c.mint && shown.has(c.mint)) continue;
    rows.push({ item: coinItem(c), exact: normQ(c.symbol) === t || normQ(c.name) === t || c.id === t, weight: c.cap ?? 0 });
  }
  // Array.prototype.sort is stable, so equal rows keep the API's own order.
  return rows.sort((a, b) => Number(b.exact) - Number(a.exact) || b.weight - a.weight).map((r) => r.item);
}

/** The cap figure's name: "FDV" when the figure is fully diluted, "Market cap or FDV" when the API didn't say. */
function capWord(h: Hit): string {
  return h.capKind === "fdv" ? "FDV" : h.capKind === "mc" ? "Market cap" : "Market cap or FDV";
}

/** Column head over the cap and 24h columns, honest about what the cap figures are. */
function capAside(hits: (Hit | undefined)[]): string {
  return hits.some((h) => h != null && h.marketCap != null && h.capKind == null) ? "Market cap or FDV, and 24h" : "Market cap and 24h";
}

function hitsOf(d: unknown): Hit[] {
  const list = d && typeof d === "object" ? (d as { hits?: unknown }).hits : null;
  return Array.isArray(list) ? list.map(asHit).filter((h): h is Hit => h != null) : [];
}

function readRecent(): Recent[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(isRecent).slice(0, RECENT_MAX);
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
    SAFE_HREF.test(o.href) &&
    typeof o.title === "string" &&
    (o.sub === undefined || typeof o.sub === "string") &&
    (o.mono === undefined || typeof o.mono === "string") &&
    (o.image === undefined || o.image === null || (typeof o.image === "string" && /^https:\/\//.test(o.image)))
  );
}

function saveRecent(r: Recent) {
  try {
    const list = [r, ...readRecent().filter((x) => x.href !== r.href)].slice(0, RECENT_MAX);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Storage blocked or full: recents are a convenience only.
  }
}

/** Debounced /api/search. `result` belongs to the current query; `last` is the latest result for any query. */
function useSearch(q: string, enabled: boolean) {
  const [last, setLast] = useState<SearchResult | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json().then((d: unknown) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => setLast({ q, hits: rankHits(hitsOf(d)), failed: !ok }))
        .catch(() => {
          if (!ctrl.signal.aborted) setLast({ q, hits: [], failed: true });
        });
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, enabled]);
  return { result: enabled && last?.q === q ? last : null, last: enabled ? last : null };
}

/** Top trending Solana tokens (the API caches for 60s, so reopening is cheap). Null until loaded or on failure. */
function useTrending(enabled: boolean) {
  const [hits, setHits] = useState<Hit[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetch("/api/trending", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => setHits(d ? hitsOf(d).slice(0, 6) : null))
      .catch(() => {});
    return () => ctrl.abort();
  }, [enabled]);
  return enabled ? hits : null;
}

/** Debounced CoinGecko coin search (any chain). Null until the current query has answered. */
function useCoinSearch(q: string, enabled: boolean): CoinResult | null {
  const [last, setLast] = useState<CoinResult | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/quote/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json().then((d: { coins?: CoinHit[] }) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => setLast({ q, coins: Array.isArray(d.coins) ? d.coins.filter((c) => c && typeof c.id === "string") : [], failed: !ok }))
        .catch(() => {
          if (!ctrl.signal.aborted) setLast({ q, coins: [], failed: true });
        });
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, enabled]);
  return enabled && last?.q === q ? last : null;
}

/* ---------- Items ---------- */

const initialsOf = (s: string) => (s.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2) || "?").toUpperCase();

/** A token row. `twin`: another row shares its name or symbol, so the row also carries its short address. */
function tokenItem(hit: Hit, rank: number | undefined, twin = false): Item {
  const href = `/t/${hit.address}`;
  const title = hit.name || hit.symbol || shortAddress(hit.address);
  const sub = hit.symbol && hit.symbol !== title ? hit.symbol : undefined;
  const mono = twin ? shortAddress(hit.address) : undefined;
  return {
    id: `t:${hit.address}`,
    href,
    title,
    sub,
    mono,
    previewMono: twin ? hit.address : undefined,
    image: hit.image,
    initials: initialsOf(hit.symbol || hit.name),
    hit,
    rank,
    recent: { kind: "token", href, title, sub, image: hit.image, mono },
    watch: { key: `sol:${hit.address}`, symbol: hit.symbol, name: hit.name || hit.symbol, image: hit.image },
  };
}

/** A CoinGecko coin row: Scope's token page when the coin is native to Solana, CoinGecko otherwise. */
function coinItem(c: CoinHit): Item {
  const onSolana = !!c.mint;
  const href = onSolana ? `/t/${c.mint}` : `https://www.coingecko.com/en/coins/${c.id}`;
  const hit: Hit = {
    address: c.mint ?? `cg:${c.id}`,
    name: c.name,
    symbol: c.symbol,
    image: c.image,
    marketCap: c.cap,
    capKind: c.cap != null ? "mc" : null,
    change24h: c.change24h,
    liquidityUsd: null,
    volume24h: null,
  };
  return {
    id: `cg:${c.id}`,
    href,
    title: c.name,
    sub: c.symbol && c.symbol !== c.name ? c.symbol : undefined,
    image: c.image,
    initials: initialsOf(c.symbol || c.name),
    hit,
    external: !onSolana,
    note: `${c.rank ? `CoinGecko rank ${c.rank}. ` : ""}${onSolana ? "Native to Solana: opens Scope's token page." : "Not a Solana token: opens CoinGecko in a new tab."}`,
    recent: onSolana ? { kind: "token", href, title: c.name, sub: c.symbol || undefined, image: c.image } : undefined,
    watch: { key: `cg:${c.id}`, symbol: c.symbol, name: c.name, image: c.image },
  };
}

function pageItem(p: (typeof PAGES)[number]): Item {
  return { id: `page:${p.href}`, href: p.href, title: p.title, line: p.line, image: p.image, initials: "", bare: true, note: p.note };
}

function kolItem(k: PaletteKol, credit: string | null): Item {
  const href = `/w/${k.wallet}`;
  const sub = k.twitter ? `@${k.twitter}` : undefined;
  const mono = shortAddress(k.wallet);
  return {
    id: `kol:${k.wallet}`,
    href,
    title: k.name,
    sub,
    mono,
    previewMono: k.wallet,
    image: k.avatar && /^https:\/\//.test(k.avatar) ? k.avatar : null,
    initials: initialsOf(k.name),
    note: credit ?? undefined,
    recent: { kind: "wallet", href, title: k.name, sub, mono },
  };
}

/** Pages whose name or keywords start with the query's words. */
function matchPages(q: string): Item[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return PAGES.filter((p) => {
    const words = `${p.title.toLowerCase()} ${p.words}`.split(/\s+/);
    return terms.every((t) => words.some((w) => w.startsWith(t)));
  }).map(pageItem);
}

/**
 * KOLs whose name or X handle contains the query (case-insensitive): exact matches first, then
 * names or handles that start with it, then the rest. At most 6. `exact` marks a name or handle
 * that equals the query, the only KOL rows allowed above token results.
 */
function matchKols(q: string, kols: Kols): { item: Item; exact: boolean }[] {
  const t = q.toLowerCase().replace(/^@/, "");
  if (t.length < 2 || !kols.list.length) return [];
  const scored: { k: PaletteKol; s: number }[] = [];
  for (const k of kols.list) {
    const name = k.name.toLowerCase();
    const handle = (k.twitter ?? "").toLowerCase().replace(/^@/, "");
    const s =
      name === t || handle === t ? 0 : name.startsWith(t) || handle.startsWith(t) ? 1 : name.includes(t) || handle.includes(t) ? 2 : -1;
    if (s >= 0) scored.push({ k, s });
  }
  return scored
    .sort((a, b) => a.s - b.s || a.k.name.localeCompare(b.k.name))
    .slice(0, 6)
    .map(({ k, s }) => ({ item: kolItem(k, kols.credit), exact: s === 0 }));
}

function recentItem(r: Recent): Item {
  const mint = r.kind === "token" ? /^\/t\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(r.href)?.[1] : undefined;
  return {
    id: `r:${r.href}`,
    href: r.href,
    title: r.title,
    sub: r.sub,
    mono: r.mono,
    image: r.image ?? null,
    initials: initialsOf(r.kind === "token" ? r.sub || r.title : r.mono || r.title),
    recent: r,
    watch: mint ? { key: `sol:${mint}`, symbol: r.sub ?? "", name: r.title, image: r.image ?? null } : undefined,
  };
}

function openItem(as: "token" | "wallet", address: string, match: Hit | undefined, rank: number | undefined): Item {
  const href = `/${as === "token" ? "t" : "w"}/${address}`;
  if (as === "token") {
    const title = match?.name || shortAddress(address);
    return {
      id: "open:token",
      href,
      title: "Open as token",
      sub: match?.symbol || undefined,
      mono: address,
      previewTitle: match?.name || "Open as token",
      image: match?.image ?? null,
      initials: initialsOf(match?.symbol || address),
      hit: match,
      rank: match ? rank : undefined,
      recent: { kind: "token", href, title, sub: match?.symbol || undefined, image: match?.image ?? null, mono: match ? undefined : address },
      watch: { key: `sol:${address}`, symbol: match?.symbol ?? "", name: match?.name || shortAddress(address), image: match?.image ?? null },
    };
  }
  return {
    id: "open:wallet",
    href,
    title: "Open as wallet",
    mono: address,
    image: null,
    initials: initialsOf(address),
    recent: { kind: "wallet", href, title: "Wallet", mono: address },
  };
}

function nameItem(name: string): Item {
  const n = name.toLowerCase();
  const href = `/go?q=${encodeURIComponent(n)}`;
  return {
    id: "open:name",
    href,
    title: "Open wallet",
    mono: n,
    previewTitle: n,
    image: null,
    initials: initialsOf(n),
    recent: { kind: "wallet", href, title: n },
  };
}

/**
 * Groups and an optional message for the current input. Tokens scope: Recent
 * tokens and Trending when empty, token results when typing. Wallets scope:
 * Recent wallets, addresses and .sol names only. "all" (CommandInline): every
 * Recent, token search, addresses and names.
 */
function buildModel(o: {
  q: string;
  scope: Scope;
  result: SearchResult | null;
  last: SearchResult | null;
  trending: Hit[] | null;
  recents: Recent[];
  kols: Kols;
  coins: CoinResult | null;
}): { groups: Group[]; message: string | null } {
  const { q, scope } = o;
  const ranks = new Map((o.trending ?? []).map((h, i) => [h.address, i + 1]));
  const tokens = (hits: Hit[]) => {
    const twins = twinsOf(hits);
    return hits.map((h) => tokenItem(h, ranks.get(h.address), twins.has(h.address)));
  };

  if (BASE58.test(q)) {
    // Paste detection: the token row goes first only when search knows this mint.
    const res = o.result;
    const match = res?.hits.find((h) => h.address === q);
    const token = openItem("token", q, match, ranks.get(q));
    const wallet = openItem("wallet", q, undefined, undefined);
    const groups: Group[] = [{ label: "Address", items: match ? [token, wallet] : [wallet, token] }];
    const others = scope === "wallets" ? [] : (res?.hits ?? []).filter((h) => h.address !== q);
    if (others.length) groups.push({ label: "Tokens", aside: capAside(others), items: tokens(others) });
    return { groups, message: null };
  }

  if (isSolName(q)) return { groups: [{ label: "Wallet", items: [nameItem(q)] }], message: null };

  const kolGroup = (items: Item[]): Group[] => (items.length ? [{ label: "KOL wallets", aside: o.kols.credit ?? undefined, items }] : []);

  if (q.length < 2) {
    const groups: Group[] = [];
    const rec = o.recents.filter((r) => scope === "all" || (scope === "tokens" ? r.kind === "token" : r.kind === "wallet"));
    if (rec.length) groups.push({ label: "Recent", items: rec.map(recentItem) });
    if (scope === "tokens" && o.trending?.length) groups.push({ label: "Trending on Solana", aside: capAside(o.trending), items: tokens(o.trending) });
    // The palette (not the inline search) also offers Scope's pages.
    if (scope !== "all") groups.push({ label: "Go to", items: PAGES.map(pageItem) });
    if (groups.length) return { groups, message: null };
    return { groups, message: "Type a token name, or paste an address or a .sol name." };
  }

  // Typed. Wallets scope: matching pages (palette only), then KOL wallets.
  const pages = scope === "all" ? [] : matchPages(q);
  const pageGroup: Group[] = pages.length ? [{ label: "Go to", items: pages }] : [];
  const kols = matchKols(q, o.kols);
  if (scope === "wallets") {
    const groups = [...pageGroup, ...kolGroup(kols.map((m) => m.item))];
    return {
      groups,
      message: groups.length ? null : "Paste a full wallet address or a .sol name. Switch to Tokens to search by name.",
    };
  }

  // Tokens (and the inline "all" search): the token results hold the first row, so Enter opens the
  // token searched for. Only a KOL whose name or handle IS the query goes above them; pages and the
  // other KOL matches follow the tokens ("bonk" opens BONK, not a KOL whose name contains "Bonk").
  const lead = kolGroup(kols.filter((m) => m.exact).map((m) => m.item));
  const tail = [...pageGroup, ...kolGroup(kols.filter((m) => !m.exact).map((m) => m.item))];
  // Solana tokens and coins on any chain (CoinGecko, palette only) in ONE ranked list (mergeResults): an
  // exact ticker or name match leads ("wif" opens dogwifhat, "eth" Ethereum), then size. The CoinGecko
  // answer belongs to the current query only, so a held-over list never mixes in another query's coins.
  const results = (query: string, hits: Hit[], coins: CoinHit[]): Group[] => {
    const items = mergeResults(query, hits, coins, ranks);
    if (!items.length) return [];
    // One stable head per surface (the list doesn't relabel when the coin answer lands a beat later).
    return [{ label: scope === "all" ? "Solana tokens" : "Tokens and coins", aside: capAside(items.map((i) => i.hit)), items }];
  };
  const res = o.result;
  if (res) {
    const found = results(q, res.failed ? [] : res.hits, scope === "all" ? [] : (o.coins?.coins ?? []));
    if (!found.length)
      return { groups: [...lead, ...tail], message: res.failed ? "Search didn't load. Try again in a moment." : `No Solana tokens or coins match “${q}”.` };
    return { groups: [...lead, ...found, ...tail], message: res.failed ? "Solana token search didn't load, so only CoinGecko coins are listed." : null };
  }
  // Keep the previous results on screen while the next query loads, so the list doesn't flash.
  const prev = o.last;
  if (prev && !prev.failed && prev.hits.length) return { groups: [...lead, ...results(prev.q, prev.hits, []), ...tail], message: null };
  return { groups: [...lead, ...tail], message: "Searching" };
}

function useModel(query: string, scope: Scope, enabled: boolean, recents: Recent[], kols: Kols) {
  const q = query.trim();
  const searchable = enabled && q.length >= 2 && !isSolName(q) && (scope !== "wallets" || BASE58.test(q));
  const { result, last } = useSearch(q, searchable);
  const coins = useCoinSearch(q, enabled && scope === "tokens" && q.length >= 2 && !isSolName(q) && !BASE58.test(q));
  const trending = useTrending(enabled && scope === "tokens");
  const model = useMemo(() => buildModel({ q, scope, result, last, trending, recents, kols, coins }), [q, scope, result, last, trending, recents, kols, coins]);
  const flat = useMemo(() => model.groups.flatMap((g) => g.items), [model.groups]);
  return { ...model, flat };
}

/* ---------- Shared pieces ---------- */

const noopSubscribe = () => () => {};

function isApple(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent);
}

/** "⌘" on Apple devices, "Ctrl" elsewhere. The server snapshot is "⌘", corrected after hydration without a mismatch. */
export function useModKey(): "⌘" | "Ctrl" {
  return useSyncExternalStore(noopSubscribe, () => (isApple() ? "⌘" : "Ctrl"), () => "⌘");
}

function isTyping(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable;
}

/** Signed precision (as ui/figure Signed): one decimal under 100%, none from 100% up. */
function toneOf(v: number): { text: string; tone: string } {
  if (Math.abs(v) < 0.05) return { text: "0.0%", tone: "text-ink-3" };
  return { text: fmtPct(v, { digits: Math.abs(v) >= 100 ? 0 : 1 }), tone: v > 0 ? "text-up" : "text-down" };
}

function Avatar({ src, initials, size }: { src: string | null; initials: string; size: 32 | 48 }) {
  const [broken, setBroken] = useState<string | null>(null);
  const show = src && broken !== src;
  return (
    <span
      className={clsx(
        "grid shrink-0 place-items-center overflow-hidden bg-raised font-medium text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)]",
        size === 32 ? "size-8 rounded-[8px] text-label" : "size-12 rounded-[12px] text-body",
      )}
    >
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote token logos, explicit size
        <img src={src} alt="" width={size} height={size} decoding="async" loading="lazy" className="size-full object-cover" onError={() => setBroken(src)} />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}

function ResultRow({
  item,
  id,
  selected,
  onHover,
  onPick,
}: {
  item: Item;
  id: string;
  selected: boolean;
  onHover: () => void;
  onPick: (newTab: boolean) => void;
}) {
  const h = item.hit;
  const mc = h?.marketCap;
  const ch = h?.change24h != null ? toneOf(h.change24h) : null;
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      onMouseMove={selected ? undefined : onHover}
      onClick={(e) => onPick(e.metaKey || e.ctrlKey)}
      onAuxClick={(e) => {
        if (e.button === 1) onPick(true);
      }}
      className="row mx-2 grid h-[52px] cursor-pointer max-md:h-14 grid-cols-[32px_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-[10px] px-2.5 transition-colors duration-100 ease-linear aria-selected:bg-hover"
    >
      {item.bare && !item.image ? <span aria-hidden="true" /> : <Avatar src={item.image} initials={item.initials} size={32} />}
      <span className="min-w-0">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-cell font-semibold text-ink">{item.title}</span>
          {item.sub ? <span className="min-w-0 shrink-0 truncate text-label text-ink-3">{item.sub}</span> : null}
          {item.external ? (
            <span className="shrink-0 text-label text-ink-3" title="Not a Solana token: opens CoinGecko in a new tab">
              <span className="max-sm:hidden">CoinGecko</span>
              <span className="go" aria-hidden="true">↗</span>
              <span className="sr-only sm:hidden">, opens CoinGecko</span>
            </span>
          ) : null}
        </span>
        {item.mono ? <span className="block truncate font-mono text-cell text-ink-2">{item.mono}</span> : null}
        {item.line ? <span className="block truncate text-label text-ink-3">{item.line}</span> : null}
      </span>
      {h && mc != null ? (
        <span className="num num-14 text-right whitespace-nowrap text-ink-2" aria-label={`${capWord(h)} ${fmtCap(mc, fmtUsd)}`}>
          {h.capKind === "fdv" ? <span className="mr-1.5 font-sans text-label font-medium text-ink-3">FDV</span> : null}
          {fmtCap(mc, fmtUsd)}
        </span>
      ) : (
        <span />
      )}
      {ch ? (
        <span className={clsx("num num-14 min-w-[6ch] text-right", ch.tone)} aria-label={`${ch.text} over 24 hours`}>
          {ch.text}
        </span>
      ) : (
        <span />
      )}
    </div>
  );
}

function ResultGroups({
  groups,
  message,
  idBase,
  active,
  setActive,
  onPick,
  headClass,
}: {
  groups: Group[];
  message: string | null;
  idBase: string;
  active: number;
  setActive: (i: number) => void;
  onPick: (item: Item, newTab: boolean) => void;
  headClass?: string;
}) {
  const offsets = groups.reduce<number[]>((acc, g, i) => [...acc, i === 0 ? 0 : acc[i - 1] + groups[i - 1].items.length], []);
  return (
    <>
      {groups.map((g, gi) => (
        <div key={g.label} role="group" aria-labelledby={`${idBase}-g${gi}`} className="pb-1">
          <div id={`${idBase}-g${gi}`} className={clsx("group flex items-baseline justify-between gap-4 px-[18px] pt-2.5 pb-1.5 text-label font-medium text-ink-3", headClass)}>
            <span>{g.label}</span>
            {g.aside ? (
              <span aria-hidden="true" className="max-sm:hidden">
                {g.aside}
              </span>
            ) : null}
          </div>
          {g.items.map((item, k) => {
            const i = offsets[gi] + k;
            return (
              <ResultRow
                key={item.id}
                id={`${idBase}-o${i}`}
                item={item}
                selected={i === active}
                onHover={() => setActive(i)}
                onPick={(newTab) => onPick(item, newTab)}
              />
            );
          })}
        </div>
      ))}
      {message ? <p className="px-[18px] py-3 text-label text-ink-3">{message}</p> : null}
    </>
  );
}

/** Navigate to an item and remember it. ⌘/Ctrl or middle click opens a new tab. */
function useGo(after?: () => void) {
  const router = useRouter();
  return useCallback(
    (item: Item, newTab: boolean) => {
      if (item.recent) saveRecent(item.recent);
      if (newTab || item.external) window.open(item.href, "_blank", "noopener,noreferrer");
      else router.push(item.href);
      after?.();
    },
    [router, after],
  );
}

/** Prefetch a page once its row has been active for 120ms. */
function usePrefetch(href: string | undefined) {
  const router = useRouter();
  useEffect(() => {
    if (!href || !PREFETCH_HREF.test(href)) return;
    const t = setTimeout(() => router.prefetch(href), 120);
    return () => clearTimeout(t);
  }, [href, router]);
}

function step(active: number, length: number, by: 1 | -1): number {
  if (!length) return 0;
  const from = Math.min(Math.max(active, 0), length - 1);
  return (from + by + length) % length;
}

/* ---------- Palette ---------- */

function WatchButton({ watch }: { watch: WatchItem }) {
  const list = useWatchlist();
  const has = !!list?.some((w) => w.key === watch.key);
  const full = !!list && list.length >= WATCH_MAX;
  return (
    <button type="button" className="wl-btn mt-4 w-fit" disabled={has || full || !list} onClick={() => addWatch(watch)}>
      {has ? "On your watchlist" : full ? "Watchlist full" : "Add to watchlist"}
    </button>
  );
}

function Preview({ item, mod }: { item: Item | null; mod: string }) {
  if (!item) return null;
  const h = item.hit;
  const ch = h?.change24h != null ? toneOf(h.change24h) : null;
  const title = item.previewTitle ?? item.title;
  return (
    <div className="flex h-full min-h-0 flex-col">
      {item.bare && !item.image ? null : <Avatar src={item.image} initials={item.initials} size={48} />}
      <p className="mt-3 text-lead first:mt-0 font-semibold text-ink-hi [overflow-wrap:anywhere]">{title}</p>
      {item.sub && item.sub !== title ? <p className="text-label text-ink-3">{item.sub}</p> : null}
      {item.previewMono ?? item.mono ? <p className="mt-2 font-mono text-cell break-all text-ink-2">{item.previewMono ?? item.mono}</p> : null}
      {h && (h.marketCap != null || ch) ? (
        <dl className="mt-4 grid grid-cols-2 gap-3">
          {h.marketCap != null ? (
            <div>
              <dt className="text-label text-ink-3">{capWord(h)}</dt>
              <dd className="num num-15 text-ink">{fmtCap(h.marketCap, fmtUsd)}</dd>
            </div>
          ) : null}
          {ch ? (
            <div>
              <dt className="text-label text-ink-3">24h</dt>
              <dd className={clsx("num num-15", ch.tone)}>{ch.text}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {item.note ? <p className="mt-3 text-label text-ink-3">{item.note}</p> : null}
      {item.rank ? <p className="mt-4 text-label font-medium text-ink-2">Trending #{item.rank} on Solana, 24h</p> : null}
      {item.watch ? <WatchButton watch={item.watch} /> : null}
      <div className="mt-auto flex flex-col gap-2 pt-4 text-label text-ink-3 max-lg:hidden">
        <span className="flex items-center gap-2">
          <kbd>↵</kbd> Open
        </span>
        <span className="flex items-center gap-2">
          <kbd>{mod === "⌘" ? "⌘↵" : "Ctrl ↵"}</kbd> New tab
        </span>
      </div>
    </div>
  );
}

function Palette({ onClose, kols }: { onClose: () => void; kols: Kols }) {
  const uid = useId();
  const mod = useModKey();
  const phone = useIsPhone();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Exclude<Scope, "all">>("tokens");
  const [active, setActive] = useState(0);
  // Mounted only after a user action, so reading storage here never runs on the server.
  const [recents] = useState<Recent[]>(readRecent);
  const inputRef = useRef<HTMLInputElement>(null);
  const { groups, message, flat } = useModel(query, scope, true, recents, kols);
  const idx = flat.length ? Math.min(active, flat.length - 1) : -1;
  const current = idx >= 0 ? flat[idx] : null;
  const go = useGo(onClose);
  usePrefetch(current?.href);

  useEffect(() => {
    if (idx >= 0) document.getElementById(`${uid}-o${idx}`)?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [idx, uid]);

  // Escape also closes when focus has left the input (a click on the scrim edge, say).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickScope = (s: Exclude<Scope, "all">) => {
    setScope(s);
    setActive(0);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(step(idx, flat.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(step(idx, flat.length, -1));
    } else if (e.key === "Enter") {
      if (!current) return;
      e.preventDefault();
      go(current, e.metaKey || e.ctrlKey);
    } else if (e.key === "Tab") {
      e.preventDefault();
      pickScope(scope === "tokens" ? "wallets" : "tokens");
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return createPortal(
    <>
      <div className="palette-scrim" aria-hidden="true" onMouseDown={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search Scope"
        className="palette lg-glass max-lg:grid-rows-[56px_44px_minmax(0,1fr)] max-md:grid-rows-[auto_48px_minmax(0,1fr)]"
        onKeyDown={onKeyDown}
        // Keep focus in the input when clicking anywhere else in the dialog.
        onMouseDown={(e) => {
          if (e.target !== inputRef.current) e.preventDefault();
        }}
      >
        <input
          ref={inputRef}
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          role="combobox"
          aria-expanded={flat.length > 0}
          aria-controls={`${uid}-list`}
          aria-activedescendant={current ? `${uid}-o${idx}` : undefined}
          aria-autocomplete="list"
          aria-label={scope === "tokens" ? "Search tokens, or paste an address or .sol name" : "Paste a wallet address or .sol name"}
          placeholder={
            phone
              ? scope === "tokens"
                ? "Tokens, coins or an address"
                : "Wallet address or .sol name"
              : scope === "tokens"
                ? "Search Solana tokens and coins, or paste an address"
                : "Paste a wallet address or .sol name"
          }
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          enterKeyHint="go"
          className="col-[1/-1] row-[1/2] min-w-0 caret-ink-hi outline-none placeholder:text-ink-3 max-md:col-[1/2]"
        />
        {/* Phones: the palette is a full-screen sheet with no Escape key, so it carries a Cancel button. */}
        <button type="button" className="pal-cancel col-[2/3] row-[1/2]" onClick={onClose}>
          Cancel
        </button>
        <div role="tablist" aria-label="Search scope" className="scopes tabs-detail col-[1/2] row-[2/3] max-md:col-[1/-1]">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              tabIndex={-1}
              aria-selected={scope === s.id}
              onClick={() => pickScope(s.id)}
              className="aria-selected:shadow-[inset_0_-2px_0_var(--color-ink)]"
            >
              {s.label}
            </button>
          ))}
        </div>
        <div
          id={`${uid}-list`}
          role="listbox"
          aria-label="Results"
          className="list col-[1/2] row-[3/4] min-h-0 overscroll-contain max-md:col-[1/-1]"
          // Phones: scrolling the results puts the keyboard away, as native search screens do.
          onTouchMove={() => {
            if (document.activeElement === inputRef.current) inputRef.current?.blur();
          }}
        >
          <ResultGroups groups={groups} message={message} idBase={uid} active={idx} setActive={setActive} onPick={go} />
        </div>
        <aside aria-label="Selected result" className="preview col-[2/3] row-[2/4] min-h-0 max-[860px]:hidden">
          <Preview item={current} mod={mod} />
        </aside>
        <footer className="col-[1/-1] row-[4/5] max-lg:hidden">
          <span className="flex items-center gap-1.5">
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            <span className="ml-0.5">Move</span>
          </span>
          <span className="flex items-center gap-2">
            <kbd>↵</kbd> Open
          </span>
          <span className="flex items-center gap-2">
            <kbd>Tab</kbd> Scope
          </span>
          <span className="flex items-center gap-2">
            <kbd>esc</kbd> Close
          </span>
        </footer>
      </div>
    </>,
    document.body,
  );
}

/**
 * The top-bar search trigger (spec 4.1) and the palette it opens. Opens on
 * click, ⌘K / Ctrl K (anywhere), or "/" (not while typing in a field).
 * Below 640px the trigger is a short "Search" button.
 */
export function CommandBar({ className, kols, kolCredit = null }: { className?: string; kols?: PaletteKol[]; kolCredit?: string | null }) {
  const [open, setOpen] = useState(false);
  const kolModel = useMemo<Kols>(() => (kols?.length ? { list: kols, credit: kolCredit } : NO_KOLS), [kols, kolCredit]);
  const mod = useModKey();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  const show = useCallback(() => {
    if (open) return;
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    const to = restoreRef.current ?? triggerRef.current;
    restoreRef.current = null;
    // After the palette unmounts, so focus doesn't land on a node being removed.
    requestAnimationFrame(() => {
      if (to?.isConnected) to.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.defaultPrevented) return;
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.shiftKey) {
        e.preventDefault();
        if (open) close();
        else show();
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !open && !isTyping(e.target)) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, show, close]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={show}
        aria-label="Search Solana tokens, coins, wallets and addresses"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Meta+K Control+K /"
        className={clsx("search-trigger", className)}
      >
        <span className="st-label max-sm:hidden">
          <span className="text-ink-2">Search</span> tokens, coins, wallets
        </span>
        <span className="st-label text-ink-2 sm:hidden">Search</span>
        <span className="st-keys max-lg:hidden" aria-hidden="true">
          <kbd>{mod === "⌘" ? "⌘" : "Ctrl"}</kbd>
          <kbd>K</kbd>
        </span>
      </button>
      {open ? <Palette onClose={close} kols={kolModel} /> : null}
    </>
  );
}

/* ---------- Inline ---------- */

/**
 * Inline search (on /w and the wallet not-found page): a 44px, radius-10 well
 * input with a Geist Mono placeholder. Results open beneath it: Recent when
 * empty, tokens by name, and "Open as token" / "Open as wallet" for a pasted
 * address (token first only when search knows the mint).
 */
export function CommandInline({ autoFocus = false, kols, kolCredit = null }: { autoFocus?: boolean; kols?: PaletteKol[]; kolCredit?: string | null }) {
  const uid = useId();
  const kolModel = useMemo<Kols>(() => (kols?.length ? { list: kols, credit: kolCredit } : NO_KOLS), [kols, kolCredit]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [recents, setRecents] = useState<Recent[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const { groups, message, flat } = useModel(query, "all", open, recents, kolModel);
  const idx = flat.length ? Math.min(active, flat.length - 1) : -1;
  const current = idx >= 0 ? flat[idx] : null;
  const closeList = useCallback(() => setOpen(false), []);
  const go = useGo(closeList);
  usePrefetch(open ? current?.href : undefined);
  const visible = open && (groups.length > 0 || (message != null && query.trim().length > 0));

  const openList = () => {
    if (!open) setRecents(readRecent());
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (visible && idx >= 0) document.getElementById(`${uid}-o${idx}`)?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [visible, idx, uid]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      openList();
      setActive(step(idx, flat.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(step(idx, flat.length, -1));
    } else if (e.key === "Enter") {
      if (!current || !visible) return;
      e.preventDefault();
      go(current, e.metaKey || e.ctrlKey);
    } else if (e.key === "Escape") {
      if (open) e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          openList();
        }}
        onFocus={openList}
        onClick={openList}
        onKeyDown={onKeyDown}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={visible}
        aria-controls={`${uid}-list`}
        aria-activedescendant={visible && current ? `${uid}-o${idx}` : undefined}
        aria-autocomplete="list"
        aria-label="Search tokens, or paste a wallet address or .sol name"
        placeholder="Paste a wallet address or .sol name"
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        enterKeyHint="go"
        className="h-11 w-full min-w-0 rounded-[10px] bg-well px-3.5 text-body text-ink caret-ink-hi shadow-[inset_0_0_0_1px_var(--color-line)] transition-shadow duration-100 ease-linear outline-none placeholder:font-mono placeholder:text-cell placeholder:text-ink-3 hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)] focus-visible:shadow-[inset_0_0_0_1px_var(--color-line-hot)]"
      />
      <div
        id={`${uid}-list`}
        role="listbox"
        aria-label="Results"
        hidden={!visible}
        onMouseDown={(e) => e.preventDefault()}
        className="lg-glass absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-[min(400px,60vh)] overflow-y-auto overscroll-contain rounded-[14px] py-1.5"
      >
        {visible ? <ResultGroups groups={groups} message={message} idBase={uid} active={idx} setActive={setActive} onPick={go} /> : null}
      </div>
    </div>
  );
}
