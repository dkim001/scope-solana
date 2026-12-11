import { NextResponse, type NextRequest } from "next/server";
import { isAddress } from "@solana/kit";
import { inspectAddress, resolveSolName } from "@/lib/solana/rpc";
import { getTokenInfo } from "@/lib/cg/onchain";
import { cg } from "@/lib/cg/client";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Quote assets: when a pool pairs one of these with another token, the other token is the one being traded. */
const QUOTE_ASSETS = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

type RawPool = {
  data?: { relationships?: Record<"base_token" | "quote_token", { data?: { id?: string } } | undefined> };
};

/** If GeckoTerminal knows this address as a pool, the token it trades. */
async function tokenForPool(addr: string): Promise<string | null> {
  try {
    const raw = await cg.onchain<RawPool>(`/networks/solana/pools/${addr}`);
    const id = (x: string | undefined) => {
      const m = /^solana_(.+)$/.exec(x ?? "");
      return m && BASE58.test(m[1]) ? m[1] : null;
    };
    const base = id(raw.data?.relationships?.base_token?.data?.id);
    const quote = id(raw.data?.relationships?.quote_token?.data?.id);
    if (base && quote && QUOTE_ASSETS.has(base) && !QUOTE_ASSETS.has(quote)) return quote;
    return base ?? quote;
  } catch {
    return null;
  }
}

/** Decide whether the query is a token, a wallet, a pool or a .sol name, then redirect. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const to = (path: string) => NextResponse.redirect(new URL(path, req.url));
  if (!q) return to("/");

  if (q.toLowerCase().endsWith(".sol")) {
    const owner = await resolveSolName(q).catch(() => null);
    if (!owner) return to(`/?error=name&q=${encodeURIComponent(q)}`);
    return to(`/w/${owner}?name=${encodeURIComponent(q.toLowerCase())}`);
  }

  if (!BASE58.test(q) || !isAddress(q)) return to(`/?error=format`);

  const found = await inspectAddress(q).catch(() => null);
  // An address that is neither a token nor a wallet: say so rather than show it as a wallet.
  const notSupported = `/?error=account&q=${encodeURIComponent(q)}`;
  switch (found?.kind) {
    case "mint":
      return to(`/t/${q}`);
    case "wallet":
      return to(`/w/${q}`);
    case "tokenAccount":
      // One holder's balance of a token (a pool vault, say): show the token.
      return to(`/t/${found.mint}`);
    case "program":
      return to(notSupported);
    case "other": {
      // Pool and pair addresses are what GeckoTerminal and DexScreener links carry.
      const token = await tokenForPool(q);
      return to(token ? `/t/${token}` : notSupported);
    }
  }

  // RPC unavailable: ask CoinGecko whether it knows this as a token or a pool.
  const info = await getTokenInfo(q).catch(() => null);
  if (info) return to(`/t/${q}`);
  const token = await tokenForPool(q);
  if (token) return to(`/t/${token}`);
  return to(`/w/${q}`);
}
