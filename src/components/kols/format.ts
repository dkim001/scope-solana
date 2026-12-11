import { fmtCompactUsd } from "@/components/ui/figure";
import type { KolRef } from "./types";

/** Formatting for /kols. Plain functions, safe on the server and the client. */

/** "Just now", "12m ago", "3h ago", "3h 20m ago" under 10h (whole hours only when `short`, for phone lines). */
export function fmtAgo(now: number, t: number, short = false): string {
  const s = Math.max(0, now - t);
  if (s < 60) return "Just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (!short && h < 10 && rm >= 5) return `${h}h ${rm}m ago`;
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** "14:32 UTC" */
export function fmtUtc(t: number): string {
  const d = new Date(t * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

/** Compact USD that never renders empty: "$412", "$4.16K". */
export const usd = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "" : fmtCompactUsd(v));

/** "decu, Cented, Jijo and 6 more" */
export function namesLine(kols: KolRef[], max = 3): string {
  const shown = kols.slice(0, max).map((k) => k.name);
  const rest = kols.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} and ${rest} more` : shown.join(", ");
}
