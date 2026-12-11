import { NextResponse } from "next/server";
import { getStatusData } from "@/lib/quotes";

/**
 * Status-bar data: SOL, BTC and ETH (CoinGecko), the global market and Fear
 * and Greed (CoinGecko /global), Hyperliquid open interest and SOL funding,
 * and the breadth of GeckoTerminal's 24h Solana trending list. Every part is
 * null when its source failed; the bar leaves that item out.
 */
export async function GET() {
  try {
    const d = await getStatusData();
    return NextResponse.json(d, { headers: { "cache-control": "public, max-age=30" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
