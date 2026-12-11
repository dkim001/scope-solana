/**
 * KOL wallet tracking: the shared contract.
 *
 * The KOL list is a dated snapshot of the public kolscan.io leaderboard
 * (name, wallet, X handle), stored in ./kols.json and credited on screen as
 * "KOL list from kolscan.io, <date>". Activity comes from CoinGecko's onchain
 * wallet endpoints (Analyst plan), so every loader returns a status and never
 * throws: "needs-key" without an Analyst key (zero calls), "unavailable" when
 * the calls fail.
 *
 * All three loaders read ONE shared, cached 24h sweep of every tracked wallet
 * (src/lib/cg/kols.ts), so calling them from several modules on one page costs
 * nothing extra. The window is always the last 24 hours as of the sweep
 * (`asOf`, the oldest wallet read, unix seconds); `hours` in each result is the
 * window actually covered.
 *
 * Other packages (token page, Solana page, wallet page) import ONLY from this
 * file. The async loaders are server-only; a client component that needs
 * kolByWallet can import it from "@/lib/kols/list". On-screen wording: say a
 * wallet is "attributed by kolscan.io", never that a person "is buying".
 */
import { getKolSweep, type KolSweep } from "@/lib/cg/kols";
import { isMaskedName } from "@/lib/display-name";
import { KOLS, type Kol, type KolBuyingToken, type KolStatus, type KolTokenActivity, type KolTrade } from "./list";

export type { Kol, KolBuyingToken, KolStatus, KolTokenActivity, KolTrade } from "./list";
export { KOL_SOURCE, KOLS, kolAvatar, kolAvatarFallback, kolByWallet, kolDisplayName, kolInitials, kolSnapshotLabel } from "./list";

async function sweep(): Promise<KolSweep | null> {
  try {
    return await getKolSweep();
  } catch {
    return null;
  }
}

const clampHours = (h: number) => (Number.isFinite(h) && h > 0 ? Math.min(24, h) : 24);
const shortMint = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;
/** Symbol, name and image to draw: masked to the mint's ends when the deployer-typed name carries a slur. */
function shown(mint: string, m: { symbol?: string; name?: string; image?: string | null } | undefined) {
  if (m && isMaskedName(m.symbol, m.name)) return { symbol: shortMint(mint), name: "", image: null };
  return { symbol: m?.symbol || shortMint(mint), name: m?.name ?? "", image: m?.image ?? null };
}

/**
 * Recent trades by tracked KOLs, newest first, over the last `hours` (at most
 * 24). Holds the newest 250 trades of $50 and up plus the newest 80 of $1,000
 * and up, netted per transaction (routing legs, SOL and stablecoins removed).
 */
export async function getKolTrades(hours = 24): Promise<{ status: KolStatus; trades: KolTrade[]; asOf: number; hours: number }> {
  const h = clampHours(hours);
  const s = await sweep();
  if (!s || s.status !== "ok") return { status: s?.status ?? "unavailable", trades: [], asOf: 0, hours: h };
  const cutoff = s.newest - h * 3600;
  const trades: KolTrade[] = s.feed
    .filter((l) => l.t >= cutoff)
    .map((l) => {
      const m = s.meta[l.mint];
      return {
        kol: KOLS[l.w],
        mint: l.mint,
        ...shown(l.mint, m),
        side: l.side,
        usd: l.usd,
        time: l.t,
        txHash: l.tx,
      };
    });
  return { status: "ok", trades, asOf: s.asOf, hours: h };
}

/**
 * Tracked KOLs who traded this token in the last 24 hours, biggest buyer
 * first. Every netted trade counts, whatever its size. `hours` is accepted for
 * compatibility; the window is always 24h and the result says so.
 */
export async function getKolTokenActivity(mint: string, hours = 24): Promise<{ status: KolStatus; kols: KolTokenActivity[]; asOf: number; hours: number }> {
  void hours;
  const s = await sweep();
  if (!s || s.status !== "ok") return { status: s?.status ?? "unavailable", kols: [], asOf: 0, hours: 24 };
  const rows = s.byMint[mint] ?? [];
  const kols: KolTokenActivity[] = rows.map(([w, bought, sold, trades, last]) => ({
    kol: KOLS[w],
    boughtUsd: bought,
    soldUsd: sold,
    trades,
    lastTime: last,
  }));
  return { status: "ok", kols, asOf: s.asOf, hours: 24 };
}

/**
 * Tokens that two or more tracked KOLs each bought at least $50 of in the last
 * 24 hours, most KOLs first, then by USD bought. `boughtUsd` and `soldUsd` are
 * totals across all tracked KOLs. Details (symbol, image, cap, liquidity) are
 * looked up for the top 120; beyond that `symbol` is a short mint and the
 * extras are null. Many are micro-caps bought and sold the same day: show
 * sellers and liquidity next to buyers.
 */
export async function getKolBuying(hours = 24): Promise<{ status: KolStatus; tokens: KolBuyingToken[]; asOf: number; hours: number }> {
  void hours;
  const s = await sweep();
  if (!s || s.status !== "ok") return { status: s?.status ?? "unavailable", tokens: [], asOf: 0, hours: 24 };
  const tokens: KolBuyingToken[] = s.buying.map((b) => {
    const m = s.meta[b.mint];
    return {
      mint: b.mint,
      ...shown(b.mint, m),
      kols: b.buyers.map((w): Kol => KOLS[w]),
      sellers: b.sellers.map((w): Kol => KOLS[w]),
      boughtUsd: b.boughtUsd,
      soldUsd: b.soldUsd,
      lastTime: b.lastTime,
      capUsd: m?.capUsd ?? null,
      capIsFdv: m?.capIsFdv ?? false,
      liquidityUsd: m?.liquidityUsd ?? null,
    };
  });
  return { status: "ok", tokens, asOf: s.asOf, hours: 24 };
}
