"use client";

import clsx from "clsx";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Phone helpers for the chrome (mobile pass, 2026-12-04).
 *
 * `useIsPhone()` is true below 768px, the width where the top bar turns
 * compact and the bottom tab bar takes over the five pages (see --mobile-nav-h
 * in globals.css). False on the server, so server HTML is the desktop shape
 * and client islands switch after hydration.
 *
 * `<Sheet>` is the bottom sheet the chrome uses on phones (watchlist quote,
 * watchlist manage, Market): a liquid-glass panel that rises from the bottom
 * edge over a scrim, with a header (title and Done) that can be dragged down
 * to dismiss. It locks page scroll while open, closes on Escape, a scrim tap
 * or Done, moves focus into itself and gives it back on close. The body
 * scrolls inside the sheet and keeps clear of the home indicator
 * (safe-area-inset-bottom).
 */

export const PHONE_QUERY = "(max-width: 767px)";

function subscribePhone(cb: () => void) {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

export function Sheet({
  label,
  title,
  aside,
  onClose,
  children,
  className,
}: {
  /** Accessible name when `title` is not plain text */
  label?: string;
  title: ReactNode;
  /** Quiet line on the right of the title, before Done */
  aside?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const uid = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const [closing, setClosing] = useState(false);
  const [dy, setDy] = useState(0);
  const drag = useRef<{ y: number; id: number; t: number } | null>(null);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const dismiss = useCallback(() => setClosing(true), []);

  // Let the slide-down play, then unmount.
  useEffect(() => {
    if (!closing) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => closeRef.current(), reduce ? 0 : 200);
    return () => window.clearTimeout(t);
  }, [closing]);

  // Lock page scroll, take focus, close on Escape; give focus back on unmount.
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, [dismiss]);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    drag.current = { y: e.clientY, id: e.pointerId, t: performance.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setDy(Math.max(0, e.clientY - d.y));
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const moved = Math.max(0, e.clientY - d.y);
    const fast = moved > 24 && moved / Math.max(1, performance.now() - d.t) > 0.5;
    if (moved > 96 || fast) dismiss();
    else setDy(0);
  };

  return createPortal(
    <>
      <div className="sheet-scrim" data-closing={closing || undefined} aria-hidden="true" onClick={dismiss} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={label ? undefined : `${uid}-t`}
        tabIndex={-1}
        className={clsx("sheet", className)}
        data-closing={closing || undefined}
        data-dragging={dy > 0 || undefined}
        style={dy ? { transform: `translateY(${dy}px)` } : undefined}
      >
        <div className="sheet-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div id={`${uid}-t`} className="sheet-title">
            {title}
          </div>
          {aside ? <div className="sheet-aside">{aside}</div> : null}
          <button type="button" className="sheet-done" onClick={dismiss}>
            Done
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}
