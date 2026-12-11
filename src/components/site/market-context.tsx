import "server-only";
import clsx from "clsx";
import Link from "next/link";
import { getMarketUniverse } from "@/lib/cg/movers";
import { fmtPct, fmtPrice } from "@/lib/format";

/**
 * Market context for the chrome (spec 4.1 and 4.2), server components only.
 * Each reads an existing cached loader and renders nothing when the data is
 * missing or the call fails: the chrome never shows a placeholder.
 */

const WSOL = "So11111111111111111111111111111111111111112";
const SOL_LOGO = "https://coin-images.coingecko.com/coins/images/4128/small/solana.png";

/** Changes that round to 0.0% read as flat: never green, never signed. */
function signedPct(v: number): { text: string; tone: string } {
  if (Math.abs(v) < 0.05) return { text: "0.0%", tone: "text-ink-3" };
  return { text: fmtPct(v, { digits: 1 }), tone: v > 0 ? "text-up" : "text-down" };
}

/** "14:05" in UTC from unix ms. */
function utcClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * Top-bar SOL readout: logo, "SOL", price, 24h change and a grey "24h",
 * linking to the wrapped SOL token page. The figures are CoinGecko's, read
 * from the same cached top-250 list as the Markets majors (getMarketUniverse),
 * so the bar and the SOL tile never disagree; the title names the window, the
 * source and CoinGecko's update time. Renders nothing when the list didn't
 * load (the chrome never shows a placeholder). Render inside <Suspense> with a
 * 216px empty fallback: the link sits 8px into the bar's right padding
 * (-mr-2), and its slot keeps the same 216px minimum.
 */
export async function SolReadout() {
  let sol: { price: number; change: number | null; asOf: number } | null = null;
  try {
    const u = await getMarketUniverse();
    const c = u.status === "ok" ? u.coins.find((x) => x.id === "solana") : undefined;
    if (u.status === "ok" && c?.price != null && Number.isFinite(c.price) && c.price > 0) {
      sol = { price: c.price, change: c.change24h != null && Number.isFinite(c.change24h) ? c.change24h : null, asOf: u.asOf };
    }
  } catch {
    return null;
  }
  if (!sol) return null;
  const price = fmtPrice(sol.price);
  const ch = sol.change != null ? signedPct(sol.change) : null;
  const asOf = sol.asOf > 0 ? `, as of ${utcClock(sol.asOf)} UTC` : "";
  const title = ch ? `SOL price and 24h change, CoinGecko${asOf}` : `SOL price, CoinGecko${asOf}. The 24h change didn't load.`;
  return (
    <Link
      href={`/t/${WSOL}`}
      prefetch={false}
      title={title}
      aria-label={ch ? `SOL ${price}, ${ch.text} over 24 hours, CoinGecko${asOf}` : `SOL ${price}, CoinGecko${asOf}`}
      className="-mr-2 inline-flex h-9 items-center justify-end gap-2 rounded-[10px] px-2 whitespace-nowrap transition-colors duration-100 ease-linear hover:bg-hover"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- remote token logo, explicit size */}
      <img src={SOL_LOGO} alt="" width={20} height={20} decoding="async" className="size-5 shrink-0 rounded-[5px]" />
      <span className="text-label font-medium text-ink-3">SOL</span>
      <span className="num num-14 text-ink">{price}</span>
      {ch ? (
        <>
          <span className={clsx("num num-13", ch.tone)}>{ch.text}</span>
          <span className="text-label text-ink-3">24h</span>
        </>
      ) : null}
    </Link>
  );
}

/* ---------- Status bar items (retired) ---------- */

/**
 * Retired in v5.1: Fear and greed, Crypto market cap and BTC dominance are now
 * items of the customisable site status bar (statusbar.tsx, /api/status).
 * Kept so pages that still pass <MarketStatusItems/> to <StatusBar left> keep
 * compiling; it renders nothing and makes no call.
 */
export function MarketStatusItems() {
  return null;
}
