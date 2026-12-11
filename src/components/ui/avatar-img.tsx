"use client";

import { useState } from "react";

/**
 * The avatar's image, swapped for the initials when it fails to load (a dead
 * logo URL used to leave an empty square). Client-only because it needs onError.
 */
export function AvatarImg({ src, size, eager, letters }: { src: string; size: number; eager: boolean; letters: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span aria-hidden>{letters}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- token logos from CoinGecko and GeckoTerminal
    <img src={src} alt="" width={size} height={size} decoding="async" loading={eager ? "eager" : "lazy"} onError={() => setFailed(true)} />
  );
}
