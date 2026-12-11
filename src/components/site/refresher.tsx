"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Page-lifecycle helpers (spec 8.2). Each renders nothing visible; place them
 * inside <Suspense> like every client island.
 */

/**
 * Calls router.refresh() every `everyMs` while the tab is visible and online,
 * and once on return to the tab (or on reconnect) when more than `everyMs`
 * has passed. Server data stays cacheLife("minutes"), so the cost is bounded.
 */
export function Refresher({ everyMs = 60_000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const period = Math.max(15_000, everyMs);
    let last = Date.now();
    const canRun = () => document.visibilityState === "visible" && navigator.onLine;
    const run = () => {
      last = Date.now();
      router.refresh();
    };
    const id = setInterval(() => {
      if (canRun()) run();
    }, period);
    const onReturn = () => {
      if (canRun() && Date.now() - last > period) run();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [router, everyMs]);
  return null;
}

/**
 * Adds `.ready` to <html> once per page load, which lets the first-paint
 * stagger run (`.ready [data-enter]`). Server HTML is fully visible without
 * it, and router.refresh() never re-adds it.
 */
export function MarkReady() {
  useEffect(() => {
    document.documentElement.classList.add("ready");
  }, []);
  return null;
}

/**
 * The top bar's stuck state (spec 4.1): a 1px sentinel placed directly under
 * the `.topbar` header. When it scrolls under the header, the header gets
 * data-stuck="true" (glass and the scroll-edge fade). On locked desks the page
 * doesn't scroll, so the bar stays solid. Takes no net layout space.
 */
export function StuckSentinel() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    let header = el?.previousElementSibling ?? null;
    while (header && !header.classList.contains("topbar")) header = header.previousElementSibling;
    if (!el || !(header instanceof HTMLElement) || typeof IntersectionObserver === "undefined") return;
    const bar = header;
    const h = bar.offsetHeight || 52;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        bar.dataset.stuck = String(!entry.isIntersecting && entry.boundingClientRect.top < h);
      },
      { rootMargin: `-${h}px 0px 0px 0px`, threshold: 0 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete bar.dataset.stuck;
    };
  }, []);
  return <div ref={ref} aria-hidden="true" className="pointer-events-none -mb-px h-px" />;
}
