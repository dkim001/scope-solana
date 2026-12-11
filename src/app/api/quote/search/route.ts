import { NextResponse, type NextRequest } from "next/server";
import { searchCoins } from "@/lib/quotes";

/** CoinGecko coin search (any chain) for the palette and the watchlist: GET /api/quote/search?q=bonk -> { coins }. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  try {
    const coins = await searchCoins(q);
    return NextResponse.json({ coins }, { headers: { "cache-control": "public, max-age=60" } });
  } catch {
    return NextResponse.json({ coins: [], error: "unavailable" }, { status: 503 });
  }
}
