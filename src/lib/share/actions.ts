import type { NextRequest } from "next/server";

/**
 * Solana Actions (read-only Blink) helpers. Types are the subset of
 * @solana/actions-spec 2.4 that Scope uses, written by hand to avoid a dependency.
 * Spec: https://solana.com/docs/advanced/actions
 */

export type ActionError = { message: string };

export type LinkedAction = {
  type: "transaction" | "message" | "post" | "external-link";
  href: string;
  label: string;
};

export type ActionGetResponse = {
  type?: "action";
  /** Absolute URL of an SVG, PNG or WebP image */
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: boolean;
  links?: { actions: LinkedAction[] };
  error?: ActionError;
};

/** POST response for an `external-link` linked action: the client opens `externalLink`. */
export type ExternalLinkResponse = {
  type: "external-link";
  externalLink: string;
  message?: string;
};

export type ActionsJson = { rules: { pathPattern: string; apiPath: string }[] };

export const ACTION_VERSION = "2.4";
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

/** CORS plus version headers. `Access-Control-Allow-Origin: *` belongs only on Action routes and actions.json. */
export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "Content-Type": "application/json",
  "X-Action-Version": ACTION_VERSION,
  "X-Blockchain-Ids": SOLANA_MAINNET,
};

export function actionJson(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return Response.json(body, { status: init.status ?? 200, headers: { ...ACTION_HEADERS, ...init.headers } });
}

export const actionPreflight = () => new Response(null, { status: 200, headers: ACTION_HEADERS });

/**
 * Public origin for absolute links (Blink icons and links must be absolute).
 * NEXT_PUBLIC_SITE_URL wins when set; otherwise the forwarded host, so tunnels
 * and preview deployments produce links that resolve.
 */
export function siteOrigin(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to the request
    }
  }
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].trim();
  const proto = (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(/:$/, "")).split(",")[0].trim();
  if (/^[a-z0-9.-]+(:\d+)?$/i.test(host) && (proto === "https" || proto === "http")) return `${proto}://${host}`;
  return req.nextUrl.origin;
}
