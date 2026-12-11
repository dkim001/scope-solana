"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * A KOL's X profile picture as a rounded square (never a circle). Tries `src`
 * (kolscan's copy of the X picture), then `fallback` (unavatar.io's X mirror),
 * then shows the initials, so a dead image host never leaves a broken icon.
 * Decorative: the KOL's name is always printed next to it.
 */
export function KolAvatar({
  src,
  fallback,
  initials,
  size = 32,
  radius,
  className,
  style,
  eager = false,
}: {
  src: string | null;
  fallback?: string | null;
  initials: string;
  size?: number;
  /** Corner radius in px; about a quarter of the size by default */
  radius?: number;
  className?: string;
  style?: CSSProperties;
  /** Load at once (a page's identity avatar); lazy by default */
  eager?: boolean;
}) {
  const chain = [src, fallback].filter((u): u is string => !!u);
  const [step, setStep] = useState(0);
  const url = chain[step] ?? null;
  const img = useRef<HTMLImageElement>(null);
  // An image that failed before hydration fired its error before React listened: catch it here.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setStep((n) => n + 1);
  }, [url]);
  return (
    <span
      aria-hidden="true"
      className={clsx("avatar", className)}
      style={{
        width: size,
        height: size,
        borderRadius: radius ?? Math.round(size * 0.26),
        fontSize: Math.max(13, Math.round(size * 0.36)),
        letterSpacing: "0.02em",
        ...style,
      }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          ref={img}
          src={url}
          alt=""
          width={size}
          height={size}
          decoding="async"
          loading={eager ? "eager" : "lazy"}
          referrerPolicy="no-referrer"
          onError={() => setStep((n) => n + 1)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
