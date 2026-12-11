import { NextResponse, type NextRequest } from "next/server";
import { getQuoteDetail, getQuotes } from "@/lib/quotes";

/**
 * Watchlist quotes.
 *   GET /api/quote?ids=cg:solana,sol:<mint>   -> { quotes, missing }   (up to 24 keys)
 *   GET /api/quote?id=cg:bitcoin              -> { quote, chart }      (the popover: adds a 24h chart)
 * Sources: CoinGecko /coins/markets and /coins/{id}/ohlc for coins, CoinGecko
 * onchain for Solana mints. Cached server side for about 45 seconds.
 */
export async function GET(req: NextRequest) {
  const one = req.nextUrl.searchParams.get("id");
  try {
    if (one) {
      const d = await getQuoteDetail(one);
      if (!d.quote) return NextResponse.json({ quote: null, chart: d.chart, error: "not-found" }, { status: 404 });
      return NextResponse.json(d, { headers: { "cache-control": "public, max-age=30" } });
    }
    const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 24);
    const d = await getQuotes(ids);
    return NextResponse.json(d, { headers: { "cache-control": "public, max-age=30" } });
  } catch {
    return NextResponse.json({ quotes: [], missing: [], error: "unavailable" }, { status: 503 });
  }
}
