import type { Catalyst, CatalystFamily, CatalystKind } from "@/lib/types";

/**
 * The shared catalyst entries (docs/design-v4.md 7.1.1 and 7.1.2): the feed
 * and the lane under the chart show the same entries, named in words (v5
 * shows no index numbers; `index` only fixes the order).
 *
 * - Entries are sorted by time, oldest first, so the lane reads left to
 *   right in feed order.
 * - A kind with more than two events collapses into one cluster entry
 *   ("11 volume spikes") that carries one index. Its marker sits at its
 *   strongest event, which is also its sort time.
 * - Pure and deterministic: the chart pane and every feed instance build the
 *   same list from the same report.
 */

export type FeedEntry = {
  /** The catalyst id, or `k-<kind>` for a cluster */
  id: string;
  /** 1..N in time order */
  index: number;
  family: CatalystFamily;
  kind: CatalystKind;
  /** The events, oldest first (one for a single entry) */
  members: Catalyst[];
  /** The single event, or the cluster's strongest event (the marker and the hero scrub use it) */
  anchor: Catalyst;
  cluster: boolean;
  /** Feed headline: the catalyst's title, or "11 volume spikes" */
  title: string;
  /** Lane chip text: the catalyst's label, or "11 volume spikes" */
  label: string;
};

/**
 * Cluster names per kind, plural: the feed title ("12 volume spikes") and the
 * shorter lane label ("12 spikes"). The count leads in words, so it can't be
 * read as a multiple ("Volume ×12" next to "Volume up to 254x" read as a
 * 12x volume move).
 */
const KIND_NAME: Record<CatalystKind, { title: string; short: string }> = {
  volume_spike: { title: "volume spikes", short: "volume spikes" },
  breakout: { title: "sharp rises", short: "rises" },
  breakdown: { title: "sharp drops", short: "drops" },
  whale_buy: { title: "whale buys", short: "whale buys" },
  whale_sell: { title: "whale sells", short: "whale sells" },
  top_holder_buy: { title: "top holder buys", short: "holder buys" },
  top_holder_sell: { title: "top holder sells", short: "holder sells" },
  dev_buy: { title: "developer buys", short: "dev buys" },
  dev_sell: { title: "developer sells", short: "dev sells" },
  new_pool: { title: "new pools", short: "new pools" },
  launch: { title: "launches", short: "launches" },
  liquidity_add: { title: "liquidity adds", short: "liq adds" },
  liquidity_remove: { title: "liquidity pulls", short: "liq pulls" },
  trending: { title: "trending entries", short: "trending" },
  holder_surge: { title: "holder surges", short: "holder surges" },
  holder_drop: { title: "holder drops", short: "holder drops" },
  sector_move: { title: "sector moves", short: "sector moves" },
  sol_move: { title: "SOL moves", short: "SOL moves" },
};

/** A cluster forms when a kind has more than this many events. */
const CLUSTER_OVER = 2;

export function buildEntries(catalysts: Catalyst[]): FeedEntry[] {
  const byKind = new Map<CatalystKind, Catalyst[]>();
  for (const c of catalysts) byKind.set(c.kind, [...(byKind.get(c.kind) ?? []), c]);

  const raw: Omit<FeedEntry, "index">[] = [];
  for (const [kind, list] of byKind) {
    const members = [...list].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
    if (members.length > CLUSTER_OVER) {
      const anchor = members.reduce((m, c) => (c.weight > m.weight || (c.weight === m.weight && c.time > m.time) ? c : m), members[0]);
      // A cluster mixes families only when a kind does (it never does today); colour it by its strongest event.
      raw.push({
        id: `k-${kind}`,
        family: anchor.family,
        kind,
        members,
        anchor,
        cluster: true,
        title: `${members.length} ${KIND_NAME[kind].title}`,
        label: `${members.length} ${KIND_NAME[kind].short}`,
      });
    } else {
      for (const c of members) raw.push({ id: c.id, family: c.family, kind, members: [c], anchor: c, cluster: false, title: c.title, label: c.label });
    }
  }
  raw.sort((a, b) => a.anchor.time - b.anchor.time || a.id.localeCompare(b.id));
  return raw.map((e, i) => ({ ...e, index: i + 1 }));
}

/** The entry an id belongs to: the entry itself, or the cluster holding that event. */
export function entryOf(entries: FeedEntry[], id: string | null | undefined): FeedEntry | null {
  if (!id) return null;
  for (const e of entries) if (e.id === id || e.members.some((m) => m.id === id)) return e;
  return null;
}

/** The catalyst an id names: a member event, or a cluster's anchor. */
export function catalystOf(entries: FeedEntry[], id: string | null | undefined): Catalyst | null {
  const e = entryOf(entries, id);
  if (!e) return null;
  return e.members.find((m) => m.id === id) ?? e.anchor;
}

/** "14:00" in UTC, 24-hour. */
export function hhmm(t: number): string {
  return new Date(t * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
}

/** "Nov 30" in UTC. */
export function monDay(t: number): string {
  return new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** True when two instants fall on the same UTC day. */
export function sameUtcDay(a: number, b: number): boolean {
  return Math.floor(a / 86_400) === Math.floor(b / 86_400);
}
