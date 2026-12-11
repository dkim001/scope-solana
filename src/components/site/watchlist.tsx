"use client";

import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CoinHit, Quote } from "@/lib/quotes";
import { MiniCandles } from "@/components/ui/mini-candles";
import { Sparkline } from "@/components/ui/viz";
import { fmtPct, fmtPrice, fmtUsd, shortAddress } from "@/lib/format";
import { Sheet, useIsPhone } from "./sheet";
import {
  addWatch,
  fmtCap,
  getCachedQuote,
  hrefOf,
  moveWatch,
  removeWatch,
  resetWatch,
  useQuoteDetail,
  useQuotes,
  useWatchlist,
  WATCH_MAX,
  type WatchItem,
} from "./watchlist-store";

/**
 * Top-right watchlist (v5.1): a strip of tickers (icon, symbol, price, 24h
 * change), SOL by default. Hovering, focusing or tapping a ticker opens a glass
 * card with its 24h candles, market cap, volume, a Copy contract button for
 * Solana tokens and links to Scope's token page or CoinGecko. The trailing
 * button ("+", or "+N" when tickers don't fit) opens the manage panel: search
 * CoinGecko coins and Solana tokens, paste a mint or a CoinGecko link, remove
 * or reorder. Saved in this browser (watchlist-store).
 *
 * Fit: the strip is a one-line flex row that wraps into a clipped second line,
 * so a ticker that doesn't fit whole is never cut in half; wrapped tickers are
 * hidden from focus and counted into "+N".
 *
 * Phones (below 768px): the strip shows the first ticker and a count ("+N",
 * or "+" with one item). Tapping the ticker opens its quote as a bottom sheet
 * (price, 24h candles, cap and volume, Copy contract, Open, Remove); tapping
 * the count opens the manage sheet, with 44px buttons and a 16px search field
 * (no zoom on iOS).
 */

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function signed(v: number | null | undefined): { text: string; tone: string } | null {
  if (v == null || !Number.isFinite(v)) return null;
  if (Math.abs(v) < 0.05) return { text: "0.0%", tone: "text-ink-3" };
  return { text: fmtPct(v, { digits: Math.abs(v) >= 100 ? 0 : 1 }), tone: v > 0 ? "text-up" : "text-down" };
}

function utc(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

export function Icon({ src, label, size = 20 }: { src: string | null | undefined; label: string; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const show = src && broken !== src;
  const letter = (label.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 1) || "?").toUpperCase();
  return (
    <span className="wl-icon" style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }} aria-hidden="true">
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote token logo, explicit size
        <img src={src} alt="" width={size} height={size} decoding="async" onError={() => setBroken(src)} />
      ) : (
        <span style={{ fontSize: Math.max(13, Math.round(size * 0.5)) }}>{letter}</span>
      )}
    </span>
  );
}

/* ---------- Strip ---------- */

export function Watchlist() {
  const list = useWatchlist();
  const phone = useIsPhone();
  const keys = useMemo(() => (list ?? []).map((i) => i.key), [list]);
  const { quotes } = useQuotes(keys);
  const rowRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(0);
  const [open, setOpen] = useState<{ key: string; el: HTMLElement } | null>(null);
  const openKey = open?.key ?? null;
  const [pinned, setPinned] = useState(false);
  const [manageEl, setManageEl] = useState<HTMLElement | null>(null);
  const timers = useRef<{ open?: number; close?: number }>({});

  // Count the tickers that wrapped onto the clipped second line, and take them out of the tab order.
  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    // Phones show one ticker and count the rest themselves: nothing to measure.
    if (row.dataset.phone != null) {
      for (const el of Array.from(row.children)) el.removeAttribute("data-off");
      setHidden(0);
      return;
    }
    let n = 0;
    const w = row.clientWidth;
    for (const el of Array.from(row.children) as HTMLElement[]) {
      // Wrapped onto the clipped line, or a lone ticker wider than the room left (it would be cut).
      const off = el.offsetTop > 6 || el.offsetLeft < -0.5 || el.offsetLeft + el.offsetWidth > w + 0.5;
      if (off) n++;
      if (off) el.setAttribute("data-off", "");
      else el.removeAttribute("data-off");
    }
    setHidden(n);
  }, []);

  useLayoutEffect(() => {
    measure();
  });

  const ready = list != null;
  useEffect(() => {
    const row = rowRef.current;
    if (!ready || !row || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(row);
    return () => ro.disconnect();
  }, [measure, ready]);

  const clearTimers = () => {
    window.clearTimeout(timers.current.open);
    window.clearTimeout(timers.current.close);
  };

  const openSoon = (key: string, el: HTMLElement, ms = 90) => {
    clearTimers();
    if (pinned && openKey && openKey !== key) setPinned(false);
    timers.current.open = window.setTimeout(() => setOpen({ key, el }), openKey ? 0 : ms);
  };

  const closeSoon = () => {
    if (pinned) return;
    clearTimers();
    timers.current.close = window.setTimeout(() => setOpen(null), 180);
  };

  const close = useCallback(() => {
    window.clearTimeout(timers.current.open);
    window.clearTimeout(timers.current.close);
    setOpen(null);
    setPinned(false);
  }, []);

  useEffect(() => () => clearTimers(), []);

  if (!list) return <div className="wl" aria-hidden="true" />;

  const openItem = openKey ? list.find((i) => i.key === openKey) : undefined;
  const shown = phone ? list.slice(0, 1) : list;
  const extra = phone ? Math.max(0, list.length - 1) : hidden;

  return (
    <div className="wl" role="group" aria-label="Watchlist">
      <div ref={rowRef} className="wl-row" data-phone={phone ? "" : undefined}>
        {shown.map((item) => {
          const q = quotes.get(item.key);
          const ch = signed(q?.change24h);
          const price = q?.price != null ? fmtPrice(q.price) : null;
          return (
            <button
              key={item.key}
              type="button"
              className="wl-tick"
              aria-expanded={openKey === item.key}
              aria-haspopup="dialog"
              aria-label={`${item.symbol || item.name}${price ? ` ${price}` : ""}${ch ? `, ${ch.text} over 24 hours` : ""}. Show details`}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") openSoon(item.key, e.currentTarget);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") closeSoon();
              }}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) openSoon(item.key, e.currentTarget, 0);
              }}
              onClick={(e) => {
                clearTimers();
                if (openKey === item.key && pinned) close();
                else {
                  setOpen({ key: item.key, el: e.currentTarget });
                  setPinned(true);
                }
              }}
            >
              <Icon src={q?.image ?? item.image} label={item.symbol || item.name} size={18} />
              <span className="wl-sym">{(q?.symbol || item.symbol || item.name).slice(0, 8)}</span>
              {price ? <span className="wl-price num">{price}</span> : <span className="wl-price wl-wait" aria-hidden="true" />}
              {ch ? <span className={clsx("wl-ch num", ch.tone)}>{ch.text}</span> : null}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="wl-more"
        aria-haspopup="dialog"
        aria-expanded={manageEl != null}
        aria-label={extra ? `${extra} more in the watchlist. Manage watchlist` : "Add to the watchlist"}
        title={extra ? "More tickers, and manage the watchlist" : "Add a coin or token to the watchlist"}
        onClick={(e) => {
          close();
          const el = e.currentTarget;
          setManageEl((v) => (v ? null : el));
        }}
      >
        {extra ? `+${extra}` : "+"}
      </button>
      {openItem ? (
        <QuoteCard
          item={openItem}
          phone={phone}
          anchor={open?.el ?? null}
          onEnter={clearTimers}
          onLeave={closeSoon}
          onClose={close}
          onRemove={() => {
            removeWatch(openItem.key);
            close();
          }}
        />
      ) : null}
      {manageEl ? <ManagePanel anchor={manageEl} phone={phone} list={list} quotes={quotes} onClose={() => setManageEl(null)} /> : null}
    </div>
  );
}

/* ---------- Positioning ---------- */

function usePlacement(anchor: HTMLElement | null, width: number, align: "start" | "end" = "start") {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const w = Math.min(width, vw - 24);
      const want = align === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
      setPos({ top: Math.round(r.bottom + 8), left: Math.round(Math.max(12, Math.min(want, vw - w - 12))) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
    };
  }, [anchor, width, align]);
  return pos;
}

function useDismiss(refs: React.RefObject<HTMLElement | null>[], anchor: HTMLElement | null, onClose: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchor?.contains(t)) return;
      if (refs.some((r) => r.current?.contains(t))) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        anchor?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [refs, anchor, onClose, enabled]);
}

/**
 * Clipboard write with a fallback for browsers that refuse the async API (permission denied, a non-secure
 * origin, some in-app browsers): a hidden textarea inside `host` (the card, so focus never leaves it) and
 * execCommand("copy"). Focus goes back to `back` afterwards. False when both routes fail.
 */
async function copyText(text: string, host: HTMLElement | null, back: HTMLElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fall through to the textarea route.
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.setAttribute("aria-hidden", "true");
    Object.assign(ta.style, { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", opacity: "0", pointerEvents: "none" });
    (host ?? document.body).appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    back?.focus({ preventScroll: true });
    return ok;
  } catch {
    return false;
  }
}

/* ---------- Quote card ---------- */

function QuoteCard({
  item,
  phone = false,
  anchor,
  onEnter,
  onLeave,
  onClose,
  onRemove,
}: {
  item: WatchItem;
  /** Render as a bottom sheet (phones) instead of a card under the ticker */
  phone?: boolean;
  anchor: HTMLElement | null;
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const ref = useRef<HTMLDivElement>(null);
  const refs = useMemo(() => [ref], []);
  const pos = usePlacement(phone ? null : anchor, 320);
  const detail = useQuoteDetail(item.key);
  const q: Quote | undefined = detail?.quote ?? getCachedQuote(item.key);
  const chart = detail?.chart ?? null;
  useDismiss(refs, anchor, onClose, !phone);
  // "manual": both clipboard routes failed, so the full address is shown and selected for a hand copy.
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const addrRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (copy !== "copied") return;
    const t = window.setTimeout(() => setCopy("idle"), 1400);
    return () => window.clearTimeout(t);
  }, [copy]);
  useEffect(() => {
    if (copy !== "manual" || !addrRef.current) return;
    try {
      const range = document.createRange();
      range.selectNodeContents(addrRef.current);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } catch {
      // Selection unavailable: the full address is still on screen.
    }
  }, [copy]);

  if (!pos && !phone) return null;
  const loading = !detail && !q;
  const ch = signed(q?.change24h);
  const mint = q?.mint ?? (item.key.startsWith("sol:") ? item.key.slice(4) : null);
  const go = hrefOf(item.key, mint);
  const name = q?.name || item.name;
  const symbol = q?.symbol || item.symbol;
  const capWord = q?.capKind === "fdv" ? "FDV" : "Market cap";
  const source = q?.source ?? (item.key.startsWith("sol:") ? "CoinGecko onchain" : "CoinGecko");
  const cgHref = item.key.startsWith("cg:") ? `https://www.coingecko.com/en/coins/${item.key.slice(3)}` : mint ? `https://www.geckoterminal.com/solana/tokens/${mint}` : null;

  const ident = (
    <div className="flex min-w-0 items-center gap-3">
      <Icon src={q?.image ?? item.image} label={symbol || name} size={36} />
      <div className="min-w-0 flex-1">
        <p id={`${uid}-t`} className="truncate text-[15px] leading-5 font-semibold text-ink-hi">
          {name}
        </p>
        <p className="truncate text-label text-ink-3">
          {symbol}
          {q?.rank ? `, rank ${q.rank}` : ""}
          {item.key.startsWith("sol:") ? ", Solana token" : ""}
        </p>
      </div>
    </div>
  );
  const chartW = phone ? 340 : 286;
  const chartH = phone ? 128 : 76;

  const body = (
    <>
      <div className={clsx("flex items-baseline gap-3", phone ? "mt-1" : "mt-4")}>
        {q?.price != null ? (
          <span className="num num-28 text-ink-hi">{fmtPrice(q.price)}</span>
        ) : loading ? (
          <span className="block h-8 w-32 rounded-[8px] skeleton" aria-hidden="true" />
        ) : (
          <span className="text-body text-ink-3">Price didn&rsquo;t load</span>
        )}
        {ch ? (
          <span className={clsx("num num-15", ch.tone)}>
            {ch.text}
            <span className="ml-1.5 font-sans text-label text-ink-3">24h</span>
          </span>
        ) : null}
      </div>

      <div className="wl-chart mt-3" aria-busy={!detail}>
        {chart?.status === "ok" && chart.candles.length >= 3 ? (
          <MiniCandles
            candles={chart.candles}
            width={chartW}
            height={chartH}
            slots={chart.grain === "hourly candles" ? 25 : 48}
            className="block w-full"
            label={`${symbol}, 24h, ${chart.grain}`}
          />
        ) : chart?.status === "ok" && chart.line.length >= 3 ? (
          <Sparkline points={chart.line} width={chartW} height={chartH} fluid className="block w-full" />
        ) : detail ? (
          <p className="grid place-items-center text-label text-ink-3" style={{ height: chartH }}>
            The 24h chart didn&rsquo;t load.
          </p>
        ) : (
          <span className="block w-full rounded-[8px] skeleton" style={{ height: chartH }} aria-hidden="true" />
        )}
      </div>
      <p className="mt-1.5 text-label text-ink-3">{chart?.grain ? `24h, ${chart.grain}` : "24h"}</p>

      {/* A figure the quote doesn't carry is left out, not printed as a placeholder. */}
      {loading ? (
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3" aria-hidden="true">
          <span className="block h-10 rounded-[8px] skeleton" />
          <span className="block h-10 rounded-[8px] skeleton" />
        </div>
      ) : q?.cap != null || q?.volume24h != null ? (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
          {q?.cap != null ? (
            <div>
              <dt className="text-label text-ink-3">{capWord}</dt>
              <dd className="num num-15 text-ink">{fmtCap(q.cap, fmtUsd)}</dd>
            </div>
          ) : null}
          {q?.volume24h != null ? (
            <div>
              <dt className="text-label text-ink-3">Volume 24h</dt>
              <dd className="num num-15 text-ink">{fmtCap(q.volume24h, fmtUsd)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {mint ? (
        <>
          <div className="wl-contract mt-4">
            {copy === "manual" ? (
              <span ref={addrRef} className="min-w-0 font-mono text-cell break-all text-ink select-all">
                {mint}
              </span>
            ) : (
              <span className="min-w-0 truncate font-mono text-cell text-ink-2" title={mint}>
                {shortAddress(mint, 6)}
              </span>
            )}
            <button
              type="button"
              className="wl-btn"
              onClick={async (e) => {
                const ok = await copyText(mint, ref.current, e.currentTarget);
                setCopy(ok ? "copied" : "manual");
              }}
            >
              {copy === "copied" ? "Copied" : "Copy contract"}
            </button>
          </div>
          <p className="sr-only" aria-live="polite">
            {copy === "copied" ? "Contract address copied" : copy === "manual" ? "Couldn’t copy, address selected" : ""}
          </p>
          {copy === "manual" ? <p className="mt-1.5 text-label text-ink-3">Couldn&rsquo;t copy, address selected. Copy it by hand.</p> : null}
        </>
      ) : null}

      {/* Phones: the primary action takes its own full-width row, the rest share the row under it. */}
      <div className={clsx("flex items-center gap-2", phone ? "mt-5 flex-wrap" : "mt-4")}>
        {go.external ? (
          <a href={go.href} target="_blank" rel="noreferrer" className={clsx("wl-btn wl-btn-primary flex-1", phone && "basis-full")} onClick={onClose}>
            Open on CoinGecko<span aria-hidden="true">&nbsp;↗</span>
          </a>
        ) : (
          <Link href={go.href} prefetch={false} className={clsx("wl-btn wl-btn-primary flex-1", phone && "basis-full")} onClick={onClose}>
            Open in Scope
          </Link>
        )}
        {!go.external && cgHref ? (
          <a href={cgHref} target="_blank" rel="noreferrer" className={clsx("wl-btn", phone && "flex-1")} onClick={onClose}>
            {item.key.startsWith("cg:") ? "CoinGecko" : "GeckoTerminal"}
            <span aria-hidden="true">&nbsp;↗</span>
          </a>
        ) : null}
        <button type="button" className={clsx("wl-btn", phone && "flex-1")} onClick={onRemove}>
          Remove
        </button>
      </div>
      <p className="mt-3 text-label text-ink-3">
        {source}
        {q?.asOf ? `, ${utc(q.asOf)}` : ""}
        {detail?.failed && !q ? ". Quote didn’t load." : ""}
      </p>
    </>
  );

  if (phone) {
    return (
      <Sheet label={name} title={ident} onClose={onClose} className="wl-sheet">
        <div ref={ref}>{body}</div>
      </Sheet>
    );
  }

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={`${uid}-t`}
      className="lg-glass wl-card"
      style={{ top: pos?.top, left: pos?.left }}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onEnter();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") onLeave();
      }}
    >
      {ident}
      {body}
    </div>,
    document.body,
  );
}

/* ---------- Manage panel ---------- */

type TokenHit = { address: string; name: string; symbol: string; image: string | null; marketCap: number | null; change24h: number | null };
type Found = { q: string; tokens: TokenHit[]; coins: CoinHit[]; failed: boolean };

function coinIdFromPaste(s: string): string | null {
  const m = /coingecko\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?coins\/([a-z0-9-]+)/i.exec(s);
  return m ? m[1].toLowerCase() : null;
}

function useFind(q: string): Found | null {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    const term = coinIdFromPaste(q) ?? q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      const isMint = BASE58.test(term);
      const tokenReq = fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("search"))))
        .then((d: { hits?: TokenHit[] }) => (Array.isArray(d.hits) ? d.hits.filter((h) => h && BASE58.test(h.address)) : []));
      const coinReq = isMint
        ? Promise.resolve<CoinHit[]>([])
        : fetch(`/api/quote/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error("coins"))))
            .then((d: { coins?: CoinHit[] }) => (Array.isArray(d.coins) ? d.coins : []));
      Promise.allSettled([tokenReq, coinReq]).then(([a, b]) => {
        if (ctrl.signal.aborted) return;
        setFound({
          q,
          tokens: a.status === "fulfilled" ? a.value.slice(0, 5) : [],
          coins: b.status === "fulfilled" ? b.value.slice(0, 6) : [],
          failed: a.status === "rejected" && b.status === "rejected",
        });
      });
    }, 200);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);
  return found && found.q === q ? found : null;
}

function ManagePanel({
  anchor,
  phone = false,
  list,
  quotes,
  onClose,
}: {
  anchor: HTMLElement | null;
  /** Render as a bottom sheet (phones) instead of a panel under the button */
  phone?: boolean;
  list: WatchItem[];
  quotes: Map<string, Quote>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const refs = useMemo(() => [ref], []);
  const pos = usePlacement(phone ? null : anchor, 400, "end");
  const [q, setQ] = useState("");
  const found = useFind(q);
  const term = q.trim();
  useDismiss(refs, anchor, onClose, !phone);
  const keys = new Set(list.map((i) => i.key));
  const full = list.length >= WATCH_MAX;

  if (!pos && !phone) return null;

  const pastedMint = BASE58.test(term) ? term : null;
  const coinMints = new Set((found?.coins ?? []).map((c) => c.mint).filter(Boolean));
  const tokens = (found?.tokens ?? []).filter((t) => !coinMints.has(t.address) || t.address === pastedMint);

  const addRow = (key: string, item: Omit<WatchItem, "key">, sub: string, figs: { cap: number | null; ch: number | null }) => {
    const has = keys.has(key);
    const ch = signed(figs.ch);
    return (
      <li key={key} className="wl-row-item">
        <Icon src={item.image} label={item.symbol || item.name} size={28} />
        <span className="min-w-0">
          <span className="block truncate text-cell font-semibold text-ink">{item.name || item.symbol}</span>
          <span className="block truncate text-label text-ink-3">{sub}</span>
        </span>
        <span className="text-right">
          {figs.cap != null ? <span className="num num-13 block text-ink-2">{fmtCap(figs.cap, fmtUsd)}</span> : null}
          {ch ? <span className={clsx("num num-13 block", ch.tone)}>{ch.text}</span> : null}
        </span>
        <button
          type="button"
          className="wl-btn"
          disabled={has || full}
          onClick={() => {
            addWatch({ key, ...item });
          }}
        >
          {has ? "Added" : "Add"}
        </button>
      </li>
    );
  };

  const body = (
    <>
      <input
        // Phones: no autofocus, so the keyboard doesn't cover the list the sheet opened to show.
        autoFocus={!phone}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search a coin, or paste a Solana mint"
        aria-label="Search a coin or token to add, or paste a Solana mint or a CoinGecko link"
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        enterKeyHint="search"
        className={clsx("wl-input", phone ? "mt-1" : "mt-3")}
      />
      <div className="wl-scroll mt-2">
        {term.length < 2 ? (
          list.length ? (
            <ul aria-label="On your watchlist">
              {list.map((item, i) => {
                const qq = quotes.get(item.key);
                const ch = signed(qq?.change24h);
                const go = hrefOf(item.key, qq?.mint);
                return (
                  <li key={item.key} className="wl-row-item">
                    <Icon src={qq?.image ?? item.image} label={item.symbol || item.name} size={28} />
                    {go.external ? (
                      <a href={go.href} target="_blank" rel="noreferrer" className="min-w-0 hover:text-ink-hi" onClick={onClose}>
                        <span className="block truncate text-cell font-semibold text-ink">{qq?.name || item.name}</span>
                        <span className="block truncate text-label text-ink-3">{qq?.symbol || item.symbol}</span>
                      </a>
                    ) : (
                      <Link href={go.href} prefetch={false} className="min-w-0" onClick={onClose}>
                        <span className="block truncate text-cell font-semibold text-ink">{qq?.name || item.name}</span>
                        <span className="block truncate text-label text-ink-3">{qq?.symbol || item.symbol}</span>
                      </Link>
                    )}
                    <span className="text-right">
                      {qq?.price != null ? <span className="num num-13 block text-ink">{fmtPrice(qq.price)}</span> : null}
                      {ch ? <span className={clsx("num num-13 block", ch.tone)}>{ch.text}</span> : null}
                    </span>
                    <span className={clsx("flex items-center", phone ? "gap-2" : "gap-1")}>
                      <button type="button" className="wl-btn wl-sq" disabled={i === 0} onClick={() => moveWatch(item.key, -1)} aria-label={`Move ${item.symbol || item.name} up`}>
                        ↑
                      </button>
                      <button type="button" className="wl-btn" onClick={() => removeWatch(item.key)}>
                        Remove
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-1 py-3 text-label text-ink-3">Nothing saved. Search a coin above, or paste a Solana mint.</p>
          )
        ) : (
          <>
            {pastedMint ? (
              <>
                <p className="wl-group">Solana mint</p>
                <ul>
                  {addRow(
                    `sol:${pastedMint}`,
                    {
                      name: tokens.find((t) => t.address === pastedMint)?.name || shortAddress(pastedMint),
                      symbol: tokens.find((t) => t.address === pastedMint)?.symbol || "",
                      image: tokens.find((t) => t.address === pastedMint)?.image ?? null,
                    },
                    shortAddress(pastedMint, 6),
                    { cap: tokens.find((t) => t.address === pastedMint)?.marketCap ?? null, ch: tokens.find((t) => t.address === pastedMint)?.change24h ?? null },
                  )}
                </ul>
              </>
            ) : null}
            {found?.coins.length ? (
              <>
                <p className="wl-group">Coins, CoinGecko</p>
                <ul>
                  {found.coins.map((c) =>
                    addRow(`cg:${c.id}`, { name: c.name, symbol: c.symbol, image: c.image }, `${c.symbol}${c.rank ? `, rank ${c.rank}` : ""}${c.mint ? ", on Solana" : ""}`, {
                      cap: c.cap,
                      ch: c.change24h,
                    }),
                  )}
                </ul>
              </>
            ) : null}
            {!pastedMint && tokens.length ? (
              <>
                <p className="wl-group">Solana tokens, CoinGecko onchain</p>
                <ul>
                  {tokens.map((t) =>
                    addRow(`sol:${t.address}`, { name: t.name, symbol: t.symbol, image: t.image }, `${t.symbol ? `${t.symbol}, ` : ""}${shortAddress(t.address)}`, {
                      cap: t.marketCap,
                      ch: t.change24h,
                    }),
                  )}
                </ul>
              </>
            ) : null}
            {!found ? <p className="px-1 py-3 text-label text-ink-3">Searching</p> : null}
            {found && !pastedMint && !found.coins.length && !tokens.length ? (
              <p className="px-1 py-3 text-label text-ink-3">{found.failed ? "Search didn’t load. Try again in a moment." : `Nothing matches “${term}”.`}</p>
            ) : null}
          </>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-label text-ink-3">{full ? "The list is full. Remove one to add another." : "Prices from CoinGecko, 24h change."}</p>
        <button type="button" className="txt-btn text-label" onClick={resetWatch}>
          Reset
        </button>
      </div>
    </>
  );

  if (phone) {
    return (
      <Sheet title="Watchlist" aside={<span className="num">{list.length} of {WATCH_MAX}</span>} onClose={onClose} className="wl-sheet wl-manage">
        <div ref={ref}>{body}</div>
      </Sheet>
    );
  }

  return createPortal(
    <div ref={ref} role="dialog" aria-label="Watchlist" className="lg-glass wl-panel" style={{ top: pos?.top, left: pos?.left }}>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[15px] leading-5 font-semibold text-ink-hi">Watchlist</p>
        <p className="text-label text-ink-3">
          {list.length} of {WATCH_MAX}, saved in this browser
        </p>
      </div>
      {body}
    </div>,
    document.body,
  );
}
