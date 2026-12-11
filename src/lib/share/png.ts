import "server-only";
import { cacheLife } from "next/cache";
import { renderShareCard, type CardFormat } from "./card";
import { getShareData } from "./data";

/**
 * The share card as cached PNG bytes, one entry per token, shape and hour.
 * The card reads only the cached share data (the same cached report the
 * token page renders from), so a card for a page someone is looking at costs
 * no API call, and the render itself (fonts, logo, layout) runs once an hour
 * per shape. A partial or missing report is cached briefly so it can recover.
 */

/** `complete`: built from a full report (a partial one is cached briefly and must not be pinned by browsers either). */
export type CardPng = { found: boolean; complete: boolean; bytes: Uint8Array; slug: string; bucket: number };

const HOUR_MS = 3_600_000;

/** The current hour bucket, the number the share sheet puts in ?v= so browsers and CDNs can keep the PNG for the hour. */
export const hourBucket = (ms: number) => Math.floor(ms / HOUR_MS);

export async function getCardPng(address: string, format: CardFormat, bucket: number): Promise<CardPng> {
  "use cache";
  const data = await getShareData(address);
  const complete = data.found && data.marketCap != null && data.spark.length > 0;
  cacheLife(complete ? { stale: 3600, revalidate: 3600, expire: 7200 } : { stale: 30, revalidate: 30, expire: 300 });
  const res = await renderShareCard(data, format);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const slug = data.found ? (data.symbol || data.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
  return { found: data.found, complete, bytes, slug, bucket };
}
