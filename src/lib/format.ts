/**
 * Number and time formatting. Memecoin prices span 12 orders of magnitude,
 * so tiny prices use the subscript-zero notation traders already read on
 * GeckoTerminal and DexScreener: 0.000002170 -> 0.0₅217.
 */

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function toSubscript(n: number): string {
  return String(n)
    .split("")
    .map((d) => SUBSCRIPT[Number(d)])
    .join("");
}

export function fmtPrice(value: number | null | undefined, opts: { currency?: boolean } = {}): string {
  const { currency = true } = opts;
  if (value == null || !Number.isFinite(value)) return "n/a";
  const sign = currency ? "$" : "";
  const abs = Math.abs(value);
  if (abs === 0) return `${sign}0`;
  if (abs >= 1000) return sign + value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (abs >= 1) return sign + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 0.01) return sign + value.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  // Round to 3 significant digits first, then count the zeros after the
  // decimal point, so 0.0000099999 rounds up to 0.00001 instead of keeping a
  // stale zero count (which printed it 10x too small).
  const neg = value < 0 ? "-" : "";
  const [mantissa, exp] = abs.toExponential(2).split("e");
  const zeros = -Number(exp) - 1;
  const digits = mantissa.replace(".", "").replace(/0+$/, "") || "0";
  if (zeros < 4) return neg + sign + abs.toFixed(zeros + 3).replace(/0+$/, "");
  return `${neg}${sign}0.0${toSubscript(zeros)}${digits}`;
}

export function fmtUsd(value: number | null | undefined, opts: { precise?: boolean } = {}): string {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(abs >= 1e10 ? 1 : 2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(abs >= 1e8 ? 0 : abs >= 1e7 ? 1 : 2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
  // Sub-dollar values defer to fmtPrice so sub-cent prices never read "$0.00".
  if (opts.precise && abs < 1) return sign + fmtPrice(abs);
  return `${sign}$${abs.toFixed(0)}`;
}

/**
 * Cap-based level: "$48.2M MC", or "$48.2M FDV" when the basis is total
 * supply. Pass the report's levelLabel so levels match the header's basis.
 */
export function fmtMc(value: number | null | undefined, label: "MC" | "FDV" = "MC"): string {
  if (value == null || !Number.isFinite(value)) return "n/a";
  return `${fmtUsd(value)} ${label}`;
}

export function fmtPct(value: number | null | undefined, opts: { signed?: boolean; digits?: number } = {}): string {
  const { signed = true, digits } = opts;
  if (value == null || !Number.isFinite(value)) return "n/a";
  const abs = Math.abs(value);
  const d = digits ?? (abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
  const s = abs.toFixed(d);
  if (!signed) return `${s}%`;
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${s}%`;
}

export function fmtCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
  if (abs >= 1e4) return `${(value / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
  return value.toLocaleString("en-US");
}

export function fmtTokenAmount(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function shortAddress(address: string, size = 4): string {
  if (address.length <= size * 2 + 1) return address;
  return `${address.slice(0, size)}…${address.slice(-size)}`;
}

export function timeAgo(date: Date | number | string, now: number = Date.now()): string {
  const t = typeof date === "number" ? date : new Date(date).getTime();
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 60) return `${d}d ago`;
  const mo = Math.round(d / 30);
  if (mo < 24) return `${mo}mo ago`;
  return `${Math.round(mo / 12)}y ago`;
}

/** "3 days", "5 hours": durations in prose. */
export function duration(ms: number): string {
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const h = ms / 3_600_000;
  if (h < 1) return unit(Math.max(1, Math.round(ms / 60_000)), "minute");
  if (h < 48) return unit(Math.round(h), "hour");
  const d = h / 24;
  if (d < 60) return unit(Math.round(d), "day");
  const mo = d / 30;
  if (mo < 24) return unit(Math.round(mo), "month");
  return `${(mo / 12).toFixed(1)} years`;
}
