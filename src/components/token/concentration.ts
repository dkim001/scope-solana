import { pickConcentration, type Concentration, type RiskLevel, type RiskSnapshot } from "@/lib/analysis/risk";
import type { TokenReport } from "@/lib/report";

/**
 * The one "largest wallets" figure behind the risk row and the Exit check, with
 * its basis and how many wallets it sums. Reads the risk snapshot's copy; a
 * report cached before that field existed recomputes it from the same inputs.
 */
export function concentrationOf(r: TokenReport): Concentration | null {
  const own = (r.risk as RiskSnapshot & { concentration?: Concentration | null }).concentration;
  if (own !== undefined) return own;
  return pickConcentration({ holders: r.holders, rpcHolders: r.rpcHolders, supply: r.supply, info: r.info });
}

/** The concentration row's level, so other places color the figure the same way. */
export function concentrationLevel(risk: RiskSnapshot): RiskLevel | null {
  return risk.checks.find((c) => c.id === "concentration")?.level ?? null;
}

/**
 * How many wallets the figure sums. From the snapshot when it carries the
 * figure, else from the concentration row's own words ("The 8 largest
 * wallets ..."), so the Exit check names the same set. Null when neither says.
 */
export function concentrationCount(risk: RiskSnapshot): number | null {
  const own = (risk as RiskSnapshot & { concentration?: Concentration | null }).concentration;
  if (own && own.basis !== "distribution") return own.count;
  const verdict = risk.checks.find((c) => c.id === "concentration")?.verdict ?? "";
  const m = /\bThe (?:(\d+) largest (?:wallets|holders)|largest (?:wallet|holder)\b)/.exec(verdict);
  return m ? (m[1] ? Number(m[1]) : 1) : null;
}

/** "the 10 largest wallets", "the largest wallet", or "the largest wallets" when the count is unknown. */
export function largestWallets(count: number | null): string {
  if (count == null) return "the largest wallets";
  return count === 1 ? "the largest wallet" : `the ${count} largest wallets`;
}

/** "pools", "pools and exchanges", "pools, programs and exchanges" */
export function andList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
