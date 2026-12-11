import type { NextRequest } from "next/server";
import type { CardFormat } from "@/lib/share/card";
import { getCardPng, hourBucket } from "@/lib/share/png";

/**
 * Downloadable share card.
 *   /api/card/{address}                  1200x630 PNG
 *   /api/card/{address}?format=square    1080x1080 PNG
 *   add &v={hour bucket} (what the share sheet sends) for a URL that is safe to cache for the day
 *   add &download=1 to get Content-Disposition: attachment
 * The PNG is rendered once per token, shape and hour from cached data only (lib/share/png).
 * A missing token still returns a fallback card, with a 404 status.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const sp = req.nextUrl.searchParams;
  const format: CardFormat = sp.get("format") === "square" ? "square" : "landscape";
  const now = hourBucket(Date.now());
  const asked = Number(sp.get("v"));
  // A bucket within two hours of now is honoured (pages opened a while ago keep their URL); anything else renders the current hour.
  const pinned = Number.isInteger(asked) && Math.abs(asked - now) <= 2;
  const png = await getCardPng(address, format, pinned ? asked : now);

  const filename = `scope-${png.slug || address.slice(0, 8).replace(/[^A-Za-z0-9]/g, "") || "card"}-${format}.png`;
  const disposition = sp.get("download") === "1" ? "attachment" : "inline";
  // Pinned to the day only when the card is complete; a missing or partial one (the server retries it in 30s) stays short.
  const cache = !png.found || !png.complete
    ? "public, max-age=30"
    : pinned
      ? "public, max-age=86400, s-maxage=86400, immutable"
      : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

  return new Response(png.bytes as Uint8Array<ArrayBuffer>, {
    status: png.found ? 200 : 404,
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `${disposition}; filename="${filename}"`,
      "Cache-Control": cache,
    },
  });
}
