import type { ReadSentence } from "../analysis/read";
import type { TokenReport } from "../report";
import { fmtPct, fmtPrice, fmtUsd } from "../format";
import { headlineCandidates } from "./headline";
import { sentenceToPlainText, trimText } from "./text";
import type { TwinFacts } from "./twin";

/**
 * "Copy the read": a ready-to-post text for a token, built from the same
 * report and rules as the page and the share card, so the post never says
 * more than the page does. Three short lines and the link:
 *
 *   $BONK −5.4% in 24h at $0.0₅198, $174M market cap.
 *   Context: SOL moved −5.7% over the same day, so most of this is the market, not the token.
 *   Risk: the 10 largest wallets hold 41% of supply.
 *   https://…/t/{address}
 *
 * The second line is "Likely why:" only when the trade data lines an event
 * up with the move (a lined-up event is evidence, not proof), else
 * "Context:". It never compares SOL with itself. The third line is a risk
 * only (a developer sale, the exit check, a flagged Safety row), "Safety:"
 * when the checks came back clean, and left out otherwise: trading zones and
 * levels are not risks.
 *
 * A plain function of the report (no fetch), so the share sheet builds it
 * instantly on the client.
 */

export type PostInput = Pick<
  TokenReport,
  "symbol" | "name" | "priceUsd" | "change24h" | "changeWindowHours" | "marketCap" | "mcIsFdv" | "read" | "risk" | "catalysts" | "exit" | "info" | "generatedAt"
> & {
  /** Set for wrapped SOL (lib/share/listed): marketCap is SOL's only when coinCap is true */
  twin?: TwinFacts;
};

export type SharePost = {
  /** The lines without the link, in order: the move, why, the risk */
  lines: { key: "move" | "why" | "risk"; text: string }[];
  /** The whole post with the link, for "Copy the read" */
  text: string;
  /** The post without the link, cut so it fits X's 280 characters next to the link (X adds the link itself) */
  xText: string;
};

const X_LIMIT = 280;
/** X counts every link as 23 characters. */
const X_LINK = 23;

/**
 * X's weighted length: most Latin text counts 1 per character, everything
 * else (the U+2212 minus, subscript digits, emoji, CJK) counts 2.
 */
export function xLength(s: string): number {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    const light = c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);
    n += light ? 1 : 2;
  }
  return n;
}

/** "$BONK" when the ticker can be a cashtag, else the ticker or name as written. */
function tag(r: PostInput): string {
  const sym = (r.symbol || "").trim();
  if (/^[A-Za-z][A-Za-z0-9]{0,9}$/.test(sym)) return `$${sym.toUpperCase()}`;
  return sym || r.name || "This token";
}

function moveLine(r: PostInput): string {
  const head = tag(r);
  const win = r.changeWindowHours > 0 && r.changeWindowHours < 23.5 ? `${r.changeWindowHours < 1 ? `${Math.max(1, Math.round(r.changeWindowHours * 60))}m` : `${Math.round(r.changeWindowHours)}h`}` : "24h";
  const ch = r.change24h != null && Number.isFinite(r.change24h) ? `${fmtPct(r.change24h, { digits: 1 })} in ${win}` : null;
  const price = r.priceUsd != null && Number.isFinite(r.priceUsd) && r.priceUsd > 0 ? fmtPrice(r.priceUsd) : null;
  // Wrapped SOL whose SOL figures didn't load: its cap is only the wrapped supply's value, so the post leaves it out.
  const capOk = !(r.twin && !r.twin.coinCap);
  const cap = capOk && r.marketCap != null && Number.isFinite(r.marketCap) && r.marketCap > 0 ? `${fmtUsd(r.marketCap)} ${r.mcIsFdv ? "FDV" : "market cap"}` : null;
  const at = [price, cap].filter(Boolean).join(", ");
  if (ch) return `${head} ${ch}${at ? ` at ${at}` : ""}.`;
  return at ? `${head} at ${at}.` : `${head}.`;
}

const firstOf = (read: ReadSentence[], kind: ReadSentence["kind"], withRefs = false) =>
  read.find((s) => s.kind === kind && (!withRefs || s.refs.length > 0)) ?? null;

/** Drops a lead-in the line's own label replaces: "Biggest risk: the 10…" reads "Risk: the 10…". */
const stripLead = (s: string) => s.replace(/^Biggest risk:\s*/i, "");

/** SOL is the market benchmark: a "SOL moved too" sentence would compare it with itself. */
const isBenchmark = (r: PostInput) => !!r.twin || r.info?.coingeckoId === "solana" || r.info?.coingeckoId === "wrapped-solana";

/**
 * The main catalyst in plain words, with its label: a move the trade data
 * lines up with an event ("Likely why"), else the Read's "why" sentence, else
 * the market's share of the move, else the move on its own, else the flow
 * (all "Context"). Null when the report has none.
 */
function whyLine(r: PostInput): { label: "Likely why" | "Context"; text: string } | null {
  const c = headlineCandidates(r);
  if (c.move?.kind === "explained_move") return { label: "Likely why", text: c.move.text };
  const read = r.read ?? [];
  const explained = firstOf(read, "why", true);
  if (explained) {
    const text = sentenceToPlainText(explained);
    return { label: /\blined up with\b/.test(text) ? "Likely why" : "Context", text };
  }
  const market = isBenchmark(r) ? null : firstOf(read, "market");
  if (market) return { label: "Context", text: sentenceToPlainText(market) };
  if (c.move) return { label: "Context", text: c.move.text };
  const flow = firstOf(read, "flow");
  return flow ? { label: "Context", text: sentenceToPlainText(flow) } : null;
}

/**
 * The key risk, with its label: a developer sale, the exit check (not for
 * large caps), then the Safety verdict ("Safety" when nothing is flagged).
 * Never a trading-zone or level sentence. Null when none applies.
 */
function riskLine(r: PostInput, large: boolean): { label: "Risk" | "Safety"; text: string } | null {
  const c = headlineCandidates(r);
  if (c.devSell) return { label: "Risk", text: c.devSell.text };
  if (c.exit && !large) return { label: "Risk", text: c.exit.text };
  const text = c.risk?.text ?? null;
  if (!text) return null;
  return { label: /^No red flags\b/i.test(text) ? "Safety" : "Risk", text };
}

export function buildPost(r: PostInput, url: string, opts: { large?: boolean } = {}): SharePost {
  const lines: SharePost["lines"] = [{ key: "move", text: moveLine(r) }];
  const why = whyLine(r);
  if (why) lines.push({ key: "why", text: `${why.label}: ${why.text}` });
  const risk = riskLine(r, opts.large ?? false);
  if (risk && risk.text !== why?.text) lines.push({ key: "risk", text: `${risk.label}: ${stripLead(risk.text)}` });

  const text = [...lines.map((l) => l.text), url].join("\n");

  // X: the link takes 23 plus its line break. Drop the risk, then trim the why, until the rest fits.
  const budget = X_LIMIT - X_LINK - 1;
  let x = lines.map((l) => l.text);
  if (xLength(x.join("\n")) > budget && x.length > 2) x = x.slice(0, 2);
  if (xLength(x.join("\n")) > budget && x.length > 1) {
    const room = budget - xLength(x[0]) - 1;
    // trimText counts plain characters, so step down until X's weighted count fits too.
    let max = room;
    let cut = trimText(x[1], max);
    while (xLength(cut) > room && max > 20) {
      max -= 8;
      cut = trimText(x[1], max);
    }
    x = xLength(cut) <= room ? [x[0], cut] : [x[0]];
  }
  return { lines, text, xText: x.join("\n") };
}
