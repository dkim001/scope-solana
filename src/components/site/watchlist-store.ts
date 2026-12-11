"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { Quote, QuoteChart } from "@/lib/quotes";

/**
 * The top-bar watchlist (client only): the saved list in localStorage under
 * "scope:watchlist", shared by the ticker strip, its manage panel and the
 * palette's "Add to watchlist". Each entry keeps its key ("cg:<id>" or
 * "sol:<mint>") plus the name, symbol and icon it was added with, so the strip
 * renders before the first quote arrives. Up to 12 entries. The server
 * snapshot is null: the strip renders an empty slot until mounted, so
 * hydration never mismatches.
 */

export type WatchItem = { key: string; symbol: string; name: string; image: string | null };

const STORE_KEY = "scope:watchlist";
export const WATCH_MAX = 12;
const KEY_RE = /^(?:cg:[a-z0-9][a-z0-9-]{0,63}|sol:[1-9A-HJ-NP-Za-km-z]{32,44})$/;
export const SOL_LOGO = "https://coin-images.coingecko.com/coins/images/4128/small/solana.png";
const DEFAULT: WatchItem[] = [{ key: "cg:solana", symbol: "SOL", name: "Solana", image: SOL_LOGO }];

let cache: WatchItem[] | null = null;
const listeners = new Set<() => void>();

function isItem(v: unknown): v is WatchItem {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.key === "string" &&
    KEY_RE.test(o.key) &&
    typeof o.symbol === "string" &&
    typeof o.name === "string" &&
    (o.image === null || (typeof o.image === "string" && /^https:\/\//.test(o.image)))
  );
}

function read(): WatchItem[] {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw == null) return DEFAULT;
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return DEFAULT;
    const seen = new Set<string>();
    return list.filter(isItem).filter((i) => !seen.has(i.key) && seen.add(i.key)).slice(0, WATCH_MAX);
  } catch {
    return DEFAULT;
  }
}

function write(next: WatchItem[]) {
  cache = next;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the list still works for this page view.
  }
  for (const l of listeners) l();
}

function onStorage(e: StorageEvent) {
  if (e.key !== STORE_KEY) return;
  cache = read();
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

const snapshot = () => (cache ??= read());
const serverSnapshot = () => null;

/** The saved list, or null on the server and during hydration. */
export function useWatchlist(): WatchItem[] | null {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

export function addWatch(item: WatchItem): boolean {
  if (!KEY_RE.test(item.key)) return false;
  const list = snapshot();
  if (list.some((i) => i.key === item.key)) return true;
  if (list.length >= WATCH_MAX) return false;
  write([...list, { key: item.key, symbol: item.symbol.slice(0, 16), name: item.name.slice(0, 64), image: item.image && /^https:\/\//.test(item.image) ? item.image : null }]);
  return true;
}

export function removeWatch(key: string) {
  write(snapshot().filter((i) => i.key !== key));
}

/** Moves an entry one place left (-1) or right (1). */
export function moveWatch(key: string, by: -1 | 1) {
  const list = [...snapshot()];
  const i = list.findIndex((x) => x.key === key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  write(list);
}

export function resetWatch() {
  write(DEFAULT);
}

/* ---------- Quotes ---------- */

const quoteCache = new Map<string, Quote>();
const lastFetch = new Map<string, number>();
const quoteListeners = new Set<() => void>();
let quoteVersion = 0;

function putQuotes(list: Quote[]) {
  for (const q of list) quoteCache.set(q.key, q);
  quoteVersion++;
  for (const l of quoteListeners) l();
}

function subscribeQuotes(l: () => void) {
  quoteListeners.add(l);
  return () => quoteListeners.delete(l);
}

export function getCachedQuote(key: string): Quote | undefined {
  return quoteCache.get(key);
}

/** Latest quotes for the given keys, refreshed every 60s while the tab is visible. Failures keep the last quotes. */
export function useQuotes(keys: string[]): { quotes: Map<string, Quote>; failed: boolean } {
  const joined = keys.join(",");
  const [failed, setFailed] = useState(false);
  useSyncExternalStore(subscribeQuotes, () => quoteVersion, () => 0);
  useEffect(() => {
    if (!joined) return;
    let alive = true;
    const load = (force = false) => {
      if (document.visibilityState !== "visible") return;
      // A page change remounts the strip: reuse quotes fetched (or in flight) in the last 25 seconds.
      if (!force && Date.now() - (lastFetch.get(joined) ?? 0) < 25_000) return;
      lastFetch.set(joined, Date.now());
      // Never aborted on unmount: the answer lands in the shared cache for the next page.
      fetch(`/api/quote?ids=${encodeURIComponent(joined)}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: { quotes?: Quote[] }) => {
          putQuotes(Array.isArray(d.quotes) ? d.quotes : []);
          if (alive) setFailed(false);
        })
        .catch(() => {
          lastFetch.delete(joined);
          if (alive) setFailed(true);
        });
    };
    load();
    const id = window.setInterval(() => load(true), 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [joined]);
  const quotes = new Map<string, Quote>();
  for (const k of keys) {
    const q = quoteCache.get(k);
    if (q) quotes.set(k, q);
  }
  return { quotes, failed };
}

type Detail = { quote: Quote | null; chart: QuoteChart | null; failed: boolean; at: number };
const detailCache = new Map<string, Detail>();

const detailInflight = new Set<string>();
const detailListeners = new Set<() => void>();

/** One quote with its 24h chart (the popover). Cached for 60s per key; one request per key at a time. */
export function useQuoteDetail(key: string | null): Detail | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!key) return;
    const onDone = () => bump((n) => n + 1);
    detailListeners.add(onDone);
    const hit = detailCache.get(key);
    const fresh = hit && !hit.failed && Date.now() - hit.at < 60_000;
    if (!fresh && !detailInflight.has(key)) {
      detailInflight.add(key);
      const done = (d: Detail) => {
        detailCache.set(key, d);
        detailInflight.delete(key);
        for (const l of detailListeners) l();
      };
      fetch(`/api/quote?id=${encodeURIComponent(key)}`)
        .then((r) => r.json().then((d: { quote?: Quote | null; chart?: QuoteChart }) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
          const quote = d.quote ?? null;
          if (quote) putQuotes([quote]);
          done({ quote, chart: d.chart ?? null, failed: !ok || !quote, at: Date.now() });
        })
        .catch(() => done({ quote: null, chart: null, failed: true, at: Date.now() }));
    }
    return () => {
      detailListeners.delete(onDone);
    };
  }, [key]);
  return key ? (detailCache.get(key) ?? null) : null;
}

/** Dollar amounts with a T step ("$1.03T"); below a trillion, the shared fmtUsd. */
export function fmtCap(v: number, fmtUsd: (n: number) => string): string {
  return Math.abs(v) >= 1e12 ? `${v < 0 ? "-" : ""}$${(Math.abs(v) / 1e12).toFixed(2)}T` : fmtUsd(v);
}

/** Where an entry opens: Scope's token page for Solana tokens, CoinGecko's coin page otherwise. */
export function hrefOf(key: string, mint: string | null | undefined): { href: string; external: boolean } {
  if (key.startsWith("sol:")) return { href: `/t/${key.slice(4)}`, external: false };
  if (mint) return { href: `/t/${mint}`, external: false };
  return { href: `https://www.coingecko.com/en/coins/${key.slice(3)}`, external: true };
}
