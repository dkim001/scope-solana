"use client";

import { useSyncExternalStore } from "react";

/**
 * The chart's visible time span, shared with the feed so a cluster's mini
 * ruler places its events along what the chart shows (7.1.2). The chart pane
 * publishes from its batched relayout (one rAF), so this updates at most once
 * a frame. Null until a chart has mounted, and always null on the server.
 */

export type VisibleSpan = { from: number; to: number } | null;

let span: VisibleSpan = null;
const subs = new Set<() => void>();

export function publishVisibleSpan(next: VisibleSpan): void {
  if (span === next || (span && next && span.from === next.from && span.to === next.to)) return;
  span = next;
  for (const fn of subs) fn();
}

function subscribe(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function useVisibleSpan(): VisibleSpan {
  return useSyncExternalStore(
    subscribe,
    () => span,
    () => null,
  );
}

/**
 * Phone hand-off (7.1.7): tapping a lane marker switches to the Why tab and
 * asks the feed to bring that row into view. Every mounted feed hears the
 * request; only the one that is visible once the tab has switched acts on it.
 */
const rowSubs = new Set<(entryId: string) => void>();

export function requestRowScroll(entryId: string): void {
  for (const fn of rowSubs) fn(entryId);
}

export function onRowScrollRequest(fn: (entryId: string) => void): () => void {
  rowSubs.add(fn);
  return () => {
    rowSubs.delete(fn);
  };
}
