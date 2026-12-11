"use client";

import clsx from "clsx";
import { Suspense, use, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Segmented } from "@/components/ui/primitives";
import type { TokenReport } from "@/lib/report";
import { buildPost } from "@/lib/share/post";

/**
 * Share (v5.1). The reason to use it is the text, not the picture: "Copy the
 * read" puts a ready-to-post summary on the clipboard (the move, the main
 * catalyst in plain words, the key risk and the Scope link), "Post on X"
 * opens X with the same text, and the image card sits underneath for anyone
 * who wants it.
 *
 * Speed: the sheet opens at once (the text is built from the report already
 * on the page, no fetch); the card PNG is keyed by the hour (?v=) so the
 * browser, the CDN and the server cache all keep it, it is warmed when the
 * pointer reaches the Share button, and it fades in over a placeholder.
 */

type Format = "landscape" | "square";

const hourNow = () => Math.floor(Date.now() / 3_600_000);

function cardUrl(address: string, format: Format, bucket: number, download = false): string {
  const q = new URLSearchParams();
  if (format === "square") q.set("format", "square");
  q.set("v", String(bucket));
  if (download) q.set("download", "1");
  return `/api/card/${address}?${q.toString()}`;
}

/** Clipboard write with a fallback for browsers that block the async API (non-secure origins, some in-app browsers). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Start loading a card PNG in the background, once per URL. */
const warmed = new Set<string>();
function warm(url: string) {
  if (typeof window === "undefined" || warmed.has(url)) return;
  warmed.add(url);
  const img = new window.Image();
  img.decoding = "async";
  img.src = url;
}

export function ShareButton({ r, largeCap, className }: { r: TokenReport; largeCap: Promise<boolean>; className?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const prefetch = () => warm(cardUrl(r.address, "landscape", hourNow()));
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen(true)}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        aria-haspopup="dialog"
        className={clsx("btn btn-primary", className)}
      >
        Share
      </button>
      {/* Portalled to <body>: inside the identity bar, the sheet would share its stacking context and sit under the desk. */}
      {open
        ? createPortal(
            // The large-cap promise has settled long before anyone clicks Share; Suspense covers the rare race.
            <Suspense fallback={null}>
              <ShareSheet
                r={r}
                largeCap={largeCap}
                onClose={() => {
                  setOpen(false);
                  btn.current?.focus();
                }}
              />
            </Suspense>,
            document.body,
          )
        : null}
    </>
  );
}

type Copied = "read" | "link" | null;

function ShareSheet({ r, largeCap, onClose }: { r: TokenReport; largeCap: Promise<boolean>; onClose: () => void }) {
  const large = use(largeCap);
  const [copied, setCopied] = useState<Copied>(null);
  const [failed, setFailed] = useState(false);
  const [format, setFormat] = useState<Format>("landscape");
  const [bucket] = useState(hourNow);
  const primary = useRef<HTMLButtonElement>(null);

  const url = `${window.location.origin}/t/${r.address}`;
  const post = useMemo(() => buildPost(r, url, { large }), [r, url, large]);
  const xHref = `https://x.com/intent/post?text=${encodeURIComponent(post.xText)}&url=${encodeURIComponent(url)}`;

  // The page behind doesn't scroll while the sheet is up, and focus starts on the main action.
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    primary.current?.focus({ preventScroll: true });
    return () => {
      html.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Once the sheet is up, warm the other shape so switching is instant.
  useEffect(() => {
    warm(cardUrl(r.address, "square", bucket));
  }, [r.address, bucket]);

  useEffect(() => {
    if (!copied && !failed) return;
    const t = window.setTimeout(() => {
      setCopied(null);
      setFailed(false);
    }, 1800);
    return () => window.clearTimeout(t);
  }, [copied, failed]);

  const doCopy = async (what: Exclude<Copied, null>) => {
    const ok = await copyText(what === "read" ? post.text : url);
    if (ok) setCopied(what);
    else setFailed(true);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 md:items-center md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-title"
    >
      <div
        className={clsx(
          // Phones: a bottom sheet over the tab bar, clear of the home indicator. Desk: a centred card.
          "rise flex max-h-[92dvh] w-full max-w-[600px] flex-col overflow-y-auto overscroll-contain rounded-t-2xl px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] md:rounded-2xl md:p-6",
          "max-md:border-x-0 max-md:border-b-0",
          // Liquid glass, with a solid fallback for reduced transparency.
          "border border-white/10 bg-[linear-gradient(180deg,rgb(255_255_255/0.07),rgb(255_255_255/0.025))] shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_8px_32px_rgb(0_0_0/0.35)] backdrop-blur-[24px] backdrop-saturate-[1.6]",
          "[@media(prefers-reduced-transparency:reduce)]:bg-pane [@media(prefers-reduced-transparency:reduce)]:bg-none [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="share-title" className="text-lead font-semibold tight text-ink-hi">
              Share {r.symbol}
            </h2>
            <p className="mt-0.5 text-label text-ink-3">A ready-to-post read of this token, from the data on this page.</p>
          </div>
          <button type="button" onClick={onClose} className="txt-btn shrink-0 max-md:-mt-2 max-md:-mr-2 max-md:min-h-11 max-md:px-3 max-md:text-[15px]">
            Close
          </button>
        </div>

        {/* The post, exactly as it will be copied */}
        <div className="mt-4 rounded-xl bg-black/30 px-4 py-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
          {post.lines.map((l) => (
            <p key={l.key} className={clsx("text-cell", l.key === "move" ? "font-medium text-ink-hi" : "mt-1.5 text-ink-2")}>
              {l.text}
            </p>
          ))}
          <p className="mt-1.5 truncate font-mono text-label text-ink-3">{url}</p>
        </div>

        {/* Large, thumb-height buttons on phones. */}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <button ref={primary} type="button" onClick={() => doCopy("read")} className="btn btn-primary h-11 max-md:h-12 max-md:text-[15px]">
            {copied === "read" ? "Copied" : "Copy the read"}
          </button>
          <a href={xHref} target="_blank" rel="noreferrer noopener" className="btn btn-quiet h-11 max-md:h-12 max-md:text-[15px]">
            Post on X
          </a>
        </div>
        <p className="mt-2 min-h-[18px] text-label text-ink-3" aria-live="polite">
          {failed
            ? "Your browser blocked the clipboard. Select the text above and copy it."
            : post.xText.length < post.lines.map((l) => l.text).join("\n").length
              ? "X gets a shorter version that fits its 280 characters."
              : ""}
        </p>

        {/* The image card */}
        <div className="mt-4 flex items-center justify-between gap-3">
          <h3 className="text-cell font-medium text-ink">Image card</h3>
          <Segmented
            options={[
              { value: "landscape", label: "Wide" },
              { value: "square", label: "Square" },
            ]}
            value={format}
            onChange={setFormat}
            size="sm"
            label="Card shape"
            className="max-md:h-11 max-md:py-0"
          />
        </div>
        <CardPreview key={format} src={cardUrl(r.address, format, bucket)} format={format} symbol={r.symbol} />
        {/* Desk: two quiet text links. Phones: two 48px buttons side by side, then the note. */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 max-md:grid max-md:justify-normal max-md:gap-3">
          <div className="flex gap-5 max-md:grid max-md:grid-cols-2 max-md:gap-3">
            <button type="button" onClick={() => doCopy("link")} className="lnk text-label max-md:flex max-md:h-12 max-md:items-center max-md:justify-center max-md:rounded-[10px] max-md:bg-white/[0.035] max-md:text-[15px] max-md:text-ink max-md:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">
              {copied === "link" ? "Link copied" : "Copy link"}
            </button>
            <a href={cardUrl(r.address, format, bucket, true)} className="lnk text-label max-md:flex max-md:h-12 max-md:items-center max-md:justify-center max-md:rounded-[10px] max-md:bg-white/[0.035] max-md:text-[15px] max-md:text-ink max-md:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">
              Download image
            </a>
          </div>
          <p className="text-label text-ink-3">The link unfurls with this card on X, Telegram and Discord.</p>
        </div>
      </div>
    </div>
  );
}

/** The card image over a placeholder of the same shape; fades in when it has loaded, says so if it fails. */
function CardPreview({ src, format, symbol }: { src: string; format: Format; symbol: string }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const img = useRef<HTMLImageElement>(null);
  // A cached image can finish before hydration attaches onLoad.
  useEffect(() => {
    if (img.current?.complete && img.current.naturalWidth > 0) setState("ready");
  }, []);
  return (
    <div className={clsx("relative mx-auto mt-3 w-full overflow-hidden rounded-xl bg-black/30", format === "square" ? "aspect-square max-w-[320px]" : "aspect-[1200/630]")}>
      {state !== "ready" ? (
        <div className={clsx("absolute inset-0 grid place-items-center", state === "loading" && "skeleton")}>
          {state === "failed" ? <p className="px-6 text-center text-label text-ink-3">The image card didn&apos;t render. The text and the link above still work.</p> : null}
        </div>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        src={src}
        alt={`Share card for ${symbol}`}
        decoding="async"
        onLoad={() => setState("ready")}
        onError={() => setState("failed")}
        className={clsx("h-full w-full object-contain transition-opacity duration-200", state === "ready" ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
