import { NextResponse, type NextRequest } from "next/server";
import { searchTokens } from "@/lib/cg/search";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  try {
    const hits = await searchTokens(q);
    return NextResponse.json({ hits }, { headers: { "cache-control": "public, max-age=60" } });
  } catch {
    return NextResponse.json({ hits: [], error: "unavailable" }, { status: 503 });
  }
}
