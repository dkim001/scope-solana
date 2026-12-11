import type { NextRequest } from "next/server";
import { actionJson, actionPreflight, siteOrigin, type ActionGetResponse, type ExternalLinkResponse } from "@/lib/share/actions";
import { getShareData, isSolanaAddress } from "@/lib/share/data";
import { trimText } from "@/lib/share/text";

/**
 * Read-only Solana Action for a token. GET describes the Blink (the share card
 * as its image, the headline as its title, the Read as its description). The
 * one button is an `external-link` action: the client POSTs here and opens the
 * returned URL. Nothing is ever signed.
 */

type Ctx = { params: Promise<{ address: string }> };

const NOT_A_TOKEN = { message: "That isn't a Solana token address." };

export const OPTIONS = actionPreflight;

export async function GET(req: NextRequest, { params }: Ctx) {
  const { address } = await params;
  if (!isSolanaAddress(address)) return actionJson(NOT_A_TOKEN, { status: 400 });

  const origin = siteOrigin(req);
  const icon = `${origin}/t/${address}/opengraph-image`;
  const data = await getShareData(address);

  if (!data.found) {
    const body: ActionGetResponse = {
      type: "action",
      icon,
      title: "Token not found",
      description: "Scope couldn't find market data for this address. It may be too new, not trading on a Solana DEX yet, or not a token.",
      label: "Open full read",
      disabled: true,
      error: { message: "No market data for this token yet." },
    };
    return actionJson(body, { headers: { "Cache-Control": "public, max-age=30" } });
  }

  const symbol = data.symbol || data.name;
  const body: ActionGetResponse = {
    type: "action",
    icon,
    // Skip the prefix when the headline already opens with the token's name ("Bonk fell 14%...").
    title: [symbol, data.name].some((n) => n && data.headline.text.toLowerCase().startsWith(n.toLowerCase()))
      ? data.headline.text
      : `${symbol}: ${data.headline.text}`,
    description: trimText(data.readText || data.headline.text, 280),
    label: "Open full read",
    links: {
      actions: [{ type: "external-link", label: "Open full read", href: `${origin}/api/actions/token/${address}` }],
    },
  };
  return actionJson(body, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { address } = await params;
  if (!isSolanaAddress(address)) return actionJson(NOT_A_TOKEN, { status: 400 });
  // The body carries the viewer's `account`; a read-only Action has no use for it.
  const body: ExternalLinkResponse = { type: "external-link", externalLink: `${siteOrigin(req)}/t/${address}` };
  return actionJson(body);
}
