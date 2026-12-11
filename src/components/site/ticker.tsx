"use client";

import clsx from "clsx";
import { useSyncExternalStore } from "react";

/**
 * One shared clock for the whole page (spec 8.3).
 *
 * A single module-level timer ticks once a second, aligned to the wall-clock
 * second. It starts with the first subscriber, stops with the last, and pauses
 * while the tab is hidden. Each hook quantises the time to its own period, so a
 * component re-renders only when its value changes (UpdatedAgo every 5s, the
 * clock every 1s). The server snapshot is 0: SSR renders an empty fixed-width
 * slot and hydration can never mismatch.
 */

let current = 0;
let align: ReturnType<typeof setTimeout> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function tick() {
  current = Date.now();
  for (const l of listeners) l();
}

function startTimer() {
  if (align != null || timer != null || document.hidden) return;
  align = setTimeout(() => {
    align = null;
    tick();
    timer = setInterval(tick, 1000);
  }, 1000 - (Date.now() % 1000));
}

function stopTimer() {
  if (align != null) clearTimeout(align);
  if (timer != null) clearInterval(timer);
  align = null;
  timer = null;
}

function onVisibility() {
  if (document.hidden) {
    stopTimer();
  } else {
    tick();
    startTimer();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisibility);
    tick();
    startTimer();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibility);
      current = 0;
    }
  };
}

const serverSnapshot = () => 0;

/** The client's current time in ms, floored to `periodMs`. 0 on the server and before the first tick. */
export function useNow(periodMs = 1000): number {
  const period = Math.max(1000, periodMs);
  return useSyncExternalStore(subscribe, () => Math.floor(current / period) * period, serverSnapshot);
}

const two = (n: number) => String(n).padStart(2, "0");

/** "UTC 14:02:11", the client's real clock. Renders an empty 13ch slot until mounted. */
export function UtcClock({ className }: { className?: string }) {
  const now = useNow(1000);
  if (!now) return <span className={clsx("sb-clock inline-block min-w-[13ch]", className)} aria-hidden="true" />;
  const d = new Date(now);
  const hms = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
  return (
    <time dateTime={d.toISOString()} className={clsx("sb-clock inline-block min-w-[13ch]", className)}>
      <span className="text-ink-3">UTC</span> {hms}
    </time>
  );
}

/** Age in words: "just now", "35s ago", "4m ago", "2h ago", "3d ago". */
export function agoLabel(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/**
 * "32s ago" from a real timestamp (ms), re-labelled every 5s through the
 * shared ticker. Renders an empty fixed-width slot until mounted, and nothing
 * at all when there is no timestamp.
 */
export function UpdatedAgo({ at, className }: { at: number | null | undefined; className?: string }) {
  const now = useNow(5000);
  if (!at || !Number.isFinite(at)) return null;
  if (!now) return <span className={clsx("inline-block min-w-[7ch]", className)} aria-hidden="true" />;
  return (
    <time dateTime={new Date(at).toISOString()} className={clsx("inline-block min-w-[7ch]", className)}>
      {agoLabel(now - at)}
    </time>
  );
}
