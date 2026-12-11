"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * Shared client state for the v4 token workspace (spec 7.1 and 7.3).
 *
 * This file is the contract between the workspace shell (page, identity bar,
 * rail, bottom tabs) and the chart side (chart pane, catalyst lane, feed).
 * Both sides import from here; neither re-implements it.
 *
 * - hovered / pinned: catalyst ids. `active` is hovered ?? pinned.
 *   setPinned writes `#c=<id>` with history.replaceState (and clears it on
 *   null); a page loaded with `#c=<id>` starts pinned. Esc unpins. The write
 *   passes a null state so Next's patched replaceState adopts the new URL as
 *   its canonical one; copying Next's own state (`__NA`) would make Next skip
 *   it, and the next router.refresh() would put the stale hash back.
 * - scrub: what the identity hero shows while a catalyst or a chart candle is
 *   hovered. null means "show the live snapshot". Values must come from a real
 *   historical candle, never a fake tick.
 * - layers: chart layer toggles (catalysts and levels on, large trades off).
 * - expanded: the `E` key chart/tables split (`.main[data-expanded]`).
 * - mobileTab: the phone segmented tabs. Tapping a lane marker on a phone sets
 *   it to "why".
 */

export type DeskScrub = {
  /** For example "Market cap at 14:00 UTC Nov 30" ("FDV at ..." when the hero is an FDV). */
  label: string;
  /** Market cap (or FDV) at that candle; null when it can't be computed. */
  cap: number | null;
  /** Price at that candle. */
  price: number | null;
  /** Change shown beside the figure: the catalyst's move, or that candle against the live price. */
  change: number | null;
  /** What the change means, printed under it ("move", "since then"). */
  word?: string;
} | null;

export type DeskLayers = { catalysts: boolean; levels: boolean; trades: boolean };
export type DeskMobileTab = "overview" | "why" | "risk" | "holders";

export type DeskState = {
  hovered: string | null;
  setHovered: (id: string | null) => void;
  pinned: string | null;
  setPinned: (id: string | null) => void;
  /** hovered ?? pinned */
  active: string | null;
  scrub: DeskScrub;
  setScrub: (s: DeskScrub) => void;
  layers: DeskLayers;
  setLayer: (key: keyof DeskLayers, on: boolean) => void;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  mobileTab: DeskMobileTab;
  setMobileTab: (t: DeskMobileTab) => void;
};

const Ctx = createContext<DeskState | null>(null);

function readHash(): string | null {
  if (typeof window === "undefined") return null;
  const m = /(?:^#|&)c=([^&]+)/.exec(window.location.hash);
  return m ? decodeURIComponent(m[1]) : null;
}

function writeHash(id: string | null) {
  try {
    const url = new URL(window.location.href);
    url.hash = id ? `c=${encodeURIComponent(id)}` : "";
    if (url.href === window.location.href) return;
    window.history.replaceState(null, "", url.toString());
  } catch {
    // History can throw in sandboxed frames; the pin still works in memory.
  }
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function DeskStateProvider({ children, defaultLayers }: { children: ReactNode; defaultLayers?: Partial<DeskLayers> }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinnedState] = useState<string | null>(null);
  // The pin as of the last commit, so Esc can clear the hash outside a state updater.
  const pinnedRef = useRef<string | null>(null);
  useEffect(() => {
    pinnedRef.current = pinned;
  }, [pinned]);
  const [scrub, setScrub] = useState<DeskScrub>(null);
  const [layers, setLayers] = useState<DeskLayers>({ catalysts: true, levels: true, trades: false, ...defaultLayers });
  const [expanded, setExpanded] = useState(false);
  const [mobileTab, setMobileTab] = useState<DeskMobileTab>("overview");

  // A shared link with #c=<id> opens with that catalyst pinned.
  useEffect(() => {
    const id = readHash();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the URL hash once after hydration
    if (id) setPinnedState(id);
  }, []);

  const setPinned = useCallback((id: string | null) => {
    setPinnedState(id);
    writeHash(id);
  }, []);

  const setLayer = useCallback((key: keyof DeskLayers, on: boolean) => {
    setLayers((l) => (l[key] === on ? l : { ...l, [key]: on }));
  }, []);

  // Esc unpins and clears the hash.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || isTyping(e.target)) return;
      if (pinnedRef.current) writeHash(null);
      setPinnedState(null);
      setHovered(null);
      setScrub(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const value = useMemo<DeskState>(
    () => ({
      hovered,
      setHovered,
      pinned,
      setPinned,
      active: hovered ?? pinned,
      scrub,
      setScrub,
      layers,
      setLayer,
      expanded,
      setExpanded,
      mobileTab,
      setMobileTab,
    }),
    [hovered, pinned, setPinned, scrub, layers, setLayer, expanded, mobileTab],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The workspace state. Throws outside the provider so a wiring mistake shows up at once. */
export function useDeskState(): DeskState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDeskState must be used inside <DeskStateProvider>");
  return v;
}

/** For components that also render outside the workspace (null there). */
export function useDeskStateOptional(): DeskState | null {
  return useContext(Ctx);
}
