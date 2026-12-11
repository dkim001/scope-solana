import clsx from "clsx";
import type { ReactNode } from "react";
import { ExternalLink } from "@/components/ui/primitives";
import { SplitBar, Term } from "@/components/ui/viz";
import { getTokenAttention } from "@/lib/cg/hub";
import { timeAgo } from "@/lib/format";
import type { TokenReport } from "@/lib/report";
import { RegNote } from "./rail-marks";

/**
 * The Attention bottom tab (spec 6.3): how much people are looking at this
 * token and what's being said, each signal labelled by its real source. An
 * open 4-cell grid (label over value, no cell borders), then socials as text links, then news. No X mention counts:
 * those need the X API, which we don't have.
 */
export async function AttentionPanel({ r }: { r: TokenReport }) {
  const a = await getTokenAttention({
    address: r.address,
    coingeckoId: r.info?.coingeckoId ?? null,
    pools: r.pools.filter((p) => p.baseIsToken).map((p) => p.address),
    twitter: r.info?.twitter ?? null,
    telegram: r.info?.telegram ?? null,
    website: r.info?.websites[0] ?? null,
    trendingRank: r.trendingRank,
  }).catch(() => null);

  if (!a) {
    return (
      <div className="px-4 py-3">
        <RegNote>Attention data didn&apos;t load from CoinGecko. Reload in a minute to retry.</RegNote>
      </div>
    );
  }

  const s = a.sentiment;
  const votes = s && (s.bullishPct != null || s.bearishPct != null);
  const links = [
    a.twitter ? { label: `@${a.twitter.replace(/^@/, "")}`, href: `https://x.com/${a.twitter.replace(/^@/, "")}` } : null,
    a.telegram ? { label: "Telegram", href: a.telegram.startsWith("http") ? a.telegram : `https://t.me/${a.telegram.replace(/^@/, "")}` } : null,
    a.website ? { label: hostOf(a.website), href: a.website } : null,
  ].filter((x): x is { label: string; href: string } => x != null);
  const news = a.news.status === "ok" ? a.news.items.slice(0, 3) : [];

  return (
    <div className="px-4 py-3">
      <p className="mb-3 text-label text-ink-3">
        How much people are looking at this token, from CoinGecko search trends and GeckoTerminal. X mention counts aren&apos;t included: they need the X API.
      </p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Cell label="CoinGecko searches" tip="Position in CoinGecko's trending searches over the last day." strong={!!a.searchRank}>
          {a.searchRank ? <span className="num num-22">#{a.searchRank}</span> : "Not in top 15"}
        </Cell>
        <Cell
          label="GeckoTerminal trending"
          tip="Rank among trending Solana pools on GeckoTerminal, which blends page views with trading activity."
          strong={!!r.trendingRank}
        >
          {r.trendingRank ? <span className="num num-22">#{r.trendingRank}</span> : "Not trending"}
        </Cell>
        <Cell label="Community votes" tip="Bullish and bearish votes from GeckoTerminal users on the main pool." strong={!!votes}>
          {votes ? (
            <span className="grid gap-2">
              <span className="num num-15">
                <span className="text-up">{Math.round(s.bullishPct ?? 0)}%</span>
                <span className="text-ink-3"> / </span>
                <span className="text-down">{Math.round(s.bearishPct ?? 0)}%</span>
              </span>
              <SplitBar left={s.bullishPct ?? 0} right={s.bearishPct ?? 0} height={6} />
            </span>
          ) : (
            "No votes"
          )}
        </Cell>
        <Cell label="Suspicious reports" tip="Suspicious-token reports filed by GeckoTerminal users." strong={!!s?.suspiciousReports}>
          {s?.suspiciousReports ? <span className="num num-22 text-warn">{s.suspiciousReports}</span> : "None"}
        </Cell>
      </div>

      {links.length ? (
        // Phones: each link is a 44px-tall target, so the row's own margins shrink to keep its spacing.
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-label max-lg:mt-1.5 max-lg:gap-x-6 max-lg:gap-y-0 max-lg:text-[15px]">
          {links.map((l) => (
            <ExternalLink key={l.href} href={l.href} className="max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">
              {l.label}
            </ExternalLink>
          ))}
        </div>
      ) : null}

      {news.length ? (
        <div className={clsx("mt-4 pt-3 shadow-[inset_0_1px_0_var(--color-line)]", links.length && "max-lg:mt-1.5")}>
          <h3 className="text-label text-ink-3">In the news</h3>
          <ul className="mt-2 grid gap-3">
            {news.map((n) => (
              <li key={n.url}>
                <a href={n.url} target="_blank" rel="noreferrer noopener" className="lnk block text-cell text-ink max-lg:py-1">
                  {n.title}
                </a>
                <span className="text-label text-ink-3">
                  {n.source} <span className="num">{timeAgo(n.postedAt * 1000, r.generatedAt * 1000)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function Cell({ label, tip, strong, children }: { label: string; tip: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <span className="text-label text-ink-3">
        <Term tip={tip}>{label}</Term>
      </span>
      <span className={clsx("text-cell", strong ? "text-ink" : "text-ink-3")}>{children}</span>
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "Website";
  }
}

export function AttentionSkeleton() {
  return (
    <div className="grid gap-3 px-4 py-3" aria-busy="true">
      <div className="skeleton h-[18px] w-3/4" />
      <div className="skeleton h-[88px] w-full" />
      <div className="skeleton h-[18px] w-40" />
    </div>
  );
}
