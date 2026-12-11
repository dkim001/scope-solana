import type { DeskMobileTab } from "./desk-state";

/**
 * Phone layout helpers (spec 6.4). Below 1024px the token desk flows as one
 * column and the segmented Overview / Why / Risk / Holders tabs choose what
 * shows under the chart. The workspace writes the tab to `data-mtab` on the
 * desk (`<main class="group">`), so server-rendered rail sections and tables
 * can hide themselves with static classes and no client code.
 *
 * Every class string is written out in full so Tailwind generates it.
 */

const HIDE: Record<DeskMobileTab, string> = {
  overview: "max-lg:group-data-[mtab=overview]:hidden",
  why: "max-lg:group-data-[mtab=why]:hidden",
  risk: "max-lg:group-data-[mtab=risk]:hidden",
  holders: "max-lg:group-data-[mtab=holders]:hidden",
};

const TABS: DeskMobileTab[] = ["overview", "why", "risk", "holders"];

/** Classes that hide an element on phones unless the segmented tab is one of `show`. */
export function phoneTab(...show: DeskMobileTab[]): string {
  return TABS.filter((t) => !show.includes(t))
    .map((t) => HIDE[t])
    .join(" ");
}

/**
 * Phone order inside the one-column desk: identity (with the window lens in
 * it), chart, tabs, then the rail sections and the tables, then the rail
 * footer. Written out in full for Tailwind.
 */
export const PHONE_ORDER = {
  identity: "max-lg:order-1",
  chart: "max-lg:order-3",
  tabs: "max-lg:order-4",
  rail: "max-lg:order-5",
  tables: "max-lg:order-6",
  footer: "max-lg:order-7",
} as const;

/** The head of a rail section: sticky inside the locked rail, static on phones (the segmented tabs stick there), with the phone tile's top corners. */
export const RAIL_HEAD = "max-lg:static max-lg:rounded-t-[14px]";

/** Every rail section: one tile per section on phones, where the rail itself dissolves into the page column. */
export const RAIL_SECTION = "max-lg:tile max-lg:order-5";

/** Phone tables show this many rows before "Show all N" (PhoneMore in tabs-more). */
export const PHONE_ROWS = 5;

/** For a row past PHONE_ROWS inside <PhoneMore>: hidden on phones until "Show all" is pressed. Written out for Tailwind. */
export const MORE_HIDDEN = "max-lg:group-data-[all=false]/more:hidden";

/**
 * Room the page keeps under its content for the fixed phone Watch and Share bar (workspace): 8px + a 44px button
 * + 8px, plus the home-indicator inset when no phone tab bar carries it (768 to 1023px, where --mobile-nav-h is 0).
 * The tab bar's own room (--mobile-nav-h) is the body padding the chrome adds.
 */
export const ACTION_BAR_SPACE = "calc(60px + max(0px, env(safe-area-inset-bottom) - var(--mobile-nav-h, 0px)))";
