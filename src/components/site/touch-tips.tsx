"use client";

import { useEffect } from "react";

/**
 * Tap equivalent for the hover-only Term tooltips (components/ui/viz.tsx),
 * site-wide, from one listener in the root layout.
 *
 * On a touch or pen tap, a `.term` toggles `data-open` (CSS shows its tip),
 * every other open term closes, and a tap anywhere else closes them all. A tap
 * on a term inside a link or a clickable row explains the term instead of
 * following the link. Once open, the tip is nudged sideways so it stays 12px
 * inside the viewport (a tip near a phone's edge never widens the page).
 * Mouse and keyboard keep the CSS behaviour (hover after 250ms, focus-visible).
 */
export function TouchTips() {
  useEffect(() => {
    let tapTerm: Element | null = null;
    const timers = new Set<number>();

    // A closing tip keeps its sideways nudge through the fade-out (so it never swings past the screen edge
    // and widens the page for a frame); the nudge is dropped once it has faded, unless it reopened.
    const closeAll = (except?: Element | null) => {
      for (const el of Array.from(document.querySelectorAll(".term[data-open]"))) {
        if (el === except) continue;
        el.removeAttribute("data-open");
        const tip = el.querySelector<HTMLElement>(":scope > .term-tip");
        if (!tip) continue;
        const t = window.setTimeout(() => {
          timers.delete(t);
          if (!el.hasAttribute("data-open") && !el.matches(":hover, :focus")) unfit(tip);
        }, 240);
        timers.add(t);
      }
    };

    const unfit = (tip: HTMLElement) => {
      for (const prop of ["left", "right", "translate"]) tip.style.removeProperty(prop);
    };

    // Moves the tip with `left` (a layout offset, not a transform: a transformed box still counts toward the
    // page's scrollable width, so a nudged tip would widen the page anyway).
    const fit = (term: Element) => {
      const tip = term.querySelector<HTMLElement>(":scope > .term-tip");
      if (!tip) return;
      unfit(tip);
      const vw = document.documentElement.clientWidth;
      const r = tip.getBoundingClientRect();
      let dx = 0;
      if (r.right > vw - 12) dx = vw - 12 - r.right;
      if (r.left + dx < 12) dx = 12 - r.left;
      if (Math.abs(dx) < 0.5) return;
      const anchor = term.getBoundingClientRect();
      tip.style.left = `${Math.round(r.left + dx - anchor.left)}px`;
      tip.style.right = "auto";
      tip.style.translate = "none";
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        tapTerm = null;
        return;
      }
      const term = (e.target as Element | null)?.closest?.(".term") ?? null;
      tapTerm = term;
      if (!term) {
        closeAll();
        const a = document.activeElement;
        if (a instanceof HTMLElement && a.closest(".term")) a.blur();
        return;
      }
      closeAll(term);
      if (term.hasAttribute("data-open")) {
        term.removeAttribute("data-open");
        if (term instanceof HTMLElement) term.blur();
      } else {
        term.setAttribute("data-open", "");
        // Fit now (reading the rect forces layout, so the tip is never drawn past the edge), and again after
        // the next frame in case a font or the tip's content settled late.
        fit(term);
        requestAnimationFrame(() => {
          if (term.hasAttribute("data-open")) fit(term);
        });
      }
    };

    // The tap that opened a tip must not also follow a link or press a row around it.
    const onClick = (e: MouseEvent) => {
      if (!tapTerm) return;
      const term = (e.target as Element | null)?.closest?.(".term") ?? null;
      if (term && term === tapTerm) {
        e.preventDefault();
        e.stopPropagation();
      }
      tapTerm = null;
    };

    const onScroll = () => closeAll();

    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("click", onClick, true);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      for (const t of timers) window.clearTimeout(t);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return null;
}
