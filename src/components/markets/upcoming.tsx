import clsx from "clsx";
import { Suspense } from "react";
import { Term } from "@/components/ui/viz";
import {
  CALENDAR_AS_OF,
  CALENDAR_SOURCES,
  CALENDAR_WINDOW_DAYS,
  getUpcoming,
  type CalendarEvent,
} from "@/lib/calendar";
import { Block, SectionHead, TAP } from "./section";

/**
 * Upcoming catalysts (v5.1 contract): scheduled US macro releases and Fed
 * decisions in the next six weeks that tend to move crypto, read from the
 * official calendars (lib/calendar.ts, each with its source and the date it
 * was read). Server component, props { className? }, streams inside its own
 * Suspense (it reads the clock so past events drop off). The nearest event
 * leads; the rest are one quiet row each. Lays itself out by its own width
 * (container queries), so it fits a full-width band or a side column; the
 * Solana home page embeds it by this name.
 */
export function UpcomingCatalysts({ className }: { className?: string }) {
  return (
    <section aria-labelledby="upcoming-title" className={clsx("@container min-w-0", className)}>
      <Suspense fallback={<UpcomingSkeleton />}>
        <UpcomingBody />
      </Suspense>
    </section>
  );
}

const DESC = "Fed decisions and US data, next six weeks, UTC.";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayText(ms: number): string {
  const d = new Date(ms);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

function timeText(ms: number): string {
  return `${new Date(ms).toISOString().slice(11, 16)} UTC`;
}

/** "in 3 hours", "in 5 days", "tomorrow", "out now" (within 30 minutes after release). */
function countdown(ms: number, now: number): string {
  const s = Math.round((ms - now) / 1000);
  if (s <= 0) return "Out now";
  if (s < 3600) return `In ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 36 * 3600) return `In ${Math.round(s / 3600)} hours`;
  return `In ${Math.round(s / 86400)} days`;
}

const asOfText = (() => {
  const [y, m, d] = CALENDAR_AS_OF.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
})();

const METHOD =
  `Dates and times come from the agencies' own schedules, read on ${asOfText}: the Federal Reserve's FOMC calendar, the BLS release schedules for CPI, PPI and the Employment Situation, and the BEA release schedule for PCE and GDP. ` +
  `BLS and BEA publish at 8:30 a.m. Eastern (13:30 UTC in winter); the Fed's statement comes at 2:00 p.m. Eastern (19:00 UTC). ` +
  `A date an agency hasn't published yet is left out rather than guessed. Token unlocks and network upgrades aren't listed: Scope has no source for them it can check against an official schedule yet. ` +
  `"Why it matters" describes how markets have tended to react, not a forecast.`;

async function UpcomingBody() {
  const { now, events, pastCoverage: past } = await getUpcoming();
  const head = (
    <SectionHead
      id="upcoming-title"
      title="Upcoming catalysts"
      desc={DESC}
      aside={
        <>
          <span>Calendars read {asOfText}</span>
          <Term tip={METHOD} align="right" className={TAP}>
            Method
          </Term>
        </>
      }
    />
  );
  if (!events.length) {
    return (
      <>
        {head}
        <p className="mt-6 max-w-[70ch] text-[15px] leading-[22px] text-ink-3">
          No scheduled release in Scope&rsquo;s calendar for the next {CALENDAR_WINDOW_DAYS} days. {past ? "The encoded schedule has run out and needs a fresh read of the official calendars." : ""}
        </p>
        <Sources />
      </>
    );
  }
  const [lead, ...rest] = events;
  return (
    <>
      {head}
      <Lead e={lead} now={now} />
      {rest.length ? (
        <ol className="mt-2" aria-label="Later scheduled releases, soonest first">
          {rest.map((e) => (
            <Row key={e.id} e={e} now={now} />
          ))}
        </ol>
      ) : null}
      {past ? (
        <p className="mt-4 text-[13px] leading-[18px] text-ink-3">The encoded schedule ends before this window does, so later releases may be missing.</p>
      ) : null}
      <Sources />
    </>
  );
}

function SourceLink({ e }: { e: CalendarEvent }) {
  return (
    <a
      href={e.source.url}
      target="_blank"
      rel="noreferrer noopener"
      className="relative text-ink-3 transition-colors duration-100 before:absolute before:inset-x-[-6px] before:inset-y-[-13px] before:content-[''] hover:text-ink-2"
    >
      {e.source.name}
      <span className="ml-1" aria-hidden>
        ↗
      </span>
    </a>
  );
}

function Lead({ e, now }: { e: CalendarEvent; now: number }) {
  const t = Date.parse(e.at);
  return (
    <article className="mt-6 pb-6" aria-label={`Next: ${e.title}`}>
      <p className="text-[13px] leading-[18px] text-ink-3">
        Next, <span className="text-ink-2">{countdown(t, now).toLowerCase()}</span>
      </p>
      <h3 className="mt-1.5 text-[22px] leading-[28px] font-semibold tracking-[-0.012em] text-ink-hi">{e.title}</h3>
      <p className="mt-1 text-[15px] leading-[22px] text-ink-2">
        <span className="num">{dayText(t)}</span>, <span className="num">{timeText(t)}</span>
        <span className="text-ink-3">. {e.period}</span>
      </p>
      <p className="mt-3 max-w-[72ch] text-[15px] leading-[22px] text-ink-2">{e.what}</p>
      <p className="mt-1 max-w-[72ch] text-[15px] leading-[22px] text-ink-3">{e.why}</p>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] leading-[18px] text-ink-3">
        {e.note ? <span>{e.note}</span> : null}
        {e.tentative ? <span>Tentative date</span> : null}
        <SourceLink e={e} />
      </p>
    </article>
  );
}

/**
 * One later release. From 640px up: the date column beside the title, the reason clamped to two lines (the full
 * text on hover). On phones the row stacks: date, time and countdown on one 13px line, then the title, period and
 * the whole reason at full width, and "What it is" opens the explanation on tap (a Term), beside the source link.
 */
function Row({ e, now }: { e: CalendarEvent; now: number }) {
  const t = Date.parse(e.at);
  return (
    <li className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-5 py-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)] max-sm:block max-sm:py-5 @xl:grid-cols-[96px_minmax(0,1fr)_auto]">
      <span className="flex flex-col max-sm:hidden">
        <span className="num text-[15px] leading-5 text-ink-2">{dayText(t)}</span>
        <span className="num text-[13px] leading-[18px] text-ink-3">{timeText(t)}</span>
      </span>
      <p className="flex items-baseline justify-between gap-4 text-[13px] leading-[18px] text-ink-3 sm:hidden">
        <span>
          <span className="num text-ink-2">{dayText(t)}</span>, <span className="num">{timeText(t)}</span>
        </span>
        <span className="shrink-0 text-ink-2">{countdown(t, now)}</span>
      </p>
      <div className="min-w-0 max-sm:mt-1.5">
        <p className="text-[16px] leading-6 tracking-[-0.01em] text-ink max-sm:text-[17px]">
          {e.title}
          {e.tentative ? <span className="ml-2 text-[13px] text-ink-3">tentative</span> : null}
        </p>
        <p className="text-[13px] leading-[18px] text-ink-3">{e.period}</p>
        <p className="mt-1.5 line-clamp-2 text-[14px] leading-5 text-ink-3 max-sm:mt-2 max-sm:line-clamp-none max-sm:text-[15px] max-sm:leading-[22px]" title={`${e.what} ${e.why}`}>
          {e.why}
        </p>
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-[13px] leading-[18px] max-sm:mt-3 max-sm:gap-x-6 @xl:hidden">
          <span className="text-ink-2 max-sm:hidden">{countdown(t, now)}</span>
          <Term tip={e.what} className="text-ink-2 sm:hidden">
            What it is
          </Term>
          <SourceLink e={e} />
        </p>
      </div>
      <span className="hidden flex-col items-end text-[13px] leading-[18px] @xl:flex">
        <span className="text-ink-2">{countdown(t, now)}</span>
        <SourceLink e={e} />
      </span>
    </li>
  );
}

function Sources() {
  const list = [
    { label: "Fed FOMC calendar", url: CALENDAR_SOURCES.fed.url },
    { label: "BLS CPI", url: CALENDAR_SOURCES.cpi.url },
    { label: "BLS jobs", url: CALENDAR_SOURCES.jobs.url },
    { label: "BLS PPI", url: CALENDAR_SOURCES.ppi.url },
    { label: "BEA schedule", url: CALENDAR_SOURCES.bea.url },
  ];
  return (
    <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] leading-[18px] text-ink-3 max-sm:mt-4 max-sm:gap-y-0">
      <span>Official calendars:</span>
      {list.map((s) => (
        <a
          key={s.url}
          href={s.url}
          target="_blank"
          rel="noreferrer noopener"
          className="text-ink-3 underline-offset-2 transition-colors duration-100 hover:text-ink-2 hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
        >
          {s.label}
        </a>
      ))}
    </p>
  );
}

function UpcomingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading upcoming catalysts">
      <SectionHead id="upcoming-title" title="Upcoming catalysts" desc={DESC} />
      <div className="mt-6">
        <Block className="h-[18px] w-28" />
        <Block className="mt-2 h-7 w-56" />
        <Block className="mt-2 h-5 w-72" />
        <Block className="mt-4 h-11 w-full" />
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="mt-2 grid grid-cols-[84px_minmax(0,1fr)] gap-x-5 py-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.055)]">
          <Block className="h-9 w-16" />
          <div>
            <Block className="h-5 w-40" />
            <Block className="mt-2 h-4 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
