/** Small formatting helpers for the wallet page. */
import { fmtTokenAmount } from "@/lib/format";

/** "$1,240" under $10K, "$48.2K" above, never a sign. */
export function usdWords(v: number): string {
  const a = Math.abs(v);
  if (a === 0) return "$0";
  if (a < 0.01) return "<$0.01";
  if (a < 1) return `$${a.toFixed(2)}`;
  if (a < 10_000) return `$${Math.round(a).toLocaleString("en-US")}`;
  let s: string;
  if (a >= 1e9) s = `$${(a / 1e9).toFixed(2)}B`;
  else if (a >= 1e6) s = `$${(a / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2)}M`;
  else s = `$${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  return s.replace(/\.0+(?=[KMB])/, "");
}

/** "+$1,240" or "−$1,240", with a true minus sign. A missing value is an empty string. */
export function signedUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  if (Math.abs(v) < 0.005) return "$0";
  return `${v > 0 ? "+" : "−"}${usdWords(v)}`;
}

/** Whole dollars with separators for totals: "$98,420". A missing value is an empty string. */
export function usdExact(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  if (v === 0) return "$0";
  if (v > 0 && v < 0.01) return "<$0.01";
  if (Math.abs(v) < 1) return `$${v.toFixed(2)}`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

/** Token amounts, without showing "0" for a real but tiny balance. */
export function amountText(a: number): string {
  if (a > 0 && a < 0.01) return "<0.01";
  return fmtTokenAmount(a);
}

/** Text color for a signed number; values that round to zero stay neutral. */
export function changeClass(v: number | null | undefined, eps = 0.05): string {
  if (v == null || !Number.isFinite(v)) return "text-ink-3";
  if (Math.abs(v) < eps) return "text-ink-2";
  return v > 0 ? "text-up" : "text-down";
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** Share of a whole as "42%", "4.2%" or "<0.1%". `share` is a fraction. */
export function sharePct(share: number): string {
  const p = share * 100;
  if (p > 0 && p < 0.1) return "<0.1%";
  // Never round a part up to the whole: 99.86% is not 100%.
  if (p >= 99.95 && p < 100) return ">99.9%";
  if (p >= 99.5 && p < 100) return `${p.toFixed(1)}%`;
  return `${p.toFixed(p >= 9.95 ? 0 : 1)}%`;
}

/** Day and time in UTC, so server and browser render the same text. */
export function utcDay(sec: number): string {
  return new Date(sec * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function utcTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&apos;": "'" };

/**
 * Token names arrive HTML-escaped from some sources ("Trump Media &amp;
 * Technology Group"). React escapes text again, so decode the five common
 * entities before render. Anything else is left exactly as written.
 */
export function decodeEntities(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/g, (m) => ENTITIES[m] ?? m);
}

/** Two-letter monogram for a wallet plate: a .sol name's first letters, or the address's first two characters as written (base58 is case-sensitive). */
export function monogramOf(address: string, name: string | null): string {
  if (name) {
    const clean = name.replace(/\.sol$/i, "").replace(/[^a-zA-Z0-9]/g, "");
    if (clean) return clean.slice(0, 2).toUpperCase();
  }
  return address.slice(0, 2);
}
