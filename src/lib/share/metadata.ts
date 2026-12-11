import "server-only";
import type { Metadata } from "next";
import { getShareData, type ShareData } from "./data";

export { readToPlainText } from "./text";

/**
 * Page metadata for /t/{address}. The og:image and twitter:image come from the
 * colocated opengraph-image.tsx and twitter-image.tsx files, so nothing here
 * sets `images` (setting it, even to undefined, would override those files).
 *
 * Titles go through the root layout's "%s | Scope" template, so "BONK: why it
 * moved" renders as "BONK: why it moved | Scope".
 */
export function tokenMetadata(data: ShareData): Metadata {
  if (!data.found) {
    const title = data.reason === "invalid" ? "Not a token address" : data.reason === "unavailable" ? "Couldn't load token" : "Token not found";
    return {
      title,
      description: data.reason === "unavailable" ? "Scope couldn't reach CoinGecko for this token. Try again in a minute." : "Scope couldn't find market data for this address.",
      robots: { index: false },
    };
  }
  const symbol = data.symbol || data.name;
  const title = `${symbol}: why it moved`;
  const description =
    data.firstSentence || data.headline.text || `What moved ${symbol}, who holds it, and what could go wrong, from onchain data.`;
  return {
    title,
    description,
    openGraph: { type: "website", siteName: "Scope", title: `${title} | Scope`, description },
    twitter: { card: "summary_large_image", title: `${title} | Scope`, description },
  };
}

/**
 * Drop-in `generateMetadata` for app/t/[address]/page.tsx:
 *   export { generateTokenMetadata as generateMetadata } from "@/lib/share/metadata";
 */
export async function generateTokenMetadata({ params }: { params: Promise<{ address: string }> }): Promise<Metadata> {
  const { address } = await params;
  return tokenMetadata(await getShareData(address));
}
