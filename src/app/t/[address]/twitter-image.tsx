import { connection } from "next/server";
import { getCardPng, hourBucket } from "@/lib/share/png";

// Same card as opengraph-image, so X gets an explicit twitter:image too.
export const alt = "Scope: the onchain fact behind this Solana token's move";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  await connection(); // the hour bucket reads the clock: request time only
  const png = await getCardPng(address, "landscape", hourBucket(Date.now()));
  return new Response(png.bytes as Uint8Array<ArrayBuffer>, {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
