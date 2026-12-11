import "server-only";

/**
 * CoinGecko API client.
 *
 * Three ways to run, picked from env:
 *  - COINGECKO_API_KEY + COINGECKO_PLAN=pro  -> pro-api.coingecko.com (all endpoints, incl. holders/traders)
 *  - COINGECKO_API_KEY + COINGECKO_PLAN=demo -> api.coingecko.com (onchain basics, higher limits)
 *  - no key                                  -> api.geckoterminal.com public API (very tight rate limit)
 *
 * Onchain paths are written GeckoTerminal-style ("/networks/solana/...") and
 * prefixed with "/onchain" automatically for CoinGecko hosts.
 */

export type Plan = "pro" | "demo" | "public";

export const PLAN: Plan = (() => {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return "public";
  return process.env.COINGECKO_PLAN === "demo" ? "demo" : "pro";
})();

const KEY = process.env.COINGECKO_API_KEY ?? "";

const HOST: Record<Plan, string> = {
  pro: "https://pro-api.coingecko.com/api/v3",
  demo: "https://api.coingecko.com/api/v3",
  public: "https://api.geckoterminal.com/api/v2",
};

export class CgError extends Error {
  constructor(
    message: string,
    public status: number,
    public path: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

function buildUrl(kind: "onchain" | "core", path: string, query?: Query) {
  let base: string;
  if (kind === "onchain") {
    base = PLAN === "public" ? HOST.public : `${HOST[PLAN]}/onchain`;
  } else {
    // Core coin endpoints. Without a key fall back to the keyless public host.
    base = PLAN === "pro" ? HOST.pro : HOST.demo;
  }
  const url = new URL(base + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
  }
  return url;
}

function headers(): HeadersInit {
  const h: Record<string, string> = { accept: "application/json" };
  if (PLAN === "pro") h["x-cg-pro-api-key"] = KEY;
  if (PLAN === "demo") h["x-cg-demo-api-key"] = KEY;
  return h;
}

/*
 * Development-only disk cache (CG_DEV_CACHE=1). Keeps iteration possible on the
 * keyless public API, which allows only a handful of calls per minute. Never
 * active in production.
 */
const DEV_CACHE = process.env.NODE_ENV !== "production" && process.env.CG_DEV_CACHE === "1";
const DEV_TTL_MS = Number(process.env.CG_DEV_CACHE_TTL ?? 30 * 60_000);

async function devCacheGet(key: string): Promise<unknown | undefined> {
  if (!DEV_CACHE) return undefined;
  const { readFile, stat } = await import("node:fs/promises");
  const file = await devCacheFile(key);
  try {
    const s = await stat(file);
    if (Date.now() - s.mtimeMs > DEV_TTL_MS) return undefined;
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return undefined;
  }
}

async function devCacheSet(key: string, value: unknown) {
  if (!DEV_CACHE) return;
  const { writeFile, mkdir } = await import("node:fs/promises");
  const file = await devCacheFile(key);
  await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  await writeFile(file, JSON.stringify(value));
}

async function devCacheFile(key: string) {
  const { createHash } = await import("node:crypto");
  const h = createHash("sha1").update(key).digest("hex");
  return `${process.cwd()}/.cache/cg/${h}.json`;
}

async function request<T>(kind: "onchain" | "core", path: string, query?: Query, attempt = 0): Promise<T> {
  const url = buildUrl(kind, path, query);
  const cached = await devCacheGet(url.toString());
  if (cached !== undefined) return cached as T;
  // A hard timeout per request, and at most one short retry on 429. Data loads
  // run inside "use cache" scopes, and Next's dev server treats a cache fill
  // that sits idle for 10 seconds as a deadlock, so no request may stall that
  // long. A final 429 is thrown as transient (never cached) and retried on the
  // next request.
  let res: Response;
  try {
    res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(7000) });
  } catch (e) {
    throw new CgError(`CoinGecko request failed for ${path}: ${(e as Error).name}`, 503, path);
  }
  if (res.status === 429 && attempt < 1) {
    const header = Number(res.headers.get("retry-after"));
    const wanted = Number.isFinite(header) && header > 0 ? header : 1;
    await new Promise((r) => setTimeout(r, Math.min(1.5, wanted) * 1000));
    return request<T>(kind, path, query, attempt + 1);
  }
  if (!res.ok) {
    throw new CgError(`CoinGecko ${res.status} for ${path}`, res.status, path);
  }
  const json = (await res.json()) as T;
  await devCacheSet(url.toString(), json);
  return json;
}

export const cg = {
  onchain: <T>(path: string, query?: Query) => request<T>("onchain", path, query),
  core: <T>(path: string, query?: Query) => request<T>("core", path, query),
};

/** Endpoints that need a paid key. Callers check this before trying. */
export const HAS_PRO = PLAN === "pro";
export const HAS_KEY = PLAN !== "public";
