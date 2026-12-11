import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getScanner } from "@/lib/cg/scanner";

/**
 * The scanner board's live feed, polled by the client island about every 15
 * seconds. Reads only the cached loaders in src/lib/cg/scanner.ts, so many
 * viewers share one set of CoinGecko calls. Always answers 200 with each
 * column's own status; a column that failed says so in words.
 */
export async function GET() {
  await connection();
  const data = await getScanner({ kolWaitMs: 1200 });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
