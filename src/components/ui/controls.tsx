"use client";

import clsx from "clsx";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useLens, WINDOW_LABEL, type Window } from "@/components/site/lens";
import { Signed } from "./figure";

/**
 * Client controls for Scope v4 (docs/design-v4.md 4.6, 5.2, 5.6, 8.1, 11.2).
 * Each is a small island; keep them inside <Suspense> in server pages.
 */

/* ------------------------------------------------------------------ shared */

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(cb: () => void): () => void {
  const m = window.matchMedia(REDUCED);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

/** True while the user asks for reduced motion. False during SSR. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/* ------------------------------------------------------------------ CategoryTabs */

export type TabSpec<T extends string = string> = { id: T; label: ReactNode; count?: number | null };

/**
 * Big text tabs (`cat`, 18px, hub Markets) or detail tabs (`detail`, 14px,
 * bottom tabs) with a measured underline (ResizeObserver). A tab whose count
 * is 0 is not rendered; counts sit inside the label. Arrow keys, Home and End
 * move the selection (roving tabindex).
 */
export function CategoryTabs<T extends string>({
  tabs,
  value,
  onChange,
  variant = "cat",
  className,
  label,
}: {
  tabs: TabSpec<T>[];
  value: T;
  onChange: (id: T) => void;
  variant?: "cat" | "detail";
  className?: string;
  label?: string;
}) {
  const shown = tabs.filter((t) => t.count !== 0);
  const listRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const sig = shown.map((t) => `${t.id}:${t.count ?? ""}`).join("|");

  useLayoutEffect(() => {
    const list = listRef.current;
    const line = lineRef.current;
    if (!list || !line) return;
    const place = () => {
      const active = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!active) {
        line.style.opacity = "0";
        return;
      }
      const first = !placed.current;
      if (first) line.style.transition = "none";
      line.style.setProperty("--x", `${active.offsetLeft}px`);
      line.style.setProperty("--w", `${active.offsetWidth}px`);
      line.style.opacity = "1";
      if (first) {
        void line.offsetWidth; // commit the first position without animating from 0
        line.style.transition = "";
        placed.current = true;
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(list);
    list.querySelectorAll('[role="tab"]').forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [value, sig]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!shown.length) return;
    const i = Math.max(0, shown.findIndex((t) => t.id === value));
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % shown.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + shown.length) % shown.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = shown.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const id = shown[next].id;
    onChange(id);
    listRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(id)}"]`)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      className={clsx(variant === "cat" ? "tabs-cat" : "tabs-detail", className)}
      onKeyDown={onKeyDown}
    >
      {shown.map((t) => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" data-tab={t.id} aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(t.id)}>
            {t.label}
            {t.count != null ? <span className="count">{t.count.toLocaleString("en-US")}</span> : null}
          </button>
        );
      })}
      <span ref={lineRef} className="tab-underline" aria-hidden style={{ opacity: 0 }} />
    </div>
  );
}

/* ------------------------------------------------------------------ PillTabs, QuietSelect (v5) */

/**
 * Pill tabs (v5 controls): 36px pills on one fill ladder, the selected one lifted to ink-hi. For list
 * switchers beside a section title ("Market cap", "Top movers", "New"). Counts of 0 hide the tab, as in
 * CategoryTabs. Arrow keys, Home and End move the selection (roving tabindex).
 */
export function PillTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: ReactNode; count?: number | null }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
  className?: string;
}) {
  const shown = options.filter((o) => o.count !== 0);
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!shown.length) return;
    const i = Math.max(0, shown.findIndex((o) => o.value === value));
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % shown.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + shown.length) % shown.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = shown.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(shown[next].value);
    ref.current?.querySelector<HTMLElement>(`[data-pill="${CSS.escape(shown[next].value)}"]`)?.focus();
  };
  return (
    <div ref={ref} role="tablist" aria-label={label} className={clsx("pills", className)} onKeyDown={onKeyDown}>
      {shown.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="tab" data-pill={o.value} aria-selected={on} tabIndex={on ? 0 : -1} className="pill" onClick={() => onChange(o.value)}>
            {o.label}
            {o.count != null ? <span className="count">{o.count.toLocaleString("en-US")}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Quiet dropdown (v5 controls): a native <select> on the control fill with a drawn chevron, 36px tall.
 * TradingView's heat map uses three of these (universe, size, colour). The visible text is the option
 * label; `label` names the choice for screen readers ("Size by").
 */
export function QuietSelect<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <select aria-label={label} className={clsx("dd", className)} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------------ Toggle */

/** Preset or layer toggle (`.preset`, aria-pressed), with an optional count. */
export function Toggle({
  pressed,
  onChange,
  children,
  count,
  title,
  className,
}: {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  children: ReactNode;
  count?: number | null;
  title?: string;
  className?: string;
}) {
  return (
    <button type="button" className={clsx("preset", className)} aria-pressed={pressed} title={title} onClick={() => onChange(!pressed)}>
      {children}
      {count != null ? <span className="count">{count.toLocaleString("en-US")}</span> : null}
    </button>
  );
}

/* ------------------------------------------------------------------ Disclosure */

/**
 * Grid-rows disclosure (Avalanche): 0fr to 1fr over 320ms. The summary is a
 * quiet text button ("All checks 9"); `openSummary` replaces it while open.
 * Closed content is inert, so it is skipped by focus and screen readers.
 */
export function Disclosure({
  summary,
  openSummary,
  defaultOpen = false,
  children,
  className,
  buttonClassName,
}: {
  summary: ReactNode;
  openSummary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={className}>
      <button type="button" className={buttonClassName ?? "txt-btn"} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {open && openSummary != null ? openSummary : summary}
      </button>
      <div id={id} className="disclosure" data-open={open} inert={!open}>
        <div>{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Roll */

type Dir = "up" | "down";
type RollState = { n: number; dir: Dir | null; changed: boolean[] };

/**
 * Masked digit rise (SharpLink) for hero figures only. Plain text on first
 * render. Only when `text` changes after mount (a refetch returned a
 * different value) are the changed characters re-keyed with data-dir, keys
 * aligned from the right. A length change, a non-digit first difference or
 * reduced motion swaps the text with no roll. `dim` keeps the hero styling:
 * "unit" shrinks a trailing K/M/B/T, "frac" dims the fraction.
 */
export function Roll({
  text,
  className,
  ariaLabel,
  dim,
}: {
  text: string;
  className?: string;
  ariaLabel?: string;
  dim?: "unit" | "frac";
}) {
  const reduce = useReducedMotion();
  const [prev, setPrev] = useState(text);
  const [roll, setRoll] = useState<RollState>({ n: 0, dir: null, changed: [] });
  if (text !== prev) {
    setPrev(text);
    let next: RollState = { n: roll.n + 1, dir: null, changed: [] };
    if (!reduce && text.length === prev.length) {
      const changed = [...text].map((c, i) => c !== prev[i]);
      const first = changed.indexOf(true);
      const a = prev[first];
      const b = text[first];
      if (first >= 0 && /\d/.test(a) && /\d/.test(b)) next = { n: roll.n + 1, dir: b > a ? "up" : "down", changed };
    }
    setRoll(next);
  }

  const chars = [...text];
  const len = chars.length;
  const unitAt = dim === "unit" && /[KMBT]$/.test(text) ? len - 1 : -1;
  const fracAt = dim === "frac" ? text.lastIndexOf(".") : -1;
  const order = chars.map((_, i) => (roll.dir && roll.changed[i] ? roll.changed.slice(0, i).filter(Boolean).length : -1));

  return (
    <span className={clsx("roll", className)} role="img" aria-label={ariaLabel ?? text}>
      {chars.map((c, i) => {
        const fromRight = len - 1 - i;
        const moving = order[i] >= 0;
        const cls = i === unitAt ? "fig-unit" : fracAt >= 0 && i >= fracAt ? "fig-frac" : undefined;
        return (
          <span
            key={moving ? `${fromRight}-${roll.n}` : `${fromRight}`}
            data-dir={moving ? roll.dir ?? undefined : undefined}
            className={cls}
            style={moving ? ({ "--i": order[i] } as CSSProperties) : undefined}
            aria-hidden
          >
            {c}
          </span>
        );
      })}
    </span>
  );
}

/* ------------------------------------------------------------------ useChangeFlash */

/**
 * Value flash (pump.fun) for table and card cells: returns "flash-up",
 * "flash-down" or "" and alternates the keyframe name on each change, so a
 * repeat change in the same direction flashes again. Never fires on first
 * render or when either value is null.
 */
export function useChangeFlash(value: number | null): string {
  const [prev, setPrev] = useState(value);
  const [state, setState] = useState({ n: 0, cls: "" });
  if (!Object.is(value, prev)) {
    setPrev(value);
    if (prev != null && value != null && Number.isFinite(prev) && Number.isFinite(value) && value !== prev) {
      const n = state.n + 1;
      setState({ n, cls: `${value > prev ? "flash-up" : "flash-down"}${n % 2 === 0 ? " flash-2" : ""}` });
    }
  }
  return state.cls;
}

/* ------------------------------------------------------------------ CopyButton */

/** The word "Copy", which reads "Copied" for 1200ms. */
export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 1200);
    return () => window.clearTimeout(t);
  }, [done]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
    } catch {
      /* clipboard blocked: leave the label as it was */
    }
  };
  return (
    <button type="button" className={clsx("txt-btn", className)} data-done={done} onClick={copy} aria-live="polite">
      {done ? "Copied" : label}
    </button>
  );
}

/* ------------------------------------------------------------------ useHotkeys */

/**
 * Keyboard shortcuts on window keydown. Keys are `e.key` values with single
 * characters lowercased ("d", "1", "/", "Escape"), or "mod+k" for ⌘K / Ctrl K.
 * Ignored while typing in an input, textarea, select or contenteditable, and
 * when Alt or Shift is held. A matched key calls preventDefault.
 */
export function useHotkeys(map: Record<string, (e: KeyboardEvent) => void>, enabled = true): void {
  const ref = useRef(map);
  useLayoutEffect(() => {
    ref.current = map;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const mod = e.metaKey || e.ctrlKey;
      const fn = mod ? ref.current[`mod+${k}`] : ref.current[k];
      if (!fn) return;
      e.preventDefault();
      fn(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/* ------------------------------------------------------------------ WindowCells */

/**
 * Window cells (GMGN, Birdeye, Fomo): the token rail's lens control on
 * desktop. Each cell shows its window and the price change in it; a null
 * cell is disabled and shows only its label. Selecting one sets the lens.
 */
export function WindowCells({ cells, className }: { cells: { w: Window; value: number | null }[]; className?: string }) {
  const { w, setW } = useLens();
  return (
    <div
      className={clsx("win", className)}
      role="group"
      aria-label="Window"
      style={cells.length !== 4 ? { gridTemplateColumns: `repeat(${Math.max(1, cells.length)}, minmax(0, 1fr))` } : undefined}
    >
      {cells.map((c) => {
        const none = c.value == null || !Number.isFinite(c.value);
        return (
          <button key={c.w} type="button" aria-pressed={w === c.w} disabled={none} onClick={() => setW(c.w)}>
            <span className="k">{WINDOW_LABEL[c.w]}</span>
            {none ? null : <Signed value={c.value} className="v" />}
          </button>
        );
      })}
    </div>
  );
}
