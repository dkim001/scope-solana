"use client";

import clsx from "clsx";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { MINUS, Signed } from "@/components/ui/figure";
import { Term } from "@/components/ui/viz";
import { addWatch, getCachedQuote, removeWatch, SOL_LOGO, useWatchlist, WATCH_MAX, type WatchItem } from "@/components/site/watchlist-store";
import { duration, fmtUsd } from "@/lib/format";
import { twinOf } from "@/lib/share/twin";

/**
 * Watching a token. Whether a token is watched is the top-bar watchlist's
 * call ("scope:watchlist", the one list the whole site shares): the token
 * page's Watch button adds and removes the token there, so it shows in the
 * top bar's strip at once. Beside it, a snapshot store in localStorage keeps
 * what the token looked like on the last visit, only for the "Since your last
 * look" line. No account, no wallet.
 */

export type Snapshot = {
  symbol: string;
  /** Name and logo, so a watchlist can show the token's icon. Missing in older snapshots. */
  name?: string;
  image?: string | null;
  mc: number | null;
  /** True when mc is FDV (no verified circulating supply). Missing in older snapshots. */
  fdv?: boolean;
  holders: number | null;
  catalysts: number;
  /** Catalyst ids in the feed at the time. Missing in older snapshots. */
  ids?: string[];
  time: number;
};

/** The clauses of the "since you last looked" line, as plain data so they can be tested. */
export function sinceClauses(prev: Snapshot, snap: Snapshot) {
  const sameBasis = prev.fdv === undefined || prev.fdv === snap.fdv;
  const mcCh = sameBasis && prev.mc && snap.mc ? (snap.mc / prev.mc - 1) * 100 : null;
  const hCh = prev.holders && snap.holders ? snap.holders - prev.holders : null;
  // New by id, so events that aged out of the 7-day window don't cancel out new ones.
  // Older snapshots have no ids; say nothing about events rather than guess.
  const seen = prev.ids ? new Set(prev.ids) : null;
  const newCats = seen && snap.ids ? snap.ids.filter((id) => !seen.has(id)).length : null;
  return {
    mc: mcCh != null ? { pct: mcCh, to: snap.mc as number, label: snap.fdv ? "FDV" : "market cap" } : null,
    holders: hCh ? hCh : null,
    events: newCats ? newCats : null,
  };
}
type Store = Record<string, Snapshot>;
const KEY = "tell.watch.v1";

function read(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}
function write(s: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: no "since your last look" line next time, nothing else changes.
  }
}

/** Keeps (or, with null, forgets) the snapshot the next visit compares against. */
export function rememberSnapshot(address: string, snap: Snapshot | null) {
  const s = read();
  if (snap) s[address] = snap;
  else delete s[address];
  write(s);
}

type TokenId = { address: string; symbol: string; name: string; image: string | null };

/** The top-bar entry a token page adds: the listed coin for a twin mint (Wrapped SOL is "cg:solana", SOL itself), else "sol:<mint>". */
export function watchItemOf(t: TokenId): WatchItem {
  const twin = twinOf(t.address);
  if (twin?.coinId === "solana") return { key: "cg:solana", symbol: "SOL", name: "Solana", image: SOL_LOGO };
  if (twin) return { key: `cg:${twin.coinId}`, symbol: twin.name, name: twin.name, image: t.image };
  return { key: `sol:${t.address}`, symbol: t.symbol, name: t.name || t.symbol, image: t.image };
}

/**
 * The token on the top-bar watchlist: its own entry, or a CoinGecko coin entry whose quote resolved to this mint
 * (BONK added from the palette as "cg:bonk"). `ready` is false on the server and during hydration, when the list
 * isn't read yet, so the first client render matches the server HTML ("Watch").
 */
export function useTokenWatch(t: TokenId) {
  const list = useWatchlist();
  const item = watchItemOf(t);
  const entry = list?.find((i) => i.key === item.key) ?? list?.find((i) => i.key.startsWith("cg:") && getCachedQuote(i.key)?.mint === t.address) ?? null;
  return { ready: list != null, item, entry, watched: entry != null, full: list != null && entry == null && list.length >= WATCH_MAX };
}

/** Watch or unwatch: the top-bar list first; the snapshot follows only when the list took the change. */
export function toggleTokenWatch(w: ReturnType<typeof useTokenWatch>, address: string, snap: Snapshot) {
  if (!w.ready) return;
  if (w.entry) {
    removeWatch(w.entry.key);
    rememberSnapshot(address, null);
  } else if (addWatch(w.item)) {
    rememberSnapshot(address, snap);
  }
}

/**
 * "Since your last look +12.4%": a word chip in the identity block's chip row
 * (spec 6.3), shown only for a watched token last seen more than 10 minutes
 * ago. The full sentence sits in its tooltip. localStorage is read after
 * hydration, so the server HTML and the first client render agree (no chip);
 * the chip row has a fixed height, so the chip arriving moves nothing else.
 */
export function SinceLastLook({ address, snap, chipClassName }: { address: string; snap: Snapshot; chipClassName?: string }) {
  const [prev, setPrev] = useState<Snapshot | null>(null);
  // The stored snapshot as it was when the page opened, before this visit replaces it (kept across Strict Mode's re-run).
  const opened = useRef<Snapshot | null | undefined>(undefined);
  const { ready, watched } = useTokenWatch({ address, symbol: snap.symbol, name: snap.name ?? snap.symbol, image: snap.image ?? null });

  useEffect(() => {
    const s = read();
    if (opened.current === undefined) opened.current = s[address] ?? null;
    const p = opened.current;
    // Only worth mentioning if the last look was more than 10 minutes ago.
    setPrev(p && snap.time - p.time > 600 ? p : null);
    // A watched token (from this page or the top bar) keeps its snapshot fresh for the next visit.
    if (ready && watched) {
      s[address] = snap;
      write(s);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, ready, watched]);

  if (!prev || !watched) return null;
  const c = sinceClauses(prev, snap);
  const parts: ReactNode[] = [];
  if (c.mc) {
    parts.push(
      <>
        {c.mc.label} <Signed value={c.mc.pct} /> to {fmtUsd(c.mc.to)}
      </>,
    );
  }
  if (c.holders) {
    parts.push(
      <>
        holders <span className={c.holders > 0 ? "num text-up" : "num text-down"}>{c.holders > 0 ? "+" : MINUS}{Math.abs(c.holders).toLocaleString("en-US")}</span>
      </>,
    );
  }
  if (c.events) parts.push(<>{c.events} new event{c.events === 1 ? "" : "s"} in the feed</>);
  if (!parts.length) return null;

  // The chip carries one clause: the cap move, else new events, else holders.
  const lead = c.mc ? (
    <Signed value={c.mc.pct} />
  ) : c.events ? (
    <>
      <span className="num text-ink">{c.events}</span> new
    </>
  ) : (
    <span className={(c.holders ?? 0) > 0 ? "num text-up" : "num text-down"}>
      {(c.holders ?? 0) > 0 ? "+" : MINUS}
      {Math.abs(c.holders ?? 0).toLocaleString("en-US")} holders
    </span>
  );

  return (
    <Term
      underline={false}
      tip={
        <>
          Since you last looked, {duration((snap.time - prev.time) * 1000)} ago:{" "}
          {parts.map((p, i) => (
            <Fragment key={i}>
              {i > 0 ? ", " : null}
              {p}
            </Fragment>
          ))}
          .
        </>
      }
    >
      <span className={clsx("wchip", chipClassName)}>Since your last look {lead}</span>
    </Term>
  );
}
