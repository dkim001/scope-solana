/**
 * The tracked KOL list and the shared KOL types. Client-safe: no fetches, no
 * server-only imports, so a client component may import kolByWallet from here.
 * Server code and other packages import from "@/lib/kols" (index.ts), which
 * re-exports everything below.
 *
 * The list is a dated snapshot of the public kolscan.io leaderboard (the union
 * of its daily, weekly and monthly top 50 for Solana), saved by hand. kolscan's
 * terms forbid automated access, so Scope never fetches kolscan at runtime;
 * refresh ./kols.json by hand and keep the credit on screen.
 */
import data from "./kols.json";

export type Kol = {
  name: string;
  wallet: string;
  /** X handle without the @, when kolscan lists one */
  twitter: string | null;
  /**
   * The profile picture kolscan shows for this KOL (its copy of their X
   * picture), from the same hand-saved snapshot. Optional so a Kol built
   * elsewhere still type-checks; kolAvatar() looks it up by wallet.
   */
  avatar?: string | null;
};

export type KolStatus = "ok" | "needs-key" | "unavailable";

export type KolTrade = {
  kol: Kol;
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  side: "buy" | "sell";
  usd: number;
  /** unix seconds */
  time: number;
  txHash: string;
};

export type KolTokenActivity = {
  kol: Kol;
  boughtUsd: number;
  soldUsd: number;
  trades: number;
  /** unix seconds of the latest trade in the window */
  lastTime: number;
};

export type KolBuyingToken = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  /** KOLs who bought at least $50 of it in the window, biggest buyer first */
  kols: Kol[];
  boughtUsd: number;
  soldUsd: number;
  lastTime: number;
  /** KOLs who sold any of it in the window */
  sellers?: Kol[];
  /** Market cap, or FDV when CoinGecko has no market cap or one above the FDV; null when unknown */
  capUsd?: number | null;
  /** True when capUsd is the fully diluted value: label it "FDV" */
  capIsFdv?: boolean;
  /** Liquidity across the token's pools (CoinGecko total_reserve_in_usd) */
  liquidityUsd?: number | null;
};

/** The snapshot the list was taken from, shown with the credit. */
export const KOL_SOURCE: { name: string; url: string; snapshotDate: string } = {
  name: "kolscan.io",
  url: "https://kolscan.io/",
  snapshotDate: data.snapshotDate,
};

/** Every tracked KOL, in kolscan's monthly rank order, then weekly-only, then daily-only. */
export const KOLS: Kol[] = data.kols.map((k: { name: string; wallet: string; twitter?: string | null; avatar?: string | null }) => ({
  name: k.name,
  wallet: k.wallet,
  twitter: k.twitter || null,
  avatar: safeAvatar(k.avatar),
}));

const BY_WALLET = new Map(KOLS.map((k) => [k.wallet, k]));

/** The KOL behind a wallet address, or null. Cheap and synchronous. */
export function kolByWallet(wallet: string): Kol | null {
  return BY_WALLET.get(wallet) ?? null;
}

/**
 * The name for display: kolscan's name with emoji and decorative symbols
 * removed ("Yami 𓃵" -> "Yami", "deecayz ⌐◨-◨" -> "deecayz"). Letters in any
 * script, digits and plain punctuation stay. A name spelled out one letter at
 * a time is closed up ("M A M B A" -> "MAMBA"), so it doesn't read
 * letter-spaced in a table.
 */
export function kolDisplayName(k: Kol): string {
  const clean = k.name
    .replace(/[\u{10000}-\u{10FFFF}]/gu, "") // emoji, hieroglyphs and other astral symbols
    .replace(/[^\p{L}\p{N}\s.'’()&_-]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/[\s_-]+$/g, "")
    .trim();
  return closeSpacedLetters(clean) || k.twitter || `${k.wallet.slice(0, 4)}…${k.wallet.slice(-4)}`;
}

/** Joins runs of three or more single characters separated by spaces: "M A M B A" -> "MAMBA", "Big A" stays. */
function closeSpacedLetters(name: string): string {
  return name.replace(/(?<![^ ])(?:[\p{L}\p{N}] ){2,}[\p{L}\p{N}](?![^ ])/gu, (run) => run.replace(/ /g, ""));
}

/** One or two letters for a monogram: "decu" -> "DE", "The Doc" -> "TD". */
export function kolInitials(k: Kol): string {
  const words = kolDisplayName(k)
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean);
  const first = (w: string) => Array.from(w)[0] ?? "";
  if (words.length >= 2) return (first(words[0]) + first(words[1])).toUpperCase();
  return Array.from(words[0] ?? "?")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** "3 Dec 2026" from the snapshot date. */
export function kolSnapshotLabel(): string {
  const d = new Date(`${KOL_SOURCE.snapshotDate}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return KOL_SOURCE.snapshotDate;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Only kolscan's own image hosts, over https: the snapshot is hand-saved, so check it rather than trust it. */
function safeAvatar(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https:\/\/(cdn\.kolscan\.io|kolscan-images\.pump\.fun)\/profiles\/[\w./-]+\.(png|jpe?g|webp)$/i.test(url) ? url : null;
}

/** unavatar.io's mirror of the X profile picture for a handle, or null without one. */
function xAvatar(k: Kol): string | null {
  return k.twitter ? `https://unavatar.io/x/${encodeURIComponent(k.twitter)}` : null;
}

/**
 * The KOL's X profile picture: kolscan's copy of it from the snapshot (served by
 * kolscan's image host, loaded by the viewer's browser), else unavatar.io's
 * mirror of the X picture, else null. Draw it with KolAvatar
 * (src/components/kols/avatar.tsx), which steps to kolAvatarFallback and then to
 * the initials when an image fails to load.
 */
export function kolAvatar(k: Kol): string | null {
  return safeAvatar(k.avatar) ?? BY_WALLET.get(k.wallet)?.avatar ?? xAvatar(k);
}

/** The second image to try when kolAvatar's fails: unavatar.io's X mirror, when it isn't already the first. */
export function kolAvatarFallback(k: Kol): string | null {
  const x = xAvatar(k);
  return x && x !== kolAvatar(k) ? x : null;
}
