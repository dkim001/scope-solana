"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Segmented } from "@/components/ui/primitives";

/**
 * The Window lens (docs/design-v4.md 7.3): one control re-scopes the desk.
 *
 * The single source of truth is the `data-w` attribute on <html>. CSS shows
 * the matching server-rendered `[data-win]` variant, so a lens change never
 * re-renders server content and never goes back to the server. Client islands
 * read it through useLens(), which subscribes to the attribute.
 *
 * On mount the provider reads `?w=` first, then localStorage `tell:lens`
 * (try/catch), and writes the attribute. A change writes the attribute, the
 * `?w=` query (history.replaceState, no navigation) and localStorage. Keys
 * 1..n select `windows` in order (ignored while typing or with Alt/Shift).
 */

export type Window = "5m" | "1h" | "6h" | "24h";

export const WINDOW_LABEL: Record<Window, string> = { "5m": "5m", "1h": "1h", "6h": "6h", "24h": "24h" };

const STORAGE_KEY = "tell:lens";
const ALL: readonly Window[] = ["5m", "1h", "6h", "24h"];

type LensValue = { w: Window; setW: (w: Window) => void; windows: readonly Window[] };

const LensContext = createContext<LensValue | null>(null);

const isWindow = (v: unknown): v is Window => typeof v === "string" && (ALL as readonly string[]).includes(v);

function subscribe(onChange: () => void): () => void {
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-w"] });
  return () => mo.disconnect();
}

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function LensProvider({
  windows,
  defaultWindow = "24h",
  children,
}: {
  windows: readonly Window[];
  defaultWindow?: Window;
  children?: ReactNode;
}) {
  const key = windows.join(",");
  const offered = useMemo(() => key.split(",").filter(isWindow), [key]);
  const fallback: Window = offered.includes(defaultWindow) ? defaultWindow : (offered[offered.length - 1] ?? "24h");

  const w = useSyncExternalStore(
    subscribe,
    () => {
      const v = document.documentElement.dataset.w;
      return isWindow(v) && offered.includes(v) ? v : fallback;
    },
    () => fallback,
  );

  const setW = useCallback(
    (next: Window) => {
      if (!offered.includes(next)) return;
      document.documentElement.dataset.w = next;
      try {
        const url = new URL(window.location.href);
        if (next === fallback) url.searchParams.delete("w");
        else url.searchParams.set("w", next);
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch {
        /* URL sync is a convenience */
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* storage blocked: the lens still works for this page */
      }
    },
    [offered, fallback],
  );

  // Mount: ?w= first, then the stored choice, then the default. Unmount clears
  // the attribute so pages without a lens never hide [data-win] content.
  useEffect(() => {
    const root = document.documentElement;
    const fromUrl = new URLSearchParams(window.location.search).get("w");
    const stored = readStored();
    const pick = [fromUrl, stored].find((v): v is Window => isWindow(v) && offered.includes(v));
    root.dataset.w = pick ?? fallback;
    return () => {
      delete root.dataset.w;
    };
  }, [offered, fallback]);

  // Keys 1..n select the offered windows.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || e.metaKey || e.ctrlKey) return;
      if (isTypingTarget(e.target)) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > offered.length) return;
      e.preventDefault();
      setW(offered[n - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [offered, setW]);

  const value = useMemo<LensValue>(() => ({ w, setW, windows: offered }), [w, setW, offered]);
  return <LensContext.Provider value={value}>{children}</LensContext.Provider>;
}

const NOOP = () => {};
const FALLBACK: LensValue = { w: "24h", setW: NOOP, windows: [] };

/** `{ w, setW, windows }` for client islands. Outside a provider it reports 24h and ignores changes. */
export function useLens(): LensValue {
  return useContext(LensContext) ?? FALLBACK;
}

/** The lens as a segmented control (`primary` on the hub and the mobile token page: one per screen). */
export function LensControl({ primary = false, className }: { primary?: boolean; className?: string }) {
  const { w, setW, windows } = useLens();
  if (windows.length < 2) return null;
  return (
    <Segmented
      options={windows.map((x) => ({ value: x, label: WINDOW_LABEL[x] }))}
      value={w}
      onChange={setW}
      primary={primary}
      label="Window"
      className={className}
    />
  );
}
