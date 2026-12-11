"use client";

import clsx from "clsx";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { StatusData } from "@/lib/quotes";
import { ZoneMeter } from "@/components/ui/viz";
import { fmtPct, fmtPrice, fmtUsd } from "@/lib/format";
import Link from "next/link";
import { useModKey } from "./command";
import { Sheet } from "./sheet";
import { UpdatedAgo, UtcClock } from "./ticker";
import { Icon } from "./watchlist";

/**
 * The 36px status bar fixed to the bottom at 1024px and up (spec 4.2, v5.1:
 * customisable). One bar for the whole site, rendered by the root layout
 * (SiteStatusBar), so it keeps its data and settings across navigation. It
 * never shows below 1024px, where the token page's mobile bar lives instead.
 *
 * "Edit" opens a menu of items: SOL, BTC and ETH prices; crypto market cap,
 * 24h volume and BTC dominance; Fear and Greed; Hyperliquid open interest and
 * SOL funding; the breadth of Solana trending; when the page's data was built;
 * the UTC clock; and the keyboard hints. The choice is saved in this browser
 * ("scope:statusbar"). Data comes from /api/status every 60 seconds while the
 * tab is visible; an item whose source failed is left out, never faked.
 *
 * Pages still render <StatusBar updatedAt lensKeys /> as before: it now only
 * tells the site bar the page's snapshot time and window keys, and renders
 * nothing itself. `left` is accepted for compatibility and ignored (the
 * market items it carried are now the bar's own Fear and greed, Crypto market
 * cap and BTC dominance).
 *
 * Fit: the data items sit on one line that wraps into a clipped second line,
 * so an item that doesn't fit is hidden whole, never cut, and never overlaps
 * the clock.
 *
 * Phones (below 768px) get the same data from the top bar's "Market" button
 * (MarketButton): a bottom sheet with SOL, BTC and ETH, the crypto market
 * figures, Hyperliquid perps and the Solana trending breadth. It loads
 * /api/status only while open; a figure whose source failed is left out.
 */

/* ---------- Page registration ---------- */

type PageInfo = { updatedAt: number | null; lensKeys: "1–4" | "1–2" | null };
const NO_PAGE: PageInfo = { updatedAt: null, lensKeys: null };
let pageInfo: PageInfo = NO_PAGE;
const pageListeners = new Set<() => void>();
const setPage = (p: PageInfo) => {
  pageInfo = p;
  for (const l of pageListeners) l();
};
const subscribePage = (l: () => void) => {
  pageListeners.add(l);
  return () => pageListeners.delete(l);
};

/** Tells the site status bar this page's snapshot time and window keys. Renders nothing. */
export function StatusBar({
  updatedAt,
  lensKeys = null,
}: {
  left?: ReactNode;
  updatedAt?: number | null;
  lensKeys?: "1–4" | "1–2" | null;
}) {
  useEffect(() => {
    setPage({ updatedAt: updatedAt && Number.isFinite(updatedAt) ? updatedAt : null, lensKeys });
    return () => setPage(NO_PAGE);
  }, [updatedAt, lensKeys]);
  return null;
}

/* ---------- Settings ---------- */

type ItemId = "sol" | "btc" | "eth" | "mcap" | "vol" | "btcdom" | "fg" | "hloi" | "solfund" | "trend" | "updated" | "clock" | "keys";

const ITEMS: { id: ItemId; label: string; note: string; group: string }[] = [
  { id: "sol", label: "SOL price", note: "CoinGecko, 24h change", group: "Prices" },
  { id: "btc", label: "BTC price", note: "CoinGecko, 24h change", group: "Prices" },
  { id: "eth", label: "ETH price", note: "CoinGecko, 24h change", group: "Prices" },
  { id: "mcap", label: "Crypto market cap", note: "CoinGecko, 24h change", group: "Market" },
  { id: "vol", label: "Crypto volume", note: "CoinGecko, 24h", group: "Market" },
  { id: "btcdom", label: "BTC dominance", note: "Share of total market cap", group: "Market" },
  { id: "fg", label: "Fear and greed", note: "CoinGecko's index, 0 to 100", group: "Market" },
  { id: "hloi", label: "Perps open interest", note: "Every Hyperliquid perp, in USD", group: "Perps" },
  { id: "solfund", label: "SOL funding", note: "Hyperliquid, hourly rate annualised", group: "Perps" },
  { id: "trend", label: "Solana trending breadth", note: "GeckoTerminal's 24h list, up against down", group: "Solana" },
  { id: "updated", label: "Updated", note: "When this page's data was built", group: "Clock and hints" },
  { id: "clock", label: "UTC clock", note: "Your device's clock in UTC", group: "Clock and hints" },
  { id: "keys", label: "Keyboard hints", note: "Search and window keys", group: "Clock and hints" },
];
const IDS = new Set<string>(ITEMS.map((i) => i.id));
const DEFAULT: ItemId[] = ["sol", "fg", "mcap", "btcdom", "updated", "clock", "keys"];
const RIGHT: ReadonlySet<ItemId> = new Set(["updated", "clock", "keys"]);
const STORE_KEY = "scope:statusbar";

let chosen: ItemId[] | null = null;
const chosenListeners = new Set<() => void>();

function readChosen(): ItemId[] {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw == null) return DEFAULT;
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return DEFAULT;
    return list.filter((x): x is ItemId => typeof x === "string" && IDS.has(x));
  } catch {
    return DEFAULT;
  }
}

function writeChosen(next: ItemId[]) {
  chosen = next;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the choice lasts for this page view.
  }
  for (const l of chosenListeners) l();
}

const subscribeChosen = (l: () => void) => {
  chosenListeners.add(l);
  return () => chosenListeners.delete(l);
};

function useChosen(): ItemId[] {
  return useSyncExternalStore(
    subscribeChosen,
    () => (chosen ??= readChosen()),
    () => DEFAULT,
  );
}

/* ---------- Data ---------- */

function useStatusData(): { data: StatusData | null; failed: boolean } {
  const [data, setData] = useState<StatusData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let ctrl: AbortController | null = null;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      ctrl?.abort();
      ctrl = new AbortController();
      fetch("/api/status", { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: StatusData) => {
          if (!alive) return;
          setData(d);
          setFailed(false);
        })
        .catch((e: unknown) => {
          if (alive && !(e instanceof DOMException && e.name === "AbortError")) setFailed(true);
        });
    };
    load();
    const id = window.setInterval(load, 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      ctrl?.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return { data, failed };
}

function signed(v: number | null | undefined): { text: string; tone: string } | null {
  if (v == null || !Number.isFinite(v)) return null;
  if (Math.abs(v) < 0.05) return { text: "0.0%", tone: "text-ink-3" };
  return { text: fmtPct(v, { digits: 1 }), tone: v > 0 ? "text-up" : "text-down" };
}

function fmtBig(v: number): string {
  if (Math.abs(v) >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  return fmtUsd(v);
}

/* ---------- Items ---------- */

function dataItem(id: ItemId, d: StatusData): ReactNode {
  const major = (cgId: string, sym: string) => {
    const m = d.majors.find((x) => x.id === cgId);
    if (!m || m.price == null) return null;
    const ch = signed(m.change24h);
    return (
      <span className="sbx" title={`${sym} price and 24h change, CoinGecko`}>
        <Icon src={m.image} label={sym} size={16} />
        <span>{sym}</span>
        <span className="v">{fmtPrice(m.price)}</span>
        {ch ? <span className={clsx("v", ch.tone)}>{ch.text}</span> : null}
      </span>
    );
  };
  const g = d.global;
  switch (id) {
    case "sol":
      return major("solana", "SOL");
    case "btc":
      return major("bitcoin", "BTC");
    case "eth":
      return major("ethereum", "ETH");
    case "mcap": {
      if (g?.totalMarketCapUsd == null) return null;
      const ch = signed(g.marketCapChange24h);
      return (
        <span className="sbx" title="Every coin CoinGecko tracks, with its 24h change">
          <span>Crypto market cap</span>
          <span className="v">{fmtBig(g.totalMarketCapUsd)}</span>
          {ch ? <span className={clsx("v", ch.tone)}>{ch.text}</span> : null}
        </span>
      );
    }
    case "vol":
      if (g?.totalVolumeUsd == null) return null;
      return (
        <span className="sbx" title="Total 24h trading volume across every coin CoinGecko tracks">
          <span>Volume 24h</span>
          <span className="v">{fmtBig(g.totalVolumeUsd)}</span>
        </span>
      );
    case "btcdom":
      if (g?.btcDominance == null) return null;
      return (
        <span className="sbx" title="Bitcoin's share of the total crypto market cap, CoinGecko">
          <span>BTC dominance</span>
          <span className="v">{g.btcDominance.toFixed(1)}%</span>
        </span>
      );
    case "fg": {
      const fg = g?.fearGreed;
      if (!fg) return null;
      return (
        <span className="sbx" title={`CoinGecko's Fear and Greed Index, 0 to 100. Today: ${fg.label}.`}>
          <span>Fear and greed</span>
          <span className="v">{Math.round(fg.value)}</span>
          <span aria-hidden="true" className="inline-flex">
            <ZoneMeter value={fg.value} zoneKey={fg.key} width={44} height={4} />
          </span>
          <span className="text-ink-2">{fg.label}</span>
        </span>
      );
    }
    case "hloi":
      if (!d.perps) return null;
      return (
        <span className="sbx" title={`Open interest across ${d.perps.count} Hyperliquid perps, converted to USD at the mark price`}>
          <span>Perps open interest</span>
          <span className="v">{fmtBig(d.perps.totalOiUsd)}</span>
          <span>Hyperliquid</span>
        </span>
      );
    case "solfund": {
      const apr = d.perps?.solFundingApr;
      if (apr == null || !Number.isFinite(apr)) return null;
      const words = Math.abs(apr) < 0.5 ? "flat" : apr > 0 ? "longs pay" : "shorts pay";
      return (
        <span className="sbx" title="SOL perp funding on Hyperliquid: the current hourly rate times 24 times 365. A snapshot, not a forecast.">
          <span>SOL funding</span>
          <span className="v">{fmtPct(apr, { digits: 1 })}</span>
          <span>APR, {words}</span>
        </span>
      );
    }
    case "trend": {
      const t = d.trending;
      if (!t) return null;
      return (
        <span className="sbx" title={`Of the ${t.total} tokens on GeckoTerminal's 24h Solana trending list, how many rose and fell over 24h`}>
          <span>Solana trending</span>
          <span className="v text-up">{t.up} up</span>
          <span className="v text-down">{t.down} down</span>
        </span>
      );
    }
    default:
      return null;
  }
}

/* ---------- Edit menu ---------- */

function EditMenu({ anchor, onClose, chosenIds }: { anchor: HTMLElement | null; onClose: () => void; chosenIds: ItemId[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ bottom: number; right: number } | null>(null);
  useEffect(() => {
    if (!anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      setPos({ bottom: Math.round(window.innerHeight - r.top + 8), right: Math.round(Math.max(12, document.documentElement.clientWidth - r.right)) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchor?.contains(t) || ref.current?.contains(t)) return;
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
  }, [anchor, onClose]);
  if (!pos) return null;
  const on = new Set(chosenIds);
  const groups = [...new Set(ITEMS.map((i) => i.group))];
  const toggle = (id: ItemId) => {
    // Read the store at click time, so quick successive clicks never undo each other. The items already
    // shown keep their order: a newly enabled one joins at the end, a disabled one leaves where it sits.
    const cur = (chosen ??= readChosen());
    writeChosen(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  };
  return createPortal(
    <div ref={ref} role="dialog" aria-label="Status bar items" className="lg-glass sb-menu" style={{ bottom: pos.bottom, right: pos.right }}>
      <div className="flex items-baseline justify-between gap-4 px-1">
        <p className="text-[15px] leading-5 font-semibold text-ink-hi">Status bar</p>
        <p className="text-label text-ink-3">Saved in this browser</p>
      </div>
      <div className="mt-2 grid gap-1">
        {groups.map((gname) => (
          <div key={gname} role="group" aria-label={gname}>
            <p className="px-1 pt-2 pb-1 text-label text-ink-3">{gname}</p>
            {ITEMS.filter((i) => i.group === gname).map((i) => (
              <button key={i.id} type="button" aria-pressed={on.has(i.id)} className="sb-opt" onClick={() => toggle(i.id)}>
                <span className="sb-check" aria-hidden="true">
                  {on.has(i.id) ? (
                    <svg width="12" height="12" viewBox="0 0 12 12">
                      <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : null}
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-cell text-ink">{i.label}</span>
                  <span className="block text-label text-ink-3">{i.note}</span>
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-start justify-between gap-4 px-1">
        <p className="text-label text-ink-3">Shown left to right. What doesn&rsquo;t fit the window is left out, whole.</p>
        <button type="button" className="txt-btn shrink-0 text-label" onClick={() => writeChosen(DEFAULT)}>
          Reset to default
        </button>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- The bar ---------- */

/** The site-wide status bar. Render once, in the root layout, inside <Suspense>. */
export function SiteStatusBar() {
  const mod = useModKey();
  const ids = useChosen();
  const page = useSyncExternalStore(subscribePage, () => pageInfo, () => NO_PAGE);
  const { data, failed } = useStatusData();
  const [editEl, setEditEl] = useState<HTMLElement | null>(null);
  const on = useMemo(() => new Set(ids), [ids]);

  const left = data ? ids.filter((id) => !RIGHT.has(id)).map((id) => ({ id, node: dataItem(id, data) })).filter((x) => x.node != null) : [];
  const [from, to] = page.lensKeys ? page.lensKeys.split("–") : [];
  const updatedAt = page.updatedAt ?? null;

  return (
    <div className="statusbar" role="region" aria-label="Status">
      <div className="sb-left">
        {left.map((x) => (
          <span key={x.id} className="sb-cell">
            {x.node}
          </span>
        ))}
        {failed && !data ? <span className="sb-cell">Market data didn&rsquo;t load</span> : null}
      </div>
      <div className="sb-right">
        {on.has("updated") && updatedAt ? (
          <span className="sbx" title="When Scope built this page's snapshot from CoinGecko data">
            <span>Updated</span>
            <UpdatedAgo at={updatedAt} className="v" />
          </span>
        ) : null}
        {on.has("clock") ? (
          <span className="sbx">
            <UtcClock />
          </span>
        ) : null}
        {on.has("keys") ? (
          <span className="sbx sb-p3">
            <kbd>{mod === "⌘" ? "⌘K" : "Ctrl K"}</kbd>
            <span>Search</span>
            {from && to ? (
              <span className="ml-2 inline-flex items-center gap-1" aria-label={`Keys ${from} to ${to} set the window`}>
                <kbd>{from}</kbd>
                <span className="text-ink-3" aria-hidden="true">
                  {"–"}
                </span>
                <kbd>{to}</kbd>
                <span className="ml-1" aria-hidden="true">
                  Window
                </span>
              </span>
            ) : null}
          </span>
        ) : null}
        <button
          type="button"
          className="sb-edit"
          aria-haspopup="dialog"
          aria-expanded={editEl != null}
          title="Choose what the status bar shows"
          onClick={(e) => {
            const el = e.currentTarget;
            setEditEl((v) => (v ? null : el));
          }}
        >
          Edit
        </button>
      </div>
      {editEl ? <EditMenu anchor={editEl} chosenIds={ids} onClose={() => setEditEl(null)} /> : null}
    </div>
  );
}

/* ---------- Phone: the Market sheet ---------- */

function fmtUtc(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

function MajorRow({ m, sym }: { m: StatusData["majors"][number] | undefined; sym: string }) {
  if (!m || m.price == null) return null;
  const ch = signed(m.change24h);
  return (
    <li className="mk-row">
      <Icon src={m.image} label={sym} size={32} />
      <span className="min-w-0 text-body font-medium text-ink">{sym}</span>
      <span className="num num-17 text-right text-ink-hi">{fmtPrice(m.price)}</span>
      <span className={clsx("num num-15 min-w-[7ch] text-right", ch?.tone ?? "text-ink-3")}>{ch?.text ?? ""}</span>
    </li>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="mk-stat">
      <dt className="text-label text-ink-3">{label}</dt>
      <dd className={clsx("num num-17 mt-1", tone ?? "text-ink")}>{value}</dd>
      {sub ? <dd className="mt-0.5 text-label text-ink-3">{sub}</dd> : null}
    </div>
  );
}

function MarketSheet({ onClose }: { onClose: () => void }) {
  const { data, failed } = useStatusData();
  const g = data?.global ?? null;
  const fg = g?.fearGreed ?? null;
  const mcapCh = signed(g?.marketCapChange24h);
  const apr = data?.perps?.solFundingApr;
  const t = data?.trending ?? null;
  const stats: ReactNode[] = [];
  if (g?.totalMarketCapUsd != null)
    stats.push(<Stat key="mcap" label="Crypto market cap" value={fmtBig(g.totalMarketCapUsd)} sub={mcapCh ? <span className={mcapCh.tone}>{mcapCh.text} 24h</span> : undefined} />);
  if (g?.totalVolumeUsd != null) stats.push(<Stat key="vol" label="Volume 24h" value={fmtBig(g.totalVolumeUsd)} sub="Every coin CoinGecko tracks" />);
  if (g?.btcDominance != null) stats.push(<Stat key="dom" label="BTC dominance" value={`${g.btcDominance.toFixed(1)}%`} sub="Share of market cap" />);
  if (fg)
    stats.push(
      <div key="fg" className="mk-stat">
        <dt className="text-label text-ink-3">Fear and greed</dt>
        <dd className="mt-1 flex items-center gap-3">
          <span className="num num-17 text-ink">{Math.round(fg.value)}</span>
          <ZoneMeter value={fg.value} zoneKey={fg.key} width={64} height={4} />
        </dd>
        <dd className="mt-0.5 text-label text-ink-3">{fg.label}</dd>
      </div>,
    );
  if (data?.perps) stats.push(<Stat key="oi" label="Perps open interest" value={fmtBig(data.perps.totalOiUsd)} sub={`${data.perps.count} Hyperliquid perps`} />);
  if (apr != null && Number.isFinite(apr))
    stats.push(<Stat key="fund" label="SOL funding" value={`${fmtPct(apr, { digits: 1 })} APR`} sub={Math.abs(apr) < 0.5 ? "Flat, Hyperliquid" : apr > 0 ? "Longs pay, Hyperliquid" : "Shorts pay, Hyperliquid"} />);
  if (t)
    stats.push(
      <div key="trend" className="mk-stat">
        <dt className="text-label text-ink-3">Solana trending, 24h</dt>
        <dd className="num num-17 mt-1">
          <span className="text-up">{t.up} up</span>
          <span className="ml-3 text-down">{t.down} down</span>
        </dd>
        <dd className="mt-0.5 text-label text-ink-3">Of {t.total} on GeckoTerminal</dd>
      </div>,
    );

  return (
    <Sheet title="Market" aside={data ? <span>CoinGecko, {fmtUtc(data.asOf)}</span> : null} onClose={onClose}>
      {data ? (
        <>
          <ul aria-label="Prices, 24h change" className="mk-majors">
            <MajorRow m={data.majors.find((x) => x.id === "solana")} sym="SOL" />
            <MajorRow m={data.majors.find((x) => x.id === "bitcoin")} sym="BTC" />
            <MajorRow m={data.majors.find((x) => x.id === "ethereum")} sym="ETH" />
          </ul>
          {stats.length ? <dl className="mk-grid">{stats}</dl> : null}
          <Link href="/markets" className="wl-btn mk-all" onClick={onClose}>
            All markets
          </Link>
          <p className="mt-4 text-label text-ink-3">Prices and market figures from CoinGecko. Perps from Hyperliquid. Trending from GeckoTerminal.</p>
        </>
      ) : failed ? (
        <p className="py-6 text-body text-ink-3">Market data didn&rsquo;t load. Try again in a moment.</p>
      ) : (
        <div aria-hidden="true" className="grid gap-3 py-2">
          <span className="block h-14 rounded-[12px] skeleton" />
          <span className="block h-14 rounded-[12px] skeleton" />
          <span className="block h-14 rounded-[12px] skeleton" />
          <span className="mt-3 block h-32 rounded-[12px] skeleton" />
        </div>
      )}
    </Sheet>
  );
}

/** The top bar's "Market" button on phones (hidden from 768px up, where the status bar or nothing shows). */
export function MarketButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="tb-btn md:hidden" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        Market
      </button>
      {open ? <MarketSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}
