import "server-only";
import { cacheLife } from "next/cache";
import { getCachedTokenLookup } from "../report";
import { pickHeadline, type Headline } from "./headline";
import { isLargeCap } from "./large-cap";
import { withListedTwin } from "./listed";
import { cgRank } from "./rank";
import { firstSentence, readToPlainText } from "./text";

/**
 * Everything the share surfaces (OG image, download card, Blink, metadata)
 * need from a token report, in one small cached object. One report per token
 * per minute serves all of them, which keeps us under the API rate limits.
 */

export type ShareData =
  | { found: false; address: string; reason: "invalid" | "not_found" | "unavailable" }
  | {
      found: true;
      address: string;
      name: string;
      symbol: string;
      logoUrl: string | null;
      marketCap: number | null;
      mcIsFdv: boolean;
      change24h: number | null;
      /** Hours change24h covers: 24, or less when the main pool is younger than a day */
      changeWindowHours: number;
      headline: Headline;
      /** The whole Read as plain text */
      readText: string;
      /** First sentence of the Read as plain text */
      firstSentence: string;
      /** Last 24h of prices as [unix seconds, price], oldest first. Empty when candles are missing. */
      spark: [number, number][];
      /** unix seconds */
      generatedAt: number;
    };

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const isSolanaAddress = (s: string) => SOLANA_ADDRESS.test(s);

export const invalidShareData = (address: string): ShareData => ({ found: false, address, reason: "invalid" });

/** Partial or missing reports are retried sooner than complete ones. */
const SHORT_LIFE = { stale: 30, revalidate: 30, expire: 300 };

export async function getShareData(address: string): Promise<ShareData> {
  "use cache";
  if (!isSolanaAddress(address)) {
    cacheLife("max");
    return invalidShareData(address);
  }

  const lookup = await getCachedTokenLookup(address);
  if (lookup.status !== "ok") {
    cacheLife(SHORT_LIFE);
    return { found: false, address, reason: lookup.status === "unavailable" ? "unavailable" : "not_found" };
  }
  // The same view the page shows: wrapped SOL carries SOL's market cap, not the wrapped supply's.
  const r = await withListedTwin(lookup.report);

  const partial = r.candles.length === 0 || r.marketCap == null || r.coverage.degraded.length > 0;
  if (partial) cacheLife(SHORT_LIFE);
  else cacheLife("minutes");

  const candles = r.candles.filter((c) => Number.isFinite(c.close) && c.close > 0);
  const last = candles.at(-1);
  const day = last ? candles.filter((c) => c.time > last.time - 24 * 3600) : [];
  const spark: [number, number][] =
    day.length >= 6 ? [[day[0].time, day[0].open > 0 ? day[0].open : day[0].close], ...day.map((c): [number, number] => [c.time + r.interval, c.close])] : [];

  return {
    found: true,
    address,
    name: r.name,
    symbol: r.symbol,
    logoUrl: r.image,
    marketCap: r.marketCap,
    mcIsFdv: r.mcIsFdv,
    change24h: r.change24h,
    changeWindowHours: r.changeWindowHours,
    headline: pickHeadline(r, { large: isLargeCap(r, await cgRank(r.info?.coingeckoId)) }),
    readText: readToPlainText(r.read),
    firstSentence: firstSentence(r.read),
    spark,
    generatedAt: r.generatedAt,
  };
}

/* ---------- Token logo ---------- */

// Logos come from CoinGecko's own image hosts. Anything else is skipped rather than fetched.
const LOGO_HOSTS = ["coingecko.com", "geckoterminal.com"];
const MAX_LOGO_BYTES = 1_500_000;

function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return "image/webp";
  return null;
}

/** The token logo as a data URI the card renderer can embed, or null to fall back to a monogram. */
export async function getLogoDataUri(url: string | null): Promise<string | null> {
  "use cache";
  let u: URL | null = null;
  try {
    u = url ? new URL(url) : null;
  } catch {
    u = null;
  }
  const host = u?.hostname ?? "";
  if (!u || u.protocol !== "https:" || !LOGO_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    cacheLife("max");
    return null;
  }
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`logo ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const mime = bytes.byteLength <= MAX_LOGO_BYTES ? sniffImage(bytes) : null;
    cacheLife("days");
    return mime ? `data:${mime};base64,${Buffer.from(bytes).toString("base64")}` : null;
  } catch (e) {
    console.warn("[share] logo", (e as Error).message);
    cacheLife(SHORT_LIFE);
    return null;
  }
}
