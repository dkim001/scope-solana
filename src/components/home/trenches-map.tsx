"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Toggle } from "@/components/ui/controls";
import { Heatmap, type HeatItem } from "@/components/ui/heatmap";
import { compressSize, fmtHeatPct, heatLegendPos, type HeatScale } from "@/lib/treemap";
import { SectionHead } from "./solana-parts";
import {
  parseTrenchPref,
  TRENCH_COOKIE,
  TRENCH_SCALES,
  TRENCH_SIZES,
  TRENCH_WINS,
  trenchPrefValue,
  type TrenchLite,
  type TrenchPref,
  type TrenchSize,
  type TrenchWin,
} from "./trenches-types";

/**
 * The trenches map's client island (v5.1). The server sends every token once
 * (trenches-types.ts); the reader picks the colour window (5m, 1h, 6h, 24h)
 * and what sets a tile's area (24h volume, market cap, liquidity), and the
 * treemap is laid out again right here, with no server round trip. Both
 * choices are remembered in a first-party cookie, which the server reads to
 * lay out the same view on the next visit (no relayout after hydration).
 *
 * The map is the shared Heatmap with its own readout turned off: this island
 * supplies the bar's readout (TrenchReadout below), which names the window
 * being shown and lists all four windows for the hovered token, so a 5m or
 * 6h view is never labelled as another window. Tokens with likely rug signals
 * are hidden until the reader shows them; the hidden count is always on screen.
 *
 * Phones (v5.2): the controls become two full-width segmented controls whose
 * segments are 44px tall (a 48px track with a 2px inset), the map switches to the shared Heatmap's narrow layout at 4:5
 * (taller than wide, the largest tokens), and a tap stands in for hover: the
 * first tap on a tile selects it and opens a readout panel under the map with
 * every window, the key facts and an Open button; a second tap on the same
 * tile opens the token.
 */

const listeners = new Set<() => void>();
let snapshot: string | undefined;
function readCookie(): string {
  try {
    const hit = document.cookie.split("; ").find((c) => c.startsWith(`${TRENCH_COOKIE}=`));
    return hit ? decodeURIComponent(hit.slice(TRENCH_COOKIE.length + 1)) : "";
  } catch {
    return "";
  }
}
function getSnapshot(): string {
  if (snapshot === undefined) snapshot = readCookie();
  return snapshot;
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
function writePref(p: TrenchPref) {
  snapshot = trenchPrefValue(p);
  try {
    document.cookie = `${TRENCH_COOKIE}=${encodeURIComponent(snapshot)}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // Blocked cookies: the choice still applies until the page closes.
  }
  for (const l of listeners) l();
}

const metricOf = (t: TrenchLite, size: TrenchSize): number => (size === "volume" ? t.volume : size === "cap" ? (t.cap ?? 0) : t.liquidity);

function moveWords(c: number | null, win: TrenchWin): string {
  if (c == null || !Number.isFinite(c)) return `no ${win} change`;
  const t = fmtHeatPct(Math.abs(c)).replace(/^[+−]/, "");
  if (c === 0 || t === "0.00%") return `flat in ${win}`;
  return `${c > 0 ? "up" : "down"} ${t} in ${win}`;
}

function toItem(t: TrenchLite, win: TrenchWin, size: TrenchSize): HeatItem {
  const flagged = t.level === "likely-rug";
  const m = metricOf(t, size);
  const name = t.name || t.label;
  return {
    id: t.mint,
    label: t.label,
    name,
    value: compressSize(m, "sqrt"),
    // Flagged tokens stay out of the group's figure, so a fake +100,000% never sets it.
    weight: flagged ? 0 : m,
    change: t.c[win],
    group: t.group,
    href: `/t/${t.mint}`,
    image: t.image,
    sub: t.sub[size],
    flagged,
    signals: t.signals,
    facts: t.facts,
    aria: [name !== t.label ? `${name}, ${t.label}` : name, moveWords(t.c[win], win), t.sub[size], t.group, flagged ? `flagged: ${t.signals.join(", ")}` : null]
      .filter(Boolean)
      .join(", "),
    data: { mint: t.mint },
  };
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.key === value));
  return (
    <div
      className="seg sm max-md:h-12 max-md:w-full max-md:p-[2px] max-md:[&>button]:px-1 max-md:[&>button]:text-[15px]"
      role="group"
      aria-label={label}
      style={{ "--n": options.length, "--i": i } as CSSProperties}
    >
      <span className="thumb" aria-hidden />
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TrenchesMap({
  id,
  title,
  sub,
  tiles,
  flagged,
  initial,
}: {
  id: string;
  title: ReactNode;
  sub: ReactNode;
  tiles: TrenchLite[];
  /** The hidden tokens' list, rendered on the server, shown with the flagged tiles */
  flagged: ReactNode;
  /** The cookie's value as the server read it, so the first render matches the browser's */
  initial: string;
}) {
  const pref = parseTrenchPref(useSyncExternalStore(subscribe, getSnapshot, () => initial));
  const { win, size } = pref;
  const [show, setShow] = useState(false);

  const total = tiles.length;
  const hidden = tiles.filter((t) => t.level === "likely-rug").length;
  const pool = useMemo(() => (show ? tiles : tiles.filter((t) => t.level !== "likely-rug")), [tiles, show]);
  const sized = useMemo(() => pool.filter((t) => metricOf(t, size) > 0), [pool, size]);
  const items = useMemo(() => sized.map((t) => toItem(t, win, size)), [sized, win, size]);
  const byMint = useMemo(() => new Map(tiles.map((t) => [t.mint, t])), [tiles]);
  const left = pool.length - sized.length;
  const scale = TRENCH_SCALES[win];
  const sizeMeta = TRENCH_SIZES.find((s) => s.key === size) ?? TRENCH_SIZES[0];
  const clean = sized.filter((t) => t.level !== "likely-rug");
  const traded = clean.reduce((s, t) => s + t.volume, 0);
  const missing = clean.filter((t) => t.c[win] == null).length;

  return (
    <div>
      <SectionHead
        id={id}
        title={title}
        sub={sub}
        tools={
          <>
            <Seg value={win} options={TRENCH_WINS.map((w) => ({ key: w, label: w }))} onChange={(w) => writePref({ ...pref, win: w })} label="Colour the tiles by the price change over" />
            <Seg value={size} options={TRENCH_SIZES.map((s) => ({ key: s.key, label: s.short }))} onChange={(s) => writePref({ ...pref, size: s })} label="Size the tiles by" />
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-cell text-pretty text-ink-2">
          <span className="num text-ink">{clean.length}</span> tokens, <span className="num text-ink">{fmtTotal(traded)}</span> traded in 24h
          <span className="text-ink-3">, GeckoTerminal</span>
          {left > 0 ? <span className="text-ink-3">. {left} without a {size === "cap" ? "market cap" : sizeMeta.label.toLowerCase()} left out</span> : null}
          {missing > 0 ? <span className="text-ink-3">. {missing} with no {win} change drawn dark</span> : null}
        </p>
        {hidden > 0 ? (
          <div className="flex items-center gap-3">
            <span className="text-label text-ink-3" aria-live="polite">
              <span className="num text-ink-2">{hidden}</span> of <span className="num">{total}</span> {show ? "flagged by screening, drawn hollow" : "hidden by screening"}
            </span>
            <Toggle pressed={show} onChange={setShow} title="Show the tokens hidden for likely rug signals, drawn hollow" className="max-md:h-11">
              Show flagged
            </Toggle>
          </div>
        ) : null}
      </div>
      {items.length ? (
        <Heatmap
          id="trenches-map"
          items={items}
          grouped
          groupNoun="tokens"
          groupStat="median"
          aspect={1.35}
          scale={scale}
          window="24h"
          readout={false}
          idle={<TrenchReadout byMint={byMint} items={items} win={win} scale={scale} />}
          mobile={{ aspect: 4 / 5, limit: MOBILE_LIMIT }}
          ariaLabel={`Solana trenches heat map: area by ${sizeMeta.noun}, colour by ${win} change`}
        />
      ) : (
        <p className="rounded-[10px] bg-pane px-5 py-4 text-cell text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)]">No token on the map has a {sizeMeta.label.toLowerCase()} to size it by.</p>
      )}
      {show ? flagged : null}
    </div>
  );
}

/** Tiles on the phone layout (4:5): the largest tokens, so every label fits; the shared map adds a "more" tile. */
const MOBILE_LIMIT = 22;

function fmtTotal(v: number): string {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${Math.round(v)}`;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const tileOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-hm]") : null);
const visible = (el: HTMLElement) => el.getClientRects().length > 0;
type Pt = { el: HTMLElement; x: number; y: number; a: number };

function tone(c: number | null | undefined, scale: HeatScale, mute = false): string {
  if (c == null || Math.abs(c) < scale.dead) return "text-ink-2";
  if (c > 0) return mute ? "text-up-mute" : "text-up";
  return mute ? "text-down-mute" : "text-down";
}

/**
 * The bar's readout: the window's summary while nothing is hovered, the token
 * under the pointer (or keyboard focus) otherwise. It also owns the map's
 * keyboard model (one tab stop, arrow keys to the nearest tile, Home and End
 * for the largest and smallest) and the legend pointer, by event delegation on
 * the map root, since the Heatmap's own readout is off.
 */
function TrenchReadout({ byMint, items, win, scale }: { byMint: Map<string, TrenchLite>; items: HeatItem[]; win: TrenchWin; scale: HeatScale }) {
  const ref = useRef<HTMLSpanElement>(null);
  // hot: the tile under the mouse or keyboard focus. picked: the tile selected by a tap (touch has no hover).
  const [hot, setHot] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef<string | null>(null);
  const pick = (m: string | null) => {
    pickedRef.current = m;
    setPicked(m);
  };
  const mint = hot ?? picked;
  const t = mint ? (byMint.get(mint) ?? null) : null;

  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>(".hm");
    const maps = root?.querySelector<HTMLElement>(".hm-maps");
    if (!root || !maps) return;
    let pts: Pt[] | null = null;
    let lastType = "";
    const noHover = window.matchMedia("(hover: none)");
    const touchy = () => lastType === "touch" || lastType === "pen" || noHover.matches;
    const show = (el: HTMLElement | null) => setHot(el?.dataset.mint ?? null);
    const down = (e: PointerEvent) => {
      lastType = e.pointerType;
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = tileOf(e.target);
      if (el) show(el);
    };
    // Touch: the first tap on a tile selects it (the readout panel opens under the map); a second tap on it follows the link.
    const click = (e: MouseEvent) => {
      const el = tileOf(e.target);
      const m = el?.dataset.mint;
      if (!el || !m || !touchy() || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (pickedRef.current === m) return;
      e.preventDefault();
      pickedRef.current = m;
      setPicked(m);
    };
    const leave = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const a = document.activeElement;
      if (a instanceof HTMLElement && maps.contains(a) && a.matches("[data-hm]")) show(a);
      else setHot(null);
    };
    const focusIn = (e: FocusEvent) => {
      const el = tileOf(e.target);
      const layer = el?.closest<HTMLElement>(".hm-map");
      if (!el || !layer) return;
      const tiles = [...layer.querySelectorAll<HTMLElement>("[data-hm]")];
      for (const x of tiles) x.tabIndex = x === el ? 0 : -1;
      if (!pts || !pts.some((p) => p.el === el)) {
        pts = tiles.filter(visible).map((x) => {
          const r = x.getBoundingClientRect();
          return { el: x, x: r.left + r.width / 2, y: r.top + r.height / 2, a: r.width * r.height };
        });
      }
      show(el);
    };
    const focusOut = (e: FocusEvent) => {
      if (maps.contains(e.relatedTarget as Node | null)) return;
      pts = null;
      setHot(null);
    };
    const key = (e: KeyboardEvent) => {
      const from = tileOf(e.target);
      if (!from || e.altKey || e.metaKey || e.ctrlKey) return;
      const all = pts ?? [];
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
    // A relayout (new window, size or flagged set) moves every tile: drop the cached positions.
    const reset = new MutationObserver(() => {
      pts = null;
    });
    reset.observe(maps, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    maps.addEventListener("pointerdown", down);
    maps.addEventListener("click", click, true);
    maps.addEventListener("pointerover", over);
    maps.addEventListener("pointerleave", leave);
    maps.addEventListener("focusin", focusIn);
    maps.addEventListener("focusout", focusOut);
    maps.addEventListener("keydown", key);
    return () => {
      reset.disconnect();
      maps.removeEventListener("pointerdown", down);
      maps.removeEventListener("click", click, true);
      maps.removeEventListener("pointerover", over);
      maps.removeEventListener("pointerleave", leave);
      maps.removeEventListener("focusin", focusIn);
      maps.removeEventListener("focusout", focusOut);
      maps.removeEventListener("keydown", key);
    };
  }, []);

  // The shared map words its group-header tooltips and legend note for its own window; name the window shown instead.
  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>(".hm");
    if (!root) return;
    for (const el of root.querySelectorAll<HTMLElement>(".hm-gc[title]")) el.title = el.title.replace(/\b(5m|1h|6h|24h) change\b/g, `${win} change`);
    for (const el of root.querySelectorAll<HTMLElement>(".hm-leg")) {
      if (el.title) el.title = el.title.replace(/median (5m|1h|6h|24h) change/g, `median ${win} change`);
      const al = el.getAttribute("aria-label");
      if (al) el.setAttribute("aria-label", al.replace(/median (5m|1h|6h|24h) change/g, `median ${win} change`));
    }
  });

  // The tapped tile keeps a bright edge while its panel is open (touch has no hover state to show it).
  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>(".hm");
    if (!root || !picked) return;
    const els = [...root.querySelectorAll<HTMLElement>("[data-hm]")].filter((x) => x.dataset.mint === picked);
    for (const x of els) x.style.boxShadow = "inset 0 0 0 2px rgb(247 245 241 / 0.9)";
    return () => {
      for (const x of els) x.style.boxShadow = "";
    };
  }, [picked, items]);

  // A tap opens the panel under the map, which can sit below the fold on a phone: bring its first row (the token and its
  // change) into view, clear of the bottom tab bar (scroll-margin on that row), without moving the page when it shows already.
  useEffect(() => {
    if (!picked) return;
    const head = ref.current?.querySelector<HTMLElement>("[data-picked-head]");
    if (!head) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    head.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [picked]);

  // Legend pointer for the hovered tile.
  const hc = t ? t.c[win] : null;
  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>(".hm");
    if (!root) return;
    if (hc != null && Number.isFinite(hc)) {
      root.style.setProperty("--hm-ptr", heatLegendPos(hc, scale).toFixed(4));
      root.setAttribute("data-hot", "");
    } else {
      root.removeAttribute("data-hot");
    }
  }, [hc, scale]);

  return (
    <span ref={ref} className="flex w-full min-w-0" aria-live="polite" aria-atomic="true">
      {t && mint === picked ? (
        <>
          {/* The panel needs the narrow bar (under 900px of map), where the readout grows; the wide bar is one fixed-height line. */}
          <span className="contents @min-[900px]/hm:hidden">
            <Picked t={t} win={win} scale={scale} onClose={() => pick(null)} />
          </span>
          <span className="contents @max-[900px]/hm:hidden">
            <Hovered t={t} win={win} scale={scale} />
          </span>
        </>
      ) : t ? (
        <Hovered t={t} win={win} scale={scale} />
      ) : (
        <Idle items={items} win={win} scale={scale} />
      )}
    </span>
  );
}

function Idle({ items, win, scale }: { items: HeatItem[]; win: TrenchWin; scale: HeatScale }) {
  const rows = items.filter((i) => !i.flagged && i.change != null && Number.isFinite(i.change)) as (HeatItem & { change: number })[];
  if (!rows.length) return <span>No {win} changes in this view.</span>;
  const up = rows.filter((r) => r.change > 0).length;
  const down = rows.filter((r) => r.change < 0).length;
  const med = median(rows.map((r) => r.change));
  const best = rows.reduce((a, b) => (b.change > a.change ? b : a));
  const worst = rows.reduce((a, b) => (b.change < a.change ? b : a));
  const mute = (c: number) => tone(c, scale, true);
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-6 gap-y-1">
      <span className="whitespace-nowrap">
        <span className="num text-[15px] text-up-mute">{up}</span> up <span className="num ml-2 text-[15px] text-down-mute">{down}</span> down in {win}
      </span>
      {med != null ? (
        <span className="whitespace-nowrap">
          Median {win} <span className={`num text-[15px] ${mute(med)}`}>{fmtHeatPct(med)}</span>
        </span>
      ) : null}
      <span className="whitespace-nowrap">
        Best <span className="text-ink-2">{best.label}</span> <span className={`num text-[15px] ${mute(best.change)}`}>{fmtHeatPct(best.change)}</span>
      </span>
      <span className="whitespace-nowrap">
        Worst <span className="text-ink-2">{worst.label}</span> <span className={`num text-[15px] ${mute(worst.change)}`}>{fmtHeatPct(worst.change)}</span>
      </span>
      <span className="hidden basis-full pt-1 text-ink-3 [@media(hover:none)]:block">Tap a tile for its figures; tap it again to open the token.</span>
    </span>
  );
}

function Stack({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={`flex min-w-0 shrink-0 flex-col ${className ?? ""}`}>
      <span className="text-[13px] leading-[18px] whitespace-nowrap text-ink-3">{label}</span>
      <span className="text-[15px] leading-5 whitespace-nowrap text-ink">{children}</span>
    </span>
  );
}

function Logo({ t, size }: { t: TrenchLite; size: number }) {
  const letters = (t.label || t.name || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  return (
    <span className="relative inline-flex flex-none items-center justify-center overflow-hidden rounded-[8px] bg-raised text-[13px] font-semibold text-ink-2" style={{ width: size, height: size }}>
      {t.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- token logos from GeckoTerminal
        <img src={t.image} alt="" width={size} height={size} className="size-full object-cover" />
      ) : (
        <span aria-hidden>{letters}</span>
      )}
    </span>
  );
}

/**
 * The readout for a tapped tile: a stacked panel sized for a phone. The token,
 * the change over the window shown, the other three windows, its facts as an
 * open two-column grid, any screening signals, then Open and Close (44px).
 */
function Picked({ t, win, scale, onClose }: { t: TrenchLite; win: TrenchWin; scale: HeatScale; onClose: () => void }) {
  const c = t.c[win];
  const others = TRENCH_WINS.filter((w) => w !== win);
  const flagged = t.level === "likely-rug";
  const winLabel = (w: TrenchWin) => (w === "24h" && t.young ? "Since launch" : w);
  return (
    <span className="flex w-full min-w-0 flex-col gap-5 pt-1 pb-2">
      <span data-picked-head className="flex min-w-0 scroll-mt-20 scroll-mb-[calc(var(--mobile-nav-h,0px)+120px)] items-center justify-between gap-4">
        <span className="flex min-w-0 items-center gap-3">
          <Logo t={t} size={36} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-[15px] leading-5 font-semibold text-ink-hi">{t.name || t.label}</span>
            <span className="truncate text-[13px] leading-[18px] text-ink-3">{t.label}</span>
          </span>
        </span>
        <span className="flex flex-none flex-col items-end">
          <span className="text-[13px] leading-[18px] text-ink-3">{win === "24h" && t.young ? "Since launch" : `${win} change`}</span>
          {c != null ? <span className={`num text-[20px] leading-6 ${tone(c, scale)}`}>{fmtHeatPct(c)}</span> : <span className="text-[15px] leading-6 text-ink-3">No data</span>}
        </span>
      </span>
      <span className="grid grid-cols-3 gap-4">
        {others.map((w) => (
          <Stack key={w} label={winLabel(w)}>
            {t.c[w] != null ? <span className={`num ${tone(t.c[w], TRENCH_SCALES[w], true)}`}>{fmtHeatPct(t.c[w])}</span> : <span className="text-ink-3">None</span>}
          </Stack>
        ))}
      </span>
      <span className="grid grid-cols-2 gap-x-4 gap-y-3">
        {t.facts
          .filter(([k]) => k !== "Screen")
          .map(([k, v]) => (
            <span key={k} className="flex min-w-0 flex-col">
              <span className="text-[13px] leading-[18px] text-ink-3">{k}</span>
              <span className="num text-[15px] leading-5 text-pretty text-ink">{v}</span>
            </span>
          ))}
      </span>
      {t.level !== "clear" && t.signals.length ? (
        <span className="flex min-w-0 flex-col">
          <span className={`text-[13px] leading-[18px] font-semibold ${flagged ? "text-warn" : "text-ink-2"}`}>{flagged ? "Likely rug signals (heuristic)" : "Caution signals (heuristic)"}</span>
          <span className="text-[15px] leading-5 text-pretty text-ink-2">{t.signals.join(", ")}</span>
          {t.lead ? <span className="mt-1 text-[13px] leading-[18px] text-pretty text-ink-3">{t.lead}</span> : null}
        </span>
      ) : (
        <span className="text-[13px] leading-[18px] text-ink-3">{t.facts.find(([k]) => k === "Screen")?.[1] ?? ""}</span>
      )}
      <span className="flex gap-3">
        <Link href={`/t/${t.mint}`} prefetch={false} className="btn btn-primary h-11 min-w-0 flex-1 text-[15px]">
          <span className="truncate">Open {t.label}</span>
        </Link>
        <button type="button" onClick={onClose} className="btn btn-quiet h-11 px-5 text-[15px]">
          Close
        </button>
      </span>
    </span>
  );
}

function Hovered({ t, win, scale }: { t: TrenchLite; win: TrenchWin; scale: HeatScale }) {
  const letters = (t.label || t.name || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  const c = t.c[win];
  const others = TRENCH_WINS.filter((w) => w !== win);
  const flagged = t.level === "likely-rug";
  return (
    <span className="hm-ro">
      <span className="flex max-w-[220px] min-w-0 flex-none items-center gap-3">
        <span className="relative inline-flex size-8 flex-none items-center justify-center overflow-hidden rounded-[8px] bg-raised text-[13px] font-semibold text-ink-2">
          {t.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- token logos from GeckoTerminal
            <img src={t.image} alt="" width={32} height={32} className="size-full object-cover" />
          ) : (
            <span aria-hidden>{letters}</span>
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] leading-5 font-semibold text-ink-hi">{t.name || t.label}</span>
          <span className="truncate text-[13px] leading-[18px] text-ink-3">{t.label}</span>
        </span>
      </span>
      <Stack label={win === "24h" && t.young ? "Since launch" : `${win} change`}>
        {c != null ? <span className={`num text-[17px] leading-5 ${tone(c, scale)}`}>{fmtHeatPct(c)}</span> : <span className="text-ink-3">No data</span>}
      </Stack>
      {others.map((w) => (
        <Stack key={w} label={w === "24h" && t.young ? "Since launch" : w} className="max-sm:hidden">
          {t.c[w] != null ? <span className={`num ${tone(t.c[w], TRENCH_SCALES[w], true)}`}>{fmtHeatPct(t.c[w])}</span> : <span className="text-ink-3">None</span>}
        </Stack>
      ))}
      {t.facts.slice(0, 3).map(([k, v]) => (
        <Stack key={k} label={k} className="max-lg:hidden">
          <span className="num">{v}</span>
        </Stack>
      ))}
      {t.level !== "clear" && t.signals.length ? (
        <span className="flex min-w-0 flex-1 basis-40 flex-col">
          <span className={`truncate text-[13px] leading-[18px] font-semibold ${flagged ? "text-warn" : "text-ink-2"}`}>
            {flagged ? "Likely rug signals (heuristic)" : "Caution signals (heuristic)"}
          </span>
          <span className="truncate text-[13px] leading-5 text-ink-2">{t.signals.slice(0, 3).join(", ")}</span>
        </span>
      ) : null}
    </span>
  );
}
