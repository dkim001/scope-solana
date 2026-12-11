import type { CatalystFamily } from "./types";

export const FAMILY_COLOR: Record<CatalystFamily, string> = {
  liquidity: "#6cb4ff",
  flow: "#ef86b5",
  attention: "#a99cff",
  risk: "#ff5f5a",
  market: "#8f97a6",
};

export const FAMILY_LABEL: Record<CatalystFamily, string> = {
  liquidity: "Liquidity",
  flow: "Wallet flow",
  attention: "Attention",
  risk: "Risk",
  market: "Market",
};
