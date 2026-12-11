import { io } from "next/cache";

/**
 * Scheduled events that can move crypto: US macro releases and Fed decisions,
 * encoded by hand from the official calendars, each with its source and the
 * date the calendar was read. Nothing here is estimated: an event is listed
 * only when its agency's own schedule shows the date (a date the schedule
 * doesn't show yet, such as the December 2026 FOMC minutes, is left out).
 * Past events drop off by time, so the list never shows a stale item; once
 * the encoded schedule runs out, the section says so instead of guessing.
 *
 * Times: the BLS and BEA release at 8:30 a.m. Eastern; the Fed releases its
 * statement at 2:00 p.m. Eastern on the meeting's last day. Every date below
 * falls in Eastern Standard Time (UTC-5), so 8:30 a.m. is 13:30 UTC and
 * 2:00 p.m. is 19:00 UTC. Anything past 14 March 2027 (daylight time) must be
 * encoded at UTC-4.
 *
 * Token unlocks and network upgrades are not listed: Scope has no source for
 * them it can check against an official schedule yet.
 */

export type CalendarKind = "fomc" | "cpi" | "ppi" | "jobs" | "pce" | "gdp";

export type CalendarSource = { name: string; url: string };

export type CalendarEvent = {
  id: string;
  kind: CalendarKind;
  /** Release time, ISO 8601 in UTC */
  at: string;
  /** Short name, plain words: "Fed rate decision" */
  title: string;
  /** What it covers: "November 2026 figures" or "December 8 to 9 meeting" */
  period: string;
  /** What it is, one plain sentence */
  what: string;
  /** Why crypto traders watch it, one sentence worded as a tendency, never a forecast */
  why: string;
  source: CalendarSource;
  /** The agency marks the date as tentative */
  tentative?: boolean;
  /** Extra timing note: "Press conference 30 minutes later" */
  note?: string;
};

/** The day the official calendars below were read. */
export const CALENDAR_AS_OF = "2026-12-04";

export const CALENDAR_SOURCES: Record<"fed" | "cpi" | "ppi" | "jobs" | "bea", CalendarSource> = {
  fed: { name: "federalreserve.gov", url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" },
  cpi: { name: "bls.gov", url: "https://www.bls.gov/schedule/news_release/cpi.htm" },
  ppi: { name: "bls.gov", url: "https://www.bls.gov/schedule/news_release/ppi.htm" },
  jobs: { name: "bls.gov", url: "https://www.bls.gov/schedule/news_release/empsit.htm" },
  bea: { name: "bea.gov", url: "https://www.bea.gov/news/schedule" },
};

/** BEA's 2027 schedule sits on its own page; the events from it link there. */
const BEA_2027: CalendarSource = { name: "bea.gov", url: "https://www.bea.gov/news/schedule/next-year" };

const S = CALENDAR_SOURCES;

const FOMC_WHAT = "The Federal Reserve's committee sets the US policy interest rate and publishes a statement.";
const FOMC_WHY = "Rate moves and the tone on future cuts shift the dollar and risk appetite, and bitcoin has often moved sharply in the hour after the statement.";
const CPI_WHAT = "The Consumer Price Index: how fast prices paid by US households rose over the month and the year.";
const CPI_WHY = "Inflation above forecasts tends to push rate cuts further out, which has weighed on crypto; a softer reading tends to do the opposite.";
const PPI_WHAT = "The Producer Price Index: prices US businesses receive, an early read on where consumer inflation is heading.";
const PPI_WHY = "A surprise here can reset inflation and rate expectations a day or two before or after CPI.";
const JOBS_WHAT = "The Employment Situation report: US payrolls, the unemployment rate and wage growth for the month.";
const JOBS_WHY = "A much stronger or weaker jobs market changes how soon the Fed is expected to cut, which moves the dollar and crypto.";
const PCE_WHAT = "Personal Income and Outlays, which carries the PCE price index, the inflation measure the Fed targets.";
const PCE_WHY = "It is the Fed's own inflation gauge, so a surprise feeds straight into rate expectations.";
const GDP_WHAT = "The third and final estimate of how fast the US economy grew in the quarter.";
const GDP_WHY = "Usually a smaller mover by its third estimate, but a large revision can shift growth and rate expectations.";
const GDP_ADV_WHAT = "The first estimate of how fast the US economy grew in the quarter.";
const GDP_ADV_WHY = "The first read of a quarter tends to move markets more than its later revisions, since it resets growth and rate expectations.";

/** Every event read from the official calendars on CALENDAR_AS_OF, in time order. */
export const CALENDAR: CalendarEvent[] = [
  { id: "jobs-2026-11", kind: "jobs", at: "2026-12-04T13:30:00Z", title: "US jobs report", period: "November 2026 figures", what: JOBS_WHAT, why: JOBS_WHY, source: S.jobs },
  {
    id: "fomc-2026-12",
    kind: "fomc",
    at: "2026-12-09T19:00:00Z",
    title: "Fed rate decision",
    period: "December 8 to 9 meeting, with new economic projections",
    what: FOMC_WHAT,
    why: FOMC_WHY,
    source: S.fed,
    note: "Statement at 2:00 p.m. ET, the Fed's usual time; the chair's press conference follows",
  },
  { id: "cpi-2026-11", kind: "cpi", at: "2026-12-10T13:30:00Z", title: "US inflation (CPI)", period: "November 2026 figures", what: CPI_WHAT, why: CPI_WHY, source: S.cpi },
  { id: "ppi-2026-11", kind: "ppi", at: "2026-12-15T13:30:00Z", title: "US producer prices (PPI)", period: "November 2026 figures", what: PPI_WHAT, why: PPI_WHY, source: S.ppi },
  { id: "pce-2026-11", kind: "pce", at: "2026-12-23T13:30:00Z", title: "US PCE inflation", period: "November 2026 figures", what: PCE_WHAT, why: PCE_WHY, source: S.bea },
  { id: "gdp-2026-q3", kind: "gdp", at: "2026-12-23T13:30:00Z", title: "US GDP, third estimate", period: "Third quarter of 2026", what: GDP_WHAT, why: GDP_WHY, source: S.bea },
  { id: "jobs-2026-12", kind: "jobs", at: "2027-01-08T13:30:00Z", title: "US jobs report", period: "December 2026 figures", what: JOBS_WHAT, why: JOBS_WHY, source: S.jobs },
  { id: "cpi-2026-12", kind: "cpi", at: "2027-01-13T13:30:00Z", title: "US inflation (CPI)", period: "December 2026 figures", what: CPI_WHAT, why: CPI_WHY, source: S.cpi },
  { id: "ppi-2026-12", kind: "ppi", at: "2027-01-14T13:30:00Z", title: "US producer prices (PPI)", period: "December 2026 figures", what: PPI_WHAT, why: PPI_WHY, source: S.ppi },
  {
    id: "fomc-2027-01",
    kind: "fomc",
    at: "2027-01-27T19:00:00Z",
    title: "Fed rate decision",
    period: "January 26 to 27 meeting",
    what: FOMC_WHAT,
    why: FOMC_WHY,
    source: S.fed,
    tentative: true,
    note: "The Fed lists each date as tentative until the meeting before it confirms it",
  },
  { id: "gdp-2026-q4-adv", kind: "gdp", at: "2027-01-28T13:30:00Z", title: "US GDP, advance estimate", period: "Fourth quarter and year 2026", what: GDP_ADV_WHAT, why: GDP_ADV_WHY, source: BEA_2027 },
  { id: "pce-2026-12", kind: "pce", at: "2027-02-04T13:30:00Z", title: "US PCE inflation", period: "December 2026 figures", what: PCE_WHAT, why: PCE_WHY, source: BEA_2027 },
  { id: "jobs-2027-01", kind: "jobs", at: "2027-02-05T13:30:00Z", title: "US jobs report", period: "January 2027 figures", what: JOBS_WHAT, why: JOBS_WHY, source: S.jobs },
  { id: "cpi-2027-01", kind: "cpi", at: "2027-02-11T13:30:00Z", title: "US inflation (CPI)", period: "January 2027 figures", what: CPI_WHAT, why: CPI_WHY, source: S.cpi },
  { id: "ppi-2027-01", kind: "ppi", at: "2027-02-12T13:30:00Z", title: "US producer prices (PPI)", period: "January 2027 figures", what: PPI_WHAT, why: PPI_WHY, source: S.ppi },
];

/**
 * The last moment the encoded schedule covers completely: every source above lists dates at least this far, and every
 * date they list up to here is encoded (BEA's 2027 page, read the same day, adds the Q4 GDP advance estimate on 28 Jan
 * and December's PCE on 4 Feb; its next release, Q4 GDP's second estimate, is on 25 Feb).
 */
export const CALENDAR_COVERS_TO = "2027-02-12T23:59:59Z";

/** How far ahead the section looks, days. */
export const CALENDAR_WINDOW_DAYS = 42;

/**
 * Events from `now` to `now + days`, in time order. An event stays listed for
 * 30 minutes after its release time (so a reader arriving just after sees it
 * marked as out), then drops off.
 */
export function upcomingEvents(now: number, days = CALENDAR_WINDOW_DAYS): CalendarEvent[] {
  const end = now + days * 86400_000;
  return CALENDAR.filter((e) => {
    const t = Date.parse(e.at);
    return t > now - 30 * 60_000 && t <= end;
  });
}

/** True when the window reaches past what the encoded schedule covers, so the list may be missing later events. */
export function windowPastCoverage(now: number, days = CALENDAR_WINDOW_DAYS): boolean {
  return now + days * 86400_000 > Date.parse(CALENDAR_COVERS_TO);
}

/** The section's read: the clock now (request time), the events in the window, and whether the window outruns the schedule. */
export async function getUpcoming(days = CALENDAR_WINDOW_DAYS): Promise<{ now: number; events: CalendarEvent[]; pastCoverage: boolean }> {
  // Reads the clock so past events drop off; during a prerender this leaves the section to stream.
  await io();
  const now = Date.now();
  return { now, events: upcomingEvents(now, days), pastCoverage: windowPastCoverage(now, days) };
}
