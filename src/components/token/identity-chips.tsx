"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";

const DESK = "(min-width: 1024px)";

/**
 * The identity block's chip row on the desk: one line, and a chip that
 * doesn't fit is left out whole instead of being cut in half, so the order of
 * the children is the priority (a shorter chip after it can still show). Server HTML clips the row (overflow hidden);
 * once measured, the row stops clipping so a chip's tooltip can open over the
 * desk, and only the chips that wrapped are left out. Phones show every chip.
 */
export function ChipRow({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mq = window.matchMedia(DESK);
    // In order, a chip that wrapped leaves the flow, so a shorter chip after it can still take the room left.
    const measure = () => {
      const kids = Array.from(el.children) as HTMLElement[];
      for (const k of kids) k.style.display = "";
      if (!mq.matches || !kids.length) return;
      const top = kids[0].offsetTop;
      for (const k of kids) if (k.offsetTop > top + 1) k.style.display = "none";
    };
    measure();
    setMeasured(true);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // A chip that mounts later (the "Since your last look" chip reads localStorage) is measured too.
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    mq.addEventListener("change", measure);
    return () => {
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener("change", measure);
    };
  }, []);

  return (
    <div ref={ref} className={clsx(className, measured ? "lg:overflow-visible" : "lg:overflow-hidden")}>
      {children}
    </div>
  );
}
