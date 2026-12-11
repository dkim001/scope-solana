"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";

/**
 * Copies a sentence plus the current page URL (and an anchor), so a
 * post-mortem card can be pasted straight into a chat. A quiet `txt-btn`
 * that reads `copiedLabel` for 1.2s. For a bare address, use the foundation
 * CopyButton ("Copy").
 */
export function CopyButton({
  value,
  label,
  copiedLabel = "Copied",
  withLink,
  className,
}: {
  value: string;
  label: string;
  copiedLabel?: string;
  withLink?: { hash?: string };
  className?: string;
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 1200);
    return () => window.clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      data-done={done}
      aria-live="polite"
      onClick={async () => {
        let text = value;
        if (withLink) {
          const url = `${window.location.origin}${window.location.pathname}${window.location.search}${withLink.hash ? `#${withLink.hash}` : ""}`;
          text = `${value}\n${url}`;
        }
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
        } catch {
          // Clipboard blocked (insecure context or permissions): leave the label as is.
        }
      }}
      className={clsx("txt-btn", className)}
    >
      {done ? copiedLabel : label}
    </button>
  );
}
