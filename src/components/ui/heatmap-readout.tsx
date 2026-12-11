"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { fmtHeatPct, heatLegendPos, heatPrefCookie, HEAT_WINDOW_ORDER, parseHeatPref, type HeatScale, type HeatWindow } from "@/lib/treemap";

/**
 * HeatmapReadout: the heat map's one client island. It owns the map root
 * (data-w for the CSS window switch, data-hot for the legend pointer) and the
 * docked bar under the map. By event delegation it reads the hovered or focused
 * tile's data-* attributes (written by ui/heatmap.tsx) into a fixed-height
 * readout, so nothing floats over the tiles and nothing shifts. Keyboard: one
 * tab stop per map (roving tabindex); arrow keys move to the nearest tile in
 * that direction, Home and End jump to the largest and smallest tile by drawn
 * area, Enter opens the tile's link, Escape leaves the map. On touch (and any
 * device without hover) the first tap on a tile previews it: the tile takes a
 * selected outline and the readout fills with its figures and an Open button;
 * a second tap on the same tile follows its link, and a tap outside the map
 * clears the preview. When the window changes it rewrites each tile's accessible name to
 * the new window's move (the tiles carry one spoken move per window, data-am*).
 *
 * It also owns the size measure (data-s, one pre-computed layer per measure,
 * switched by CSS) and, when given a `persist` key, remembers the viewer's
 * window and size in a first-party cookie (heatPrefCookie in lib/treemap.ts),
 * with localStorage as a fallback and memory when both are blocked. The server
 * reads the cookie and renders that view first (initialWindow, initialSize),
 * so a returning reader's map never re-lays out after hydration. External switches
 * (HeatWindowTabs, HeatSizeTabs) send hm:window / hm:size events to the root
 * and read the root's data-w / data-s back, so they never disagree with it.
 */

type Hot = {
  key: string;
  name: string;
  sym: string;
  img: string | null;
  c: Partial<Record<HeatWindow, number>>;
  sub: string | null;
  group: string | null;
  facts: [string, string][];
  why: string | null;
  whySrc: string | null;
  sig: string[];
  flag: "flagged" | "caution" | null;
  /** The "+N" tile: the names of the items merged into it */
  more: string | null;
  /** The tile's link and whether it opens in a new tab, for the touch preview's Open button */
  href: string | null;
  ext: boolean;
};

const WINS: readonly HeatWindow[] = HEAT_WINDOW_ORDER;

/* ---------- Remembered views, per map key: a first-party cookie the server reads, localStorage as fallback, memory when both are blocked ---------- */

const PREF_PREFIX = "scope:hm:";
const prefMem = new Map<string, string>();
const prefSubs = new Set<() => void>();

function readCookie(name: string): string {
  try {
    const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : "";
  } catch {
    return "";
  }
}

function writeCookie(key: string, v: string) {
  try {
    document.cookie = `${heatPrefCookie(key)}=${encodeURIComponent(v)}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    /* cookies blocked: localStorage still keeps it for this browser */
  }
}

function readPref(key: string): string {
  let v = prefMem.get(key);
  if (v == null) {
    v = readCookie(heatPrefCookie(key));
    if (!v) {
      try {
        v = window.localStorage.getItem(PREF_PREFIX + key) ?? "";
      } catch {
        v = "";
      }
    }
    prefMem.set(key, v);
  }
  return v;
}

function writePref(key: string, v: string) {
  prefMem.set(key, v);
  writeCookie(key, v);
  try {
    window.localStorage.setItem(PREF_PREFIX + key, v);
  } catch {
    /* storage blocked: the cookie (or memory) keeps the choice */
  }
  for (const f of prefSubs) f();
}

function subscribePref(f: () => void) {
  prefSubs.add(f);
  return () => {
    prefSubs.delete(f);
  };
}

function parseJson<T>(v: string | undefined, fallback: T): T {
  if (!v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

function read(el: HTMLElement): Hot {
  const d = el.dataset;
  const c: Partial<Record<HeatWindow, number>> = {};
  for (const w of WINS) {
    const raw = d[`c${w}`];
    if (raw != null && raw !== "" && Number.isFinite(Number(raw))) c[w] = Number(raw);
  }
  const flag = d.flag === "flagged" || d.flag === "caution" ? d.flag : null;
  return {
    key: el.getAttribute("href") ?? d.key ?? d.sym ?? "",
    name: d.name ?? "",
    sym: d.sym ?? "",
    img: d.img ?? null,
    c,
    sub: d.sub ?? null,
    group: d.group ?? null,
    facts: parseJson<[string, string][]>(d.facts, []).filter((f) => Array.isArray(f) && f.length === 2),
    why: d.why ?? null,
    whySrc: d.whysrc ?? null,
    sig: parseJson<string[]>(d.sig, []).filter((s) => typeof s === "string"),
    flag,
    more: d.more ?? null,
    href: el.getAttribute("href"),
    ext: el.getAttribute("target") === "_blank",
  };
}

const tileOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-hm]") : null);
const visible = (el: HTMLElement) => el.getClientRects().length > 0;

type Pt = { el: HTMLElement; x: number; y: number; a: number };

export function HeatmapReadout({
  id,
  className,
  ariaLabel,
  window,
  windows,
  available,
  sizeCount = 1,
  persist,
  initialWindow,
  initialSize,
  scales,
  idle,
  legend,
  children,
}: {
  id: string;
  className?: string;
  ariaLabel: string;
  window: HeatWindow;
  /** Windows to offer in the bar's switch; omit for no switch */
  windows?: HeatWindow[];
  /** Every window the tiles carry (for external switches and remembered views); defaults to `windows` or the one window */
  available?: HeatWindow[];
  /** Size measures with their own layer (data-s switches them); 1 means no size switch */
  sizeCount?: number;
  /** Key that remembers this map's window and size for the viewer (cookie, localStorage fallback) */
  persist?: string;
  /** The view rendered first: the remembered one, read from the cookie on the server */
  initialWindow?: HeatWindow;
  initialSize?: number;
  scales: Partial<Record<HeatWindow, HeatScale>>;
  idle: ReactNode;
  legend: ReactNode;
  children: ReactNode;
}) {
  const avail = available?.length ? available : windows?.length ? windows : [window];
  const [localW, setLocalW] = useState<HeatWindow>(initialWindow && avail.includes(initialWindow) ? initialWindow : window);
  const [localS, setLocalS] = useState(initialSize != null && initialSize >= 0 && initialSize < sizeCount ? initialSize : 0);
  const saved = useSyncExternalStore(
    subscribePref,
    () => (persist ? readPref(persist) : ""),
    () => "",
  );
  const pref = persist ? parseHeatPref(saved, avail, sizeCount) : { w: null, s: null };
  // A view remembered only in localStorage (from before the cookie) is copied to the cookie, so the next visit renders it first.
  useEffect(() => {
    if (persist && saved && readCookie(heatPrefCookie(persist)) !== saved) writeCookie(persist, saved);
  }, [persist, saved]);
  const w = pref.w ?? localW;
  const s = pref.s ?? localS;
  const [hot, setHot] = useState<Hot | null>(null);
  // Fills ease only after a reader's own switch, so a remembered view applied after hydration doesn't sweep the map.
  const [anim, setAnim] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const maps = useRef<HTMLDivElement>(null);
  const pts = useRef<Pt[] | null>(null);
  // Touch preview: whether the last press came from a finger (or a device without hover), and the tile it selected.
  const coarse = useRef(false);
  const sel = useRef<HTMLElement | null>(null);
  // Kept in step with sel by pin(), so render reads this state rather than the ref.
  const [pinned, setPinned] = useState(false);

  const pin = (el: HTMLElement | null) => {
    if (sel.current && sel.current !== el) delete sel.current.dataset.sel;
    sel.current = el;
    if (el) el.dataset.sel = "";
    setPinned(el != null);
  };

  const setW = (next: HeatWindow) => {
    setAnim(true);
    setLocalW(next);
    if (persist) writePref(persist, `${next}|${s}`);
  };

  // External switches (HeatWindowTabs, HeatSizeTabs, a pane's own control) announce changes on the root.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onW = (e: Event) => {
      const next = (e as CustomEvent<HeatWindow>).detail;
      if (!WINS.includes(next)) return;
      setAnim(true);
      setLocalW(next);
      if (persist) writePref(persist, `${next}|${s}`);
    };
    const onS = (e: Event) => {
      const next = Number((e as CustomEvent<number>).detail);
      if (!Number.isInteger(next) || next < 0 || next >= sizeCount) return;
      pts.current = null;
      pin(null);
      setHot(null);
      setLocalS(next);
      if (persist) writePref(persist, `${w}|${next}`);
    };
    el.addEventListener("hm:window", onW);
    el.addEventListener("hm:size", onS);
    return () => {
      el.removeEventListener("hm:window", onW);
      el.removeEventListener("hm:size", onS);
    };
  }, [persist, sizeCount, w, s]);

  // Keep each tile's accessible name on the window being shown ("up 3.7% in 24h" becomes "down 1.2% in 7d").
  useEffect(() => {
    const el = maps.current;
    if (!el) return;
    for (const t of el.querySelectorAll<HTMLElement>("[data-hm]")) {
      const cur = (t.dataset.amw as HeatWindow | undefined) ?? window;
      if (cur === w) continue;
      const from = t.dataset[`am${cur}`];
      const to = t.dataset[`am${w}`];
      const label = t.getAttribute("aria-label");
      if (!from || !to || !label || !label.includes(from)) continue;
      t.setAttribute("aria-label", label.replace(from, to));
      t.dataset.amw = w;
    }
  }, [w, window]);

  const show = (el: HTMLElement | null) => {
    if (!el) return;
    const next = read(el);
    setHot((h) => (h?.key === next.key ? h : next));
  };

  // A tap outside the map clears the touch preview (the readout bar, with its Open button, is inside the root).
  useEffect(() => {
    if (!pinned) return;
    const away = (e: Event) => {
      if (root.current?.contains(e.target as Node | null)) return;
      pin(null);
      setHot(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [pinned]);

  const onPointerOver = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    show(tileOf(e.target));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    coarse.current = e.pointerType === "touch" || e.pointerType === "pen" || globalThis.matchMedia?.("(hover: none)").matches === true;
  };
  // First tap on a tile previews it; a second tap on the same tile follows the link. Keyboard and mouse clicks open directly.
  const onClickCapture = (e: MouseEvent<HTMLDivElement>) => {
    const el = tileOf(e.target);
    if (!el || e.detail === 0 || !coarse.current) return;
    if (sel.current === el) return;
    e.preventDefault();
    pin(el);
    show(el);
  };
  const onPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    if (sel.current) {
      show(sel.current);
      return;
    }
    const a = document.activeElement;
    if (a instanceof HTMLElement && maps.current?.contains(a) && a.matches("[data-hm]")) show(a);
    else setHot(null);
  };
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const el = tileOf(e.target);
    const layer = el?.closest<HTMLElement>(".hm-map");
    if (!el || !layer) return;
    const tiles = [...layer.querySelectorAll<HTMLElement>("[data-hm]")];
    for (const t of tiles) t.tabIndex = t === el ? 0 : -1;
    if (!pts.current || !pts.current.some((p) => p.el === el)) {
      pts.current = tiles.filter(visible).map((t) => {
        const r = t.getBoundingClientRect();
        return { el: t, x: r.left + r.width / 2, y: r.top + r.height / 2, a: r.width * r.height };
      });
    }
    show(el);
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (maps.current?.contains(e.relatedTarget as Node | null)) return;
    pts.current = null;
    // A touch preview stays up when focus moves on (to its Open button, say); a tap outside the map clears it.
    if (sel.current) return;
    setHot(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = tileOf(e.target);
    if (!from || e.altKey || e.metaKey || e.ctrlKey) return;
    const all = pts.current ?? [];
    if (e.key === "Escape") {
      from.blur();
      return;
    }
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const home = e.key === "Home";
      let pick: Pt | null = null;
      for (const p of all) if (!pick || (home ? p.a > pick.a : p.a < pick.a)) pick = p;
      pick?.el.focus();
      return;
    }
    const dir = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, [number, number]>)[e.key];
    if (!dir) return;
    const me = all.find((p) => p.el === from);
    if (!me) return;
    const [dx, dy] = dir;
    let best: Pt | null = null;
    let bestScore = Infinity;
    for (const p of all) {
      if (p.el === from) continue;
      const along = (p.x - me.x) * dx + (p.y - me.y) * dy;
      if (along <= 1) continue;
      const across = Math.abs((p.x - me.x) * dy) + Math.abs((p.y - me.y) * dx);
      const score = along + across * 2;
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    e.preventDefault();
    best?.el.focus();
  };

  const scale = scales[w];
  const hc = hot?.c[w];
  const ptr = hot && hc != null && scale ? heatLegendPos(hc, scale) : null;
  const rootStyle = ptr != null ? ({ "--hm-ptr": ptr.toFixed(4) } as CSSProperties) : undefined;

  return (
    <div
      ref={root}
      id={id}
      className={`hm ${className ?? ""}`}
      data-w={w}
      data-s={sizeCount > 1 ? s : undefined}
      data-anim={anim ? "" : undefined}
      data-hot={ptr != null ? "" : undefined}
      style={rootStyle}
      role="group"
      aria-label={ariaLabel}
    >
      <div
        ref={maps}
        className="hm-maps"
        onPointerOver={onPointerOver}
        onPointerDown={onPointerDown}
        onClickCapture={onClickCapture}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
      <div className="hm-bar">
        <div className="hm-read" aria-live="polite" aria-atomic="true">
          {hot ? (
            <Readout h={hot} w={w} scale={scale} pinned={pinned} />
          ) : (
            <span className="flex min-w-0 flex-col gap-1">
              {idle}
              <span className="hm-hint">Tap a tile for its figures; tap it again to open it.</span>
            </span>
          )}
        </div>
        {windows?.length || legend ? (
          <div className="hm-tools">
            {windows?.length ? <WindowSeg windows={windows} value={w} onChange={setW} label={`${ariaLabel} window`} /> : null}
            {legend}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function WindowSeg({ windows, value, onChange, label }: { windows: HeatWindow[]; value: HeatWindow; onChange: (w: HeatWindow) => void; label: string }) {
  const i = Math.max(0, windows.indexOf(value));
  return (
    <div className="seg sm" role="group" aria-label={label} style={{ "--n": windows.length, "--i": i } as CSSProperties}>
      <span className="thumb" aria-hidden />
      {windows.map((x) => (
        <button key={x} type="button" aria-pressed={x === value} onClick={() => onChange(x)}>
          {x}
        </button>
      ))}
    </div>
  );
}

/**
 * HeatWindowTabs: the same window switch, for placing in a pane header instead
 * of the bar (pass windowControl="none" to the Heatmap and its `id` here).
 */
export function HeatWindowTabs({ target, windows, initial = "24h", label = "Heat map window" }: { target: string; windows: HeatWindow[]; initial?: HeatWindow; label?: string }) {
  const [own, setOwn] = useState<HeatWindow>(initial);
  const attr = useRootAttr(target, "data-w");
  const w = attr && windows.includes(attr as HeatWindow) ? (attr as HeatWindow) : own;
  const pick = (x: HeatWindow) => {
    setOwn(x);
    document.getElementById(target)?.dispatchEvent(new CustomEvent("hm:window", { detail: x }));
  };
  return <WindowSeg windows={windows} value={w} onChange={pick} label={label} />;
}

/**
 * HeatSizeTabs: what the tile areas follow (market cap, volume...), for a map
 * given `sizes`. Each measure has its own pre-computed layer, so switching is
 * CSS only; the map's readout owns the state and remembers it when persisted.
 */
export function HeatSizeTabs({ target, sizes, initial = 0, label = "Size the tiles by" }: { target: string; sizes: string[]; initial?: number; label?: string }) {
  const [own, setOwn] = useState(Number.isInteger(initial) && initial >= 0 && initial < sizes.length ? initial : 0);
  const attr = useRootAttr(target, "data-s");
  const n = attr != null ? Number(attr) : NaN;
  const i = Number.isInteger(n) && n >= 0 && n < sizes.length ? n : own;
  const pick = (x: number) => {
    setOwn(x);
    document.getElementById(target)?.dispatchEvent(new CustomEvent("hm:size", { detail: x }));
  };
  return (
    <div className="seg sm" role="group" aria-label={label} style={{ "--n": sizes.length, "--i": i } as CSSProperties}>
      <span className="thumb" aria-hidden />
      {sizes.map((x, k) => (
        <button key={x} type="button" aria-pressed={k === i} onClick={() => pick(k)}>
          {x}
        </button>
      ))}
    </div>
  );
}

/** One attribute of the map root, kept current by a MutationObserver; null on the server or before the root exists. */
function useRootAttr(target: string, attr: string): string | null {
  return useSyncExternalStore(
    (cb) => {
      const el = document.getElementById(target);
      if (!el) return () => {};
      const mo = new MutationObserver(cb);
      mo.observe(el, { attributes: true, attributeFilter: [attr] });
      return () => mo.disconnect();
    },
    () => document.getElementById(target)?.getAttribute(attr) ?? null,
    () => null,
  );
}

function tone(c: number | undefined, scale: HeatScale | undefined, mute = false): string {
  if (c == null || !scale || Math.abs(c) < scale.dead) return "text-ink-2";
  if (c > 0) return mute ? "text-up-mute" : "text-up";
  return mute ? "text-down-mute" : "text-down";
}

function Stack({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={`flex min-w-0 shrink-0 flex-col ${className ?? ""}`}>
      <span className="text-[13px] leading-[18px] whitespace-nowrap text-ink-3">{label}</span>
      <span className="text-[15px] leading-5 whitespace-nowrap text-ink">{children}</span>
    </span>
  );
}

/** Where an off-site tile link goes, in words: "CoinGecko", "GeckoTerminal", or the bare host. */
function siteOf(href: string): string | null {
  try {
    const host = new URL(href).hostname.replace(/^www\./, "");
    if (host.endsWith("coingecko.com")) return "CoinGecko";
    if (host.endsWith("geckoterminal.com")) return "GeckoTerminal";
    return host || null;
  } catch {
    return null;
  }
}

/** The touch preview's way through: a 44px button to the tile's page, naming where it goes. */
function OpenLink({ h }: { h: Hot }) {
  if (!h.href) return null;
  const what = h.name || h.sym;
  const site = h.ext ? siteOf(h.href) : null;
  return (
    <a
      href={h.href}
      target={h.ext ? "_blank" : undefined}
      rel={h.ext ? "noreferrer noopener" : undefined}
      className="hm-open"
      aria-label={`Open ${what}${site ? ` on ${site}` : ""}`}
    >
      <span className="truncate">
        Open {what}
        {site ? <span className="text-ink-3"> on {site}</span> : null}
      </span>
      <span aria-hidden className="text-ink-2">
        {h.ext ? "\u2197" : "\u2192"}
      </span>
    </a>
  );
}

/** The "+N" tile's readout: what it holds, by name. */
function MoreReadout({ h }: { h: Hot }) {
  return (
    <span className="hm-ro">
      <span className="flex max-w-[240px] min-w-0 flex-none items-center gap-3">
        <span className="relative inline-flex size-8 flex-none items-center justify-center overflow-hidden rounded-[8px] bg-raised text-[13px] font-semibold text-ink-2">
          <span aria-hidden>{h.sym}</span>
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] leading-5 font-semibold text-ink-hi">{h.name}</span>
          {h.group ? <span className="truncate text-[13px] leading-[18px] text-ink-3">{h.group}</span> : null}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 basis-56 flex-col">
        <span className="truncate text-[13px] leading-[18px] text-ink-3">Too small to draw at this size, merged into one tile (not drawn to scale)</span>
        <span className="truncate text-[13px] leading-5 text-ink-2" title={h.more ?? undefined}>
          {h.more}
        </span>
      </span>
    </span>
  );
}

function Readout({ h, w, scale, pinned = false }: { h: Hot; w: HeatWindow; scale: HeatScale | undefined; /** a touch preview: adds the Open button */ pinned?: boolean }) {
  if (h.more) return <MoreReadout h={h} />;
  // In a touch preview the Open button names the destination, so the "Opens" fact would repeat it.
  const facts = pinned ? h.facts.filter(([k]) => k !== "Opens") : h.facts;
  // At most two other windows beside the shown one, nearest first, so the row stays one line.
  const at = WINS.indexOf(w);
  const others = WINS.filter((x) => x !== w && h.c[x] != null)
    .sort((a, b) => Math.abs(WINS.indexOf(a) - at) - Math.abs(WINS.indexOf(b) - at))
    .slice(0, 2)
    .sort((a, b) => WINS.indexOf(a) - WINS.indexOf(b));
  const letters = (h.sym || h.name || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  return (
    <span className="hm-ro">
      <span className="flex max-w-[240px] min-w-0 flex-none items-center gap-3">
        <span className="relative inline-flex size-8 flex-none items-center justify-center overflow-hidden rounded-[8px] bg-raised text-[13px] font-semibold text-ink-2">
          {h.img ? (
            // eslint-disable-next-line @next/next/no-img-element -- token logos from CoinGecko / GeckoTerminal
            <img src={h.img} alt="" width={32} height={32} className="size-full object-cover" />
          ) : (
            <span aria-hidden>{letters}</span>
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] leading-5 font-semibold text-ink-hi">{h.name || h.sym}</span>
          <span className="truncate text-[13px] leading-[18px] text-ink-3">
            {h.sym}
            {h.group ? <span className="ml-2">{h.group}</span> : null}
          </span>
        </span>
      </span>
      <Stack label={`${w} change`}>
        {h.c[w] != null ? (
          <span className={`num text-[17px] leading-5 ${tone(h.c[w], scale)}`}>{fmtHeatPct(h.c[w])}</span>
        ) : (
          <span className="text-ink-3">No data</span>
        )}
      </Stack>
      {others.map((x) => (
        <Stack key={x} label={x} className="max-sm:hidden">
          <span className={`num ${tone(h.c[x], scale, true)}`}>{fmtHeatPct(h.c[x])}</span>
        </Stack>
      ))}
      {facts.slice(0, 4).map(([k, v]) => (
        <Stack key={k} label={k}>
          <span className="num">{v}</span>
        </Stack>
      ))}
      {h.flag && h.sig.length ? (
        <span className="flex min-w-0 flex-1 basis-40 flex-col">
          <span className={`truncate text-[13px] leading-[18px] font-semibold ${h.flag === "flagged" ? "text-warn" : "text-ink-2"}`}>
            {h.flag === "flagged" ? "Strong warning signals (heuristic)" : "Caution signals (heuristic)"}
          </span>
          <span className="truncate text-[13px] leading-5 text-ink-2">{h.sig.slice(0, 3).join(", ")}</span>
        </span>
      ) : h.why ? (
        <span className="flex min-w-0 flex-1 basis-56 flex-col">
          <span className="truncate text-[13px] leading-[18px] text-ink-3">{h.whySrc ?? "Why it moved"}</span>
          <span className="truncate text-[13px] leading-5 text-ink-2">{h.why}</span>
        </span>
      ) : h.sub && !h.facts.length ? (
        <span className="truncate text-[13px] text-ink-2">{h.sub}</span>
      ) : null}
      {pinned ? <OpenLink h={h} /> : null}
    </span>
  );
}
