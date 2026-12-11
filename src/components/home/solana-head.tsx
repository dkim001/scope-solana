import { io } from "next/cache";
import Link from "next/link";
import { describesMove, fitScore } from "@/lib/analysis/movers";
import type { SolCatalyst, SolanaCatalysts } from "@/lib/cg/solana-catalysts";
import { pctWords } from "@/lib/market-report";
import { loadSolCatalysts, loadSolHourly, loadTable, solDay, trending24h } from "./solana-data";
import { Bone } from "./parts";
import { stampUtc } from "./solana-parts";

/**
 * The /solana page head (v5): a big title, one grey descriptor line, then the
 * sentence of the day. The sentence is CoinGecko's newest insight about
 * Solana when one was posted in the last 24 hours (quoted and attributed),
 * skipping any whose stated move has the opposite sign to SOL's 24h change on
 * this page; otherwise Scope writes one from the figures on this page and says
 * so. It is never a guess about why something moved.
 */
export function SolanaHead({ sentence }: { sentence: React.ReactNode }) {
  return (
    <header className="grid items-end gap-x-16 gap-y-6 pt-12 max-lg:pt-10 max-sm:gap-y-5 max-sm:pt-6 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
      <div className="min-w-0">
        <h1 className="text-[40px] leading-[44px] font-semibold tracking-[-0.03em] text-ink-hi max-sm:text-[34px] max-sm:leading-[38px]">Solana</h1>
        <p className="mt-2 text-lead text-pretty text-ink-3 max-sm:text-body">Trending tokens and new pools, screened for rugs.</p>
      </div>
      {sentence}
    </header>
  );
}

const WINDOW_S = 24 * 3600;

export async function SentenceOfDay() {
  const [cats, sol, table] = await Promise.all([loadSolCatalysts(), loadSolHourly(), loadTable()]);
  await io();
  // eslint-disable-next-line react-hooks/purity -- request-time clock, after io()
  const now = Date.now();
  const nowS = Math.floor(now / 1000);

  // 1. CoinGecko's own newest insight about SOL from the last day, quoted, never one whose stated move
  //    ("SOL rises 5%") has the opposite sign to the coin's 24h change on this page (Markets' movers rule).
  const insight = cats.status === "ok" ? pickInsight(cats, nowS) : undefined;
  if (insight) {
    return (
      <Frame
        text={insight.title}
        source={
          <>
            <span title={/\d\s?%/.test(insight.title) ? "The figure in the title is CoinGecko’s at posting time." : undefined}>
              CoinGecko insight on {insight.coin.symbol}, {stampUtc(insight.time * 1000, now)}
            </span>{" "}
            {/* On phones and tablets the link is a quiet 44px button under the caption (like TradingView's "Analyze the impact"), not a word in it. */}
            <Link
              href={`/t/${insight.coin.mint}`}
              prefetch={false}
              className="lnk text-ink-2 max-md:mt-3 max-md:flex max-md:h-11 max-md:w-fit max-md:items-center max-md:rounded-[10px] max-md:bg-(--ctl-fill) max-md:px-4 max-md:text-[15px] max-md:font-medium max-md:text-ink max-md:active:bg-(--ctl-fill-on)"
            >
              Open {insight.coin.symbol}
            </Link>
          </>
        }
      />
    );
  }

  // 2. Scope's own sentence from the figures on this page.
  // SOL's change is CoinGecko's (the SOL card and the catalysts read the same), the pool's candles only when it didn't load.
  const day = solDay(sol);
  const solChange = cats.now.solana?.change24h ?? day?.change ?? null;
  let up = 0;
  let down = 0;
  for (const p of trending24h(table)) {
    const c = p.w["24h"].change;
    if (c == null || !Number.isFinite(c)) continue;
    if (c > 0) up++;
    else if (c < 0) down++;
  }
  const counted = up + down;
  const parts: string[] = [];
  if (solChange != null && counted >= 5) {
    const s = solChange;
    const solWords = `SOL is ${s >= 0 ? "up" : "down"} ${pctWords(s)} over 24 hours`;
    const most = Math.max(up, down);
    const side = up >= down ? "up" : "down";
    const agrees = (s >= 0) === (side === "up");
    parts.push(
      `${solWords}, ${agrees ? "and" : "but"} ${most} of the ${counted} tokens on GeckoTerminal's Solana trending list are ${side}${agrees ? " with it" : ""}.`,
    );
  } else if (counted >= 5) {
    parts.push(`${up} of the ${counted} tokens on GeckoTerminal's Solana trending list are up over 24 hours and ${down} are down.`);
  } else if (solChange != null) {
    parts.push(`SOL is ${solChange >= 0 ? "up" : "down"} ${pctWords(solChange)} over 24 hours.`);
  }
  if (!parts.length) return null;
  return (
    <Frame
      text={parts.join(" ")}
      source={
        <span title={noInsight(cats, nowS)}>
          Scope, from {cats.now.solana?.change24h != null ? "CoinGecko’s SOL price" : "SOL/USDC hourly candles"} and GeckoTerminal trending, 24h
        </span>
      }
    />
  );
}

/**
 * An insight whose words describe the opposite of a coin's current 24h move:
 * checked against the insight's own coin, and against SOL when the title
 * names SOL or Solana. Uses the movers analysis' word lists (describesMove).
 */
function contradictsNow(x: SolCatalyst, cats: SolanaCatalysts): boolean {
  const against = (id: string) => {
    const c = cats.now[id]?.change24h;
    return c != null && c !== 0 && describesMove(x.title, -c);
  };
  if (against(x.coin.id)) return true;
  return x.coin.id !== "solana" && /\b(SOL|Solana)\b/.test(x.title) && against("solana");
}

/**
 * The sentence's insight: SOL's own from the last 24 hours, best fit to SOL's
 * move first (a title that describes the move the same way, then one with a
 * figure, then newest), else any ecosystem coin's from the last 12 hours.
 * Never one that contradicts the live 24h change. Undefined when none fits.
 */
function pickInsight(cats: SolanaCatalysts, nowS: number): SolCatalyst | undefined {
  const fits = cats.items.filter((x) => x.kind === "insight" && !contradictsNow(x, cats));
  const sol = cats.now.solana?.change24h ?? null;
  const own = fits.filter((x) => x.coin.id === "solana" && nowS - x.time < WINDOW_S);
  if (own.length) return [...own].sort((a, b) => fitScore(b.title, sol) - fitScore(a.title, sol) || b.time - a.time)[0];
  return fits.find((x) => nowS - x.time < 12 * 3600);
}

/** Why Scope wrote the sentence: no insight in the window, or only ones whose stated move no longer matches. */
function noInsight(cats: SolanaCatalysts, nowS: number): string {
  if (cats.status !== "ok") return "CoinGecko insights didn't load just now.";
  const recent = cats.items.some((x) => x.kind === "insight" && x.coin.id === "solana" && nowS - x.time < WINDOW_S);
  return recent
    ? "CoinGecko's Solana insights from the last 24 hours describe a move in the other direction from SOL's 24h change now, so none is quoted."
    : "No CoinGecko insight about Solana was posted in the last 24 hours.";
}

function Frame({ text, source }: { text: string; source: React.ReactNode }) {
  return (
    <figure className="min-w-0 max-w-[820px]">
      <figcaption className="mb-2 text-label font-medium text-ink-3">Today on Solana</figcaption>
      <blockquote className="text-[22px] leading-[30px] font-medium tracking-[-0.015em] text-pretty text-ink max-sm:text-[19px] max-sm:leading-[27px]">{text}</blockquote>
      <p className="mt-2 text-label text-ink-3">{source}</p>
    </figure>
  );
}

export function SentenceSkeleton() {
  return (
    <div className="min-w-0 max-w-[820px] space-y-3" aria-busy="true">
      <Bone className="h-[18px] w-28" />
      <Bone className="h-7 w-full" />
      <Bone className="h-7 w-2/3" />
    </div>
  );
}
