import { NextResponse } from "next/server";
import { getTrendingPools } from "@/lib/cg/onchain";

const STABLES = new Set(["USDC", "USDT", "SOL", "WSOL", "USDS", "PYUSD", "USDG"]);

/** Top trending Solana tokens, used as suggestions in the command search. */
export async function GET() {
  try {
    const pools = await getTrendingPools("24h");
    const seen = new Set<string>();
    const hits = [];
    for (const p of pools) {
      if (seen.has(p.token.address) || STABLES.has(p.token.symbol.toUpperCase())) continue;
      seen.add(p.token.address);
      hits.push({
        address: p.token.address,
        name: p.token.name,
        symbol: p.token.symbol,
        image: p.token.image,
        priceUsd: p.priceUsd,
        marketCap: p.marketCapUsd ?? p.fdvUsd,
        change24h: p.change.h24,
        liquidityUsd: p.reserveUsd ?? 0,
        volume24h: p.volume.h24 ?? 0,
      });
      if (hits.length >= 6) break;
    }
    return NextResponse.json({ hits }, { headers: { "cache-control": "public, max-age=60" } });
  } catch {
    return NextResponse.json({ hits: [] }, { status: 503 });
  }
}
