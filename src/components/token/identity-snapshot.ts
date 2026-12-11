import type { TokenReport } from "@/lib/report";
import type { Snapshot } from "./watch";

/**
 * What the watchlist remembers about a token, to say what changed on the next
 * visit. A plain module, so the server identity block (the "Since your last
 * look" chip) and the client Watch buttons build the same snapshot.
 */
export function snapshotOf(r: TokenReport): Snapshot {
  return {
    symbol: r.symbol,
    name: r.name,
    image: r.image,
    mc: r.marketCap,
    fdv: r.mcIsFdv,
    holders: r.info?.holders.count ?? null,
    catalysts: r.catalysts.length,
    ids: r.catalysts.map((c) => c.id),
    time: r.generatedAt,
  };
}
