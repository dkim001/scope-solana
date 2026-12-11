import "server-only";
import { getMarketUniverse } from "../cg/movers";

/**
 * CoinGecko's market cap rank for a coin id, read from the cached top-coins
 * list the Markets page already loads (no call of its own when that list is
 * warm). Null when the coin isn't in it, the list didn't load, or it took
 * longer than 2.5 seconds, so a slow list never holds up the page.
 */
export async function cgRank(id: string | null | undefined): Promise<number | null> {
  if (!id) return null;
  try {
    const u = await Promise.race([getMarketUniverse(), new Promise<null>((done) => setTimeout(() => done(null), 2500))]);
    if (!u || u.status !== "ok") return null;
    return u.coins.find((c) => c.id === id)?.rank ?? null;
  } catch {
    return null;
  }
}
